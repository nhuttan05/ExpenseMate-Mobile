import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt, { JwtPayload, SignOptions } from 'jsonwebtoken';
import { config } from './config';
import { query } from './db';
import { ApiError } from './errors';

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  pinCode?: string | null;
  pinLockEnabled?: boolean;
}

interface UserRow extends PublicUser {
  password_hash: string;
  pin_code?: string | null;
  pin_lock_enabled?: boolean | null;
  active_session_id?: string | null;
}

interface RefreshTokenRow {
  user_id: string;
  expires_at: Date;
  revoked_at: Date | null;
}

const publicUser = (user: any): PublicUser => ({
  id: user.id,
  name: user.name,
  email: user.email,
  pinCode: user.pin_code ?? user.pinCode ?? null,
  pinLockEnabled: Boolean(user.pin_lock_enabled ?? user.pinLockEnabled ?? false),
});
const hashToken = (token: string) => crypto.createHash('sha256').update(token).digest('hex');

const signToken = (payload: Record<string, string>, secret: string, expiresIn: string) =>
  jwt.sign(payload, secret, { expiresIn: expiresIn as SignOptions['expiresIn'] });

const ttlToMilliseconds = (ttl: string): number => {
  const match = ttl.match(/^(\d+)([smhd])$/);
  if (!match) return 30 * 24 * 60 * 60 * 1000;
  const values: Record<string, number> = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 };
  return Number(match[1]) * values[match[2]];
};

export const createTokens = async (user: PublicUser) => {
  const sessionId = crypto.randomUUID();
  const accessToken = signToken(
    { sub: user.id, type: 'access', sid: sessionId },
    config.JWT_ACCESS_SECRET,
    config.ACCESS_TOKEN_TTL
  );
  const refreshToken = signToken(
    { sub: user.id, type: 'refresh', jti: crypto.randomUUID(), sid: sessionId },
    config.JWT_REFRESH_SECRET,
    config.REFRESH_TOKEN_TTL
  );
  const expiresAt = new Date(Date.now() + ttlToMilliseconds(config.REFRESH_TOKEN_TTL));

  // Enforce single active device session per account:
  // revoke previous refresh tokens and bind the user to the new sessionId.
  await query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL', [user.id]);
  await query('UPDATE users SET active_session_id = $1, updated_at = NOW() WHERE id = $2', [sessionId, user.id]);
  await query('INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)', [
    user.id,
    hashToken(refreshToken),
    expiresAt,
  ]);
  return { accessToken, refreshToken, sessionId };
};

export const revokeRefreshToken = async (token: string): Promise<void> => {
  await query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE token_hash = $1 AND revoked_at IS NULL', [hashToken(token)]);
};

export const verifyRefreshToken = async (token: string): Promise<PublicUser> => {
  let decoded: JwtPayload & { sub?: string; type?: string; sid?: string };
  try {
    decoded = jwt.verify(token, config.JWT_REFRESH_SECRET) as JwtPayload & { sub?: string; type?: string; sid?: string };
  } catch {
    throw new ApiError(401, 'INVALID_REFRESH_TOKEN', 'Refresh token không hợp lệ hoặc đã hết hạn.');
  }

  if (!decoded.sub || decoded.type !== 'refresh') throw new ApiError(401, 'INVALID_REFRESH_TOKEN', 'Refresh token không hợp lệ.');
  const tokenResult = await query<RefreshTokenRow>('SELECT user_id, expires_at, revoked_at FROM refresh_tokens WHERE token_hash = $1', [hashToken(token)]);
  const storedToken = tokenResult.rows[0];
  if (!storedToken || storedToken.revoked_at || new Date(storedToken.expires_at) <= new Date()) {
    throw new ApiError(401, 'SESSION_REPLACED', 'Tài khoản đã đăng nhập trên thiết bị khác hoặc phiên đã kết thúc.');
  }

  const userResult = await query<UserRow>(
    'SELECT id, name, email, pin_code, pin_lock_enabled, active_session_id FROM users WHERE id = $1',
    [decoded.sub]
  );
  const user = userResult.rows[0];
  if (!user) throw new ApiError(401, 'USER_NOT_FOUND', 'Tài khoản không còn tồn tại.');
  if (decoded.sid && user.active_session_id && decoded.sid !== user.active_session_id) {
    throw new ApiError(401, 'SESSION_REPLACED', 'Tài khoản của bạn đã đăng nhập trên thiết bị khác.');
  }
  return publicUser(user);
};

export const registerUser = async (name: string, email: string, password: string): Promise<PublicUser> => {
  const passwordHash = await bcrypt.hash(password, 12);
  try {
    const result = await query<UserRow>(
      'INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING id, name, email, pin_code, pin_lock_enabled',
      [name, email, passwordHash]
    );
    return publicUser(result.rows[0]);
  } catch (error: any) {
    if (error?.code === '23505') throw new ApiError(409, 'EMAIL_ALREADY_EXISTS', 'Email đã được đăng ký.');
    throw error;
  }
};

export const loginUser = async (email: string, password: string): Promise<PublicUser> => {
  const result = await query<UserRow>('SELECT id, name, email, password_hash, pin_code, pin_lock_enabled FROM users WHERE email = $1', [email]);
  const user = result.rows[0];
  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Email hoặc mật khẩu không đúng.');
  }
  return publicUser(user);
};

export const getUserById = async (id: string): Promise<PublicUser> => {
  const result = await query<UserRow>('SELECT id, name, email, pin_code, pin_lock_enabled FROM users WHERE id = $1', [id]);
  const user = result.rows[0];
  if (!user) throw new ApiError(404, 'USER_NOT_FOUND', 'Không tìm thấy tài khoản.');
  return publicUser(user);
};

export const updateUserSecuritySettings = async (
  userId: string,
  payload: { pinCode?: string; pinLockEnabled?: boolean }
): Promise<PublicUser> => {
  const current = await query<UserRow>('SELECT id, name, email, pin_code, pin_lock_enabled FROM users WHERE id = $1', [userId]);
  if (!current.rows[0]) throw new ApiError(404, 'USER_NOT_FOUND', 'Không tìm thấy tài khoản.');
  const nextPin = payload.pinCode !== undefined ? payload.pinCode : current.rows[0].pin_code || '1234';
  const nextEnabled =
    payload.pinLockEnabled !== undefined ? payload.pinLockEnabled : Boolean(current.rows[0].pin_lock_enabled);
  const updated = await query<UserRow>(
    `UPDATE users SET pin_code = $1, pin_lock_enabled = $2, updated_at = NOW()
     WHERE id = $3 RETURNING id, name, email, pin_code, pin_lock_enabled`,
    [nextPin, nextEnabled, userId]
  );
  return publicUser(updated.rows[0]);
};
