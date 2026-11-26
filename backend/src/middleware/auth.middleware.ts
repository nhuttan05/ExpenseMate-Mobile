import { NextFunction, Request, Response } from 'express';
import jwt, { JwtPayload } from 'jsonwebtoken';
import { config } from '../config';
import { query } from '../db';
import { ApiError } from '../errors';

declare global {
  namespace Express {
    interface Request {
      user?: { id: string; sid?: string };
    }
  }
}

export const requireAuth = async (req: Request, _res: Response, next: NextFunction) => {
  const authorization = req.header('authorization');
  const token = authorization?.startsWith('Bearer ') ? authorization.slice(7) : undefined;
  if (!token) return next(new ApiError(401, 'UNAUTHORIZED', 'Cần đăng nhập để thực hiện thao tác này.'));

  try {
    const payload = jwt.verify(token, config.JWT_ACCESS_SECRET) as JwtPayload & {
      sub?: string;
      type?: string;
      sid?: string;
    };
    if (!payload.sub || payload.type !== 'access') throw new Error('Invalid access token');

    if (payload.sid) {
      const result = await query<{ active_session_id: string | null }>(
        'SELECT active_session_id FROM users WHERE id = $1',
        [payload.sub]
      );
      const activeSid = result.rows[0]?.active_session_id;
      if (activeSid && activeSid !== payload.sid) {
        return next(
          new ApiError(
            401,
            'SESSION_REPLACED',
            'Tài khoản của bạn đã được đăng nhập trên một thiết bị khác. Phiên làm việc này đã tự động đăng xuất để bảo mật.'
          )
        );
      }
    }

    req.user = { id: payload.sub, sid: payload.sid };
    next();
  } catch {
    next(new ApiError(401, 'INVALID_ACCESS_TOKEN', 'Access token không hợp lệ hoặc đã hết hạn.'));
  }
};
