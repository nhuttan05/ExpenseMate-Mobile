import { query } from './db';

export const bumpUserSyncVersion = async (userId: string): Promise<number> => {
  const result = await query<{ sync_version: string }>(
    `UPDATE users SET sync_version = COALESCE(sync_version, 1) + 1, updated_at = NOW()
     WHERE id = $1 RETURNING sync_version::text`,
    [userId]
  );
  return Number(result.rows[0]?.sync_version || 1);
};

export const getUserSyncVersion = async (userId: string): Promise<number> => {
  const result = await query<{ sync_version: string }>(
    'SELECT COALESCE(sync_version, 1)::text AS sync_version FROM users WHERE id = $1',
    [userId]
  );
  return Number(result.rows[0]?.sync_version || 1);
};

export const createUserNotification = async (
  userId: string,
  payload: { title: string; message: string; type?: 'WARNING' | 'INCOME' | 'REMINDER' | 'AI' | 'INFO' }
): Promise<void> => {
  try {
    await query(
      `INSERT INTO notifications (user_id, title, message, type)
       VALUES ($1, $2, $3, $4)`,
      [userId, payload.title, payload.message, payload.type || 'INFO']
    );
  } catch (err) {
    console.warn('[Notification] Failed to insert activity notification:', err);
  }
};
