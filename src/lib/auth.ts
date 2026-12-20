import type { Context, Next } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { SESSION_TTL_MS } from '../config/limits';
import type { AppEnv, Env, PublicUser } from '../types';
import { randomHex, randomId, sha256Hex } from './crypto';
import { isRequestHttps } from './security';

export const SESSION_COOKIE_NAME = 'btv_session';

// Constant-time PBKDF2 placeholder for unknown emails during login
export const DUMMY_PASSWORD_HASH =
  'pbkdf2:100000:0102030405060708090a0b0c0d0e0f10:0000000000000000000000000000000000000000000000000000000000000000';

export function getEncryptionKey(env: Env): string {
  const key = env.APP_ENCRYPTION_KEY?.trim();
  if (!key || key.length < 16) {
    throw new Error('APP_ENCRYPTION_KEY is missing or too short (minimum 16 characters)');
  }
  return key;
}

export async function createSession(db: D1Database, userId: string): Promise<string> {
  const rawToken = randomHex(32);
  const tokenHash = await sha256Hex(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();
  await db
    .prepare(
      'INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)',
    )
    .bind(randomId('sess'), userId, tokenHash, expiresAt, now.toISOString())
    .run();
  return rawToken;
}

export async function deleteSession(db: D1Database, rawToken: string): Promise<void> {
  const tokenHash = await sha256Hex(rawToken);
  await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
}

export async function deleteOtherSessions(
  db: D1Database,
  userId: string,
  keepRawToken?: string,
): Promise<void> {
  if (!keepRawToken) {
    await deleteAllUserSessions(db, userId);
    return;
  }
  const keepHash = await sha256Hex(keepRawToken);
  await db
    .prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?')
    .bind(userId, keepHash)
    .run();
}

export async function deleteAllUserSessions(db: D1Database, userId: string): Promise<void> {
  await db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId).run();
}

export async function pruneExpiredSessions(db: D1Database): Promise<void> {
  await db
    .prepare('DELETE FROM sessions WHERE expires_at <= ?')
    .bind(new Date().toISOString())
    .run();
}

export function setSessionCookie(c: Context<AppEnv>, rawToken: string): void {
  const isHttps = isRequestHttps(c);
  setCookie(c, SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
    secure: isHttps,
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });
}

export function clearSessionCookie(c: Context<AppEnv>): void {
  deleteCookie(c, SESSION_COOKIE_NAME, { path: '/' });
}

export async function sessionMiddleware(c: Context<AppEnv>, next: Next): Promise<Response | void> {
  const rawToken = getCookie(c, SESSION_COOKIE_NAME);
  if (!rawToken) {
    c.set('user', null);
    return next();
  }

  const tokenHash = await sha256Hex(rawToken);
  const nowIso = new Date().toISOString();
  const row = await c.env.DB.prepare(
    `SELECT u.id, u.email, u.name, u.phone, u.business_name, u.plan, u.trial_ends_at,
            u.role, u.status, u.status_reason, u.status_updated_at, u.last_login_at, u.created_at
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ?
     LIMIT 1`,
  )
    .bind(tokenHash, nowIso)
    .first<PublicUser>();

  if (row && (row.status ?? 'active') !== 'active') {
    await c.env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
    clearSessionCookie(c);
    c.set('user', null);
    return next();
  }

  c.set('user', row ?? null);
  return next();
}

export async function requireAuthApi(c: Context<AppEnv>, next: Next): Promise<Response | void> {
  const user = c.get('user');
  if (!user) {
    return c.json({ ok: false, error: 'Phiên đăng nhập hết hạn hoặc chưa đăng nhập', code: 'UNAUTHORIZED' }, 401);
  }
  if ((user.status ?? 'active') !== 'active') {
    return c.json({ ok: false, error: 'Tài khoản đã bị khóa hoặc hủy', code: 'ACCOUNT_DISABLED' }, 403);
  }
  return next();
}

export async function requireAdminApi(c: Context<AppEnv>, next: Next): Promise<Response | void> {
  const user = c.get('user');
  if (!user) {
    return c.json({ ok: false, error: 'Phiên đăng nhập hết hạn hoặc chưa đăng nhập', code: 'UNAUTHORIZED' }, 401);
  }
  if ((user.status ?? 'active') !== 'active') {
    return c.json({ ok: false, error: 'Tài khoản đã bị khóa hoặc hủy', code: 'ACCOUNT_DISABLED' }, 403);
  }
  if ((user.role ?? 'user') !== 'admin') {
    return c.json({ ok: false, error: 'Bạn không có quyền truy cập khu vực quản trị hệ thống', code: 'FORBIDDEN' }, 403);
  }
  return next();
}
