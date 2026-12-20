import type { Context, Next } from 'hono';
import { z } from 'zod';
import type { AppEnv, Shop } from '../types';
import { randomId } from './crypto';

const COMMON_WEAK_PASSWORDS = new Set([
  'password1!',
  'password123!',
  'admin123!',
  'admin@123',
  'qwerty123!',
  '12345678a!',
  '3domoney1!',
  '3dotech1!',
  'matkhau123!',
  'welcome1!',
  'letmein1!',
]);

export const passwordSchema = z
  .string()
  .min(8, 'Mật khẩu tối thiểu 8 ký tự')
  .max(128, 'Mật khẩu tối đa 128 ký tự')
  .regex(/[A-Z]/, 'Mật khẩu phải có ít nhất 1 chữ in hoa (A-Z)')
  .regex(/[a-z]/, 'Mật khẩu phải có ít nhất 1 chữ thường (a-z)')
  .regex(/[0-9]/, 'Mật khẩu phải có ít nhất 1 chữ số (0-9)')
  .regex(/[^A-Za-z0-9\s]/, 'Mật khẩu phải có ít nhất 1 ký tự đặc biệt (VD: !@#$%^&*)')
  .refine((v) => v === v.trim(), 'Mật khẩu không được chứa khoảng trắng ở đầu hoặc cuối')
  .refine(
    (v) => !COMMON_WEAK_PASSWORDS.has(v.toLowerCase()),
    'Mật khẩu quá phổ biến, vui lòng chọn mật khẩu mạnh hơn',
  );

export function isPasswordContainingEmail(password: string, email: string): boolean {
  const local = email.trim().toLowerCase().split('@')[0] ?? '';
  if (local.length < 3) return false;
  return password.toLowerCase().includes(local);
}

export function normalizeVnPhone(raw: string): string {
  const cleaned = raw.replace(/[\s.\-()]/g, '');
  if (cleaned.startsWith('+84')) {
    return `0${cleaned.slice(3)}`;
  }
  if (cleaned.startsWith('84') && cleaned.length === 11) {
    return `0${cleaned.slice(2)}`;
  }
  return cleaned;
}

export const phoneSchema = z
  .string()
  .trim()
  .transform(normalizeVnPhone)
  .refine(
    (v) => /^0(3|5|7|8|9)\d{8}$/.test(v),
    'Số điện thoại Việt Nam không hợp lệ (VD: 0912345678)',
  );

export function getClientIp(c: Context<AppEnv>): string {
  const cfIp = c.req.header('CF-Connecting-IP')?.trim();
  if (cfIp) return cfIp;
  const xff = c.req.header('X-Forwarded-For')?.split(',')[0]?.trim();
  if (xff) return xff;
  return 'unknown';
}

export function maskSecret(secret: string | null | undefined): string | null {
  if (!secret) return null;
  if (secret.length <= 8) return '••••••••';
  return `${secret.slice(0, 4)}••••••••${secret.slice(-4)}`;
}

export interface MaskedShop {
  id: string;
  user_id: string;
  name: string;
  description: string;
  is_active: number;
  ingest_api_key_masked: string | null;
  sepay_api_key_masked: string | null;
  casso_secret_masked: string | null;
  created_at: string;
}

export function sanitizeShopForApi(shop: Shop): MaskedShop {
  return {
    id: shop.id,
    user_id: shop.user_id,
    name: shop.name,
    description: shop.description ?? '',
    is_active: shop.is_active ?? 1,
    ingest_api_key_masked: maskSecret(shop.ingest_api_key),
    sepay_api_key_masked: maskSecret(shop.sepay_api_key),
    casso_secret_masked: maskSecret(shop.casso_secret),
    created_at: shop.created_at,
  };
}

export function getRequestOrigin(c: Context<AppEnv>): string {
  const fwdProto = c.req.header('X-Forwarded-Proto')?.split(',')[0]?.trim().toLowerCase();
  const fwdHost =
    c.req.header('X-Forwarded-Host')?.split(',')[0]?.trim() ||
    c.req.header('Host')?.trim();
  if ((fwdProto === 'https' || fwdProto === 'http') && fwdHost) {
    return `${fwdProto}://${fwdHost}`;
  }
  return new URL(c.req.url).origin;
}

export function isRequestHttps(c: Context<AppEnv>): boolean {
  try {
    return getRequestOrigin(c).startsWith('https://');
  } catch {
    return false;
  }
}

export async function securityHeadersMiddleware(
  c: Context<AppEnv>,
  next: Next,
): Promise<Response | void> {
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Frame-Options', 'DENY');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  c.header('X-XSS-Protection', '0');

  if (isRequestHttps(c)) {
    c.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  if (c.req.path.startsWith('/api/')) {
    c.header('Cache-Control', 'no-store');
  }
}

export function bodySizeLimitMiddleware(maxBytes: number) {
  return async (c: Context<AppEnv>, next: Next): Promise<Response | void> => {
    const lenHeader = c.req.header('Content-Length');
    if (lenHeader) {
      const len = Number(lenHeader);
      if (Number.isFinite(len) && len > maxBytes) {
        return c.json(
          { ok: false, error: 'Payload quá lớn', code: 'PAYLOAD_TOO_LARGE' },
          413,
        );
      }
    }
    return next();
  };
}

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export async function csrfMiddleware(
  c: Context<AppEnv>,
  next: Next,
): Promise<Response | void> {
  if (!MUTATING_METHODS.has(c.req.method.toUpperCase())) {
    return next();
  }
  const path = c.req.path;
  if (
    !path.startsWith('/api/') ||
    path.startsWith('/api/ingest/') ||
    path.startsWith('/api/webhooks/')
  ) {
    return next();
  }

  const xRequestedWith = c.req.header('X-Requested-With');
  if (xRequestedWith !== 'XMLHttpRequest') {
    return c.json(
      { ok: false, error: 'CSRF validation failed', code: 'CSRF_FAILED' },
      403,
    );
  }

  const expectedOrigin = getRequestOrigin(c);
  const originHeader = c.req.header('Origin');
  const refererHeader = c.req.header('Referer');
  let sourceOrigin: string | null = null;
  if (originHeader) {
    try {
      sourceOrigin = new URL(originHeader).origin;
    } catch {
      sourceOrigin = null;
    }
  } else if (refererHeader) {
    try {
      sourceOrigin = new URL(refererHeader).origin;
    } catch {
      sourceOrigin = null;
    }
  }

  if (!sourceOrigin || sourceOrigin !== expectedOrigin) {
    return c.json(
      { ok: false, error: 'CSRF origin mismatch', code: 'CSRF_FAILED' },
      403,
    );
  }

  return next();
}

export async function checkRateLimit(
  db: D1Database,
  key: string,
  limit: number,
  windowMs: number,
  nowMs = Date.now(),
): Promise<{ allowed: boolean; remaining: number; resetAt: number }> {
  const nextReset = nowMs + windowMs;
  const row = await db
    .prepare(
      `INSERT INTO rate_limits (key, count, reset_at)
       VALUES (?, 1, ?)
       ON CONFLICT(key) DO UPDATE SET
         count = CASE WHEN rate_limits.reset_at <= ? THEN 1 ELSE rate_limits.count + 1 END,
         reset_at = CASE WHEN rate_limits.reset_at <= ? THEN ? ELSE rate_limits.reset_at END
       RETURNING count, reset_at`,
    )
    .bind(key, nextReset, nowMs, nowMs, nextReset)
    .first<{ count: number; reset_at: number }>();

  const count = Number(row?.count ?? 1);
  const resetAt = Number(row?.reset_at ?? nextReset);
  return {
    allowed: count <= limit,
    remaining: Math.max(0, limit - count),
    resetAt,
  };
}

export async function recordAuditLog(
  db: D1Database,
  entry: {
    userId?: string | null;
    shopId?: string | null;
    action: string;
    targetId?: string | null;
    ip?: string | null;
    userAgent?: string | null;
    metadata?: Record<string, unknown>;
  },
): Promise<void> {
  try {
    await db
      .prepare(
        `INSERT INTO audit_logs (
          id, user_id, shop_id, action, target_id, ip, user_agent, metadata_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        randomId('aud'),
        entry.userId ?? null,
        entry.shopId ?? null,
        entry.action,
        entry.targetId ?? null,
        entry.ip ?? null,
        entry.userAgent ? entry.userAgent.slice(0, 250) : null,
        entry.metadata ? JSON.stringify(entry.metadata).slice(0, 2000) : null,
        new Date().toISOString(),
      )
      .run();
  } catch (err) {
    console.error('Audit log insert failed:', err);
  }
}
