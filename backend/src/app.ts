import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { config } from './config';
import { query } from './db';
import { errorHandler, notFoundHandler } from './errors';
import authRouter from './routes/auth.routes';
import transactionsRouter from './routes/transactions.routes';
import categoriesRouter from './routes/categories.routes';
import budgetsRouter from './routes/budgets.routes';
import notificationsRouter from './routes/notifications.routes';
import analyticsRouter from './routes/analytics.routes';
import { requireAuth } from './middleware/auth.middleware';
import { syncTransactionsHandler } from './routes/transactions.routes';
import walletsRouter from './routes/wallets.routes';
import recurringRouter from './routes/recurring.routes';
import planningRouter from './routes/planning.routes';
import aiRouter from './routes/ai.routes';
import { bumpUserSyncVersion, createUserNotification, getUserSyncVersion } from './sync';
import { pool } from './db';

export const app = express();

app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(helmet());
app.use(cors({ origin: config.CLIENT_ORIGIN === '*' ? true : config.CLIENT_ORIGIN }));
app.use(express.json({ limit: '1mb' }));
app.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 2000,
    skip: (req) => req.path === '/health' || req.path === '/api/v1/sync/state',
    message: {
      error: {
        code: 'RATE_LIMITED',
        message: 'Bạn thao tác quá nhanh, vui lòng đợi một lát rồi thử lại.',
      },
    },
    standardHeaders: 'draft-8',
    legacyHeaders: false,
  })
);

app.get('/health', async (_req, res, next) => {
  try {
    await query('SELECT 1');
    res.json({ data: { status: 'ok', database: 'up' } });
  } catch (error) { next(error); }
});

app.use('/api/v1', (req, res, next) => {
  res.on('finish', () => {
    const isMutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method);
    const isAuthOrChat = req.path.startsWith('/auth') || req.path.startsWith('/ai/chat');
    if (isMutating && !isAuthOrChat && res.statusCode < 400 && req.user?.id) {
      bumpUserSyncVersion(req.user.id).catch(() => {});
    }
  });
  next();
});

app.get('/api/v1/sync/state', requireAuth, async (req, res, next) => {
  try {
    const syncVersion = await getUserSyncVersion(req.user!.id);
    res.json({ data: { syncVersion, serverTime: new Date().toISOString() } });
  } catch (error) {
    next(error);
  }
});

app.post('/api/v1/sync/reset', requireAuth, async (req, res, next) => {
  const client = await pool.connect();
  try {
    const userId = req.user!.id;
    await client.query('BEGIN');
    await client.query('DELETE FROM transactions WHERE user_id = $1', [userId]);
    await client.query('DELETE FROM budgets WHERE user_id = $1', [userId]);
    await client.query('DELETE FROM recurring_transactions WHERE user_id = $1', [userId]);
    await client.query('DELETE FROM debts_loans WHERE user_id = $1', [userId]);
    await client.query('DELETE FROM whatif_scenarios WHERE user_id = $1', [userId]);
    await client.query('DELETE FROM notifications WHERE user_id = $1', [userId]);
    await client.query('DELETE FROM wallets WHERE user_id = $1', [userId]);
    await client.query(
      `UPDATE jars SET allocated_amount = 0, spent_amount = 0, updated_at = NOW() WHERE user_id = $1`,
      [userId]
    );
    await client.query(
      `UPDATE challenges SET current_days = 0, status = 'NOT_STARTED', last_check_in_date = NULL, updated_at = NOW() WHERE user_id = $1`,
      [userId]
    );
    await client.query('COMMIT');

    await createUserNotification(userId, {
      title: 'Đã đặt lại dữ liệu về 0 đ',
      message: 'Toàn bộ giao dịch, ngân sách và số dư ví đã được đưa về trạng thái mặc định ban đầu.',
      type: 'INFO',
    });
    const syncVersion = await bumpUserSyncVersion(userId);
    res.json({ data: { reset: true, syncVersion } });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    next(error);
  } finally {
    client.release();
  }
});

app.use('/api/v1/auth', authRouter);
app.use('/api/v1/transactions', transactionsRouter);
const syncRouter = express.Router();
syncRouter.use(requireAuth);
syncRouter.post('/transactions', syncTransactionsHandler);
app.use('/api/v1/sync', syncRouter);
app.use('/api/v1/categories', categoriesRouter);
app.use('/api/v1/budgets', budgetsRouter);
app.use('/api/v1/notifications', notificationsRouter);
app.use('/api/v1/analytics', analyticsRouter);
app.use('/api/v1/ai', aiRouter);
app.use('/api/v1/wallets', walletsRouter);
app.use('/api/v1/recurring', recurringRouter);
app.use('/api/v1', planningRouter);
app.use(notFoundHandler);
app.use(errorHandler);
