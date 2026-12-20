import { hashPassword, randomId } from '../lib/crypto';
import type { Env } from '../types';

export const DEFAULT_ADMIN_EMAIL = 'admin@3dotech.vn';
export const DEFAULT_ADMIN_PASSWORD = '3DoTech@2026#Root';
export const DEFAULT_ADMIN_NAME = 'Quản trị viên 3DO TECH';

const seededEmails = new Set<string>();
const inFlightSeeds = new Map<string, Promise<{ created: boolean; email: string }>>();

function isUniqueConstraintError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';
  return (
    code === '23505' ||
    msg.includes('UNIQUE constraint failed') ||
    msg.includes('duplicate key value')
  );
}

export async function seedDefaultAdmin(
  env: Env,
): Promise<{ created: boolean; email: string }> {
  const email = (env.ADMIN_EMAIL?.trim() || DEFAULT_ADMIN_EMAIL).toLowerCase();
  const password = env.ADMIN_PASSWORD?.trim() || DEFAULT_ADMIN_PASSWORD;
  const name = env.ADMIN_NAME?.trim() || DEFAULT_ADMIN_NAME;

  if (!env.DB || typeof env.DB.prepare !== 'function') {
    return { created: false, email };
  }

  const existing = await env.DB.prepare(
    'SELECT id, role, status FROM users WHERE email = ? LIMIT 1',
  )
    .bind(email)
    .first<{ id: string; role: string; status: string }>();

  if (existing) {
    if (existing.role !== 'admin' || existing.status !== 'active') {
      await env.DB.prepare(
        "UPDATE users SET role = 'admin', status = 'active', status_reason = NULL WHERE id = ?",
      )
        .bind(existing.id)
        .run();
    }
    return { created: false, email };
  }

  const nowIso = new Date().toISOString();
  const passwordHash = await hashPassword(password);
  const userId = randomId('usr');

  try {
    await env.DB.prepare(
      `INSERT INTO users (
         id, email, password_hash, name, phone, business_name,
         plan, trial_ends_at, role, status, status_reason, status_updated_at, last_login_at, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, 'enterprise', NULL, 'admin', 'active', NULL, NULL, NULL, ?)`,
    )
      .bind(userId, email, passwordHash, name, '0900000000', '3DO TECH', nowIso)
      .run();
    return { created: true, email };
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      return { created: false, email };
    }
    throw err;
  }
}

export async function ensureDefaultAdmin(env: Env): Promise<void> {
  if (env.DISABLE_AUTO_SEED === 'true') {
    return;
  }
  if (!env.DB || typeof env.DB.prepare !== 'function') {
    return;
  }

  const email = (env.ADMIN_EMAIL?.trim() || DEFAULT_ADMIN_EMAIL).toLowerCase();
  if (seededEmails.has(email)) {
    return;
  }

  let promise = inFlightSeeds.get(email);
  if (!promise) {
    promise = seedDefaultAdmin(env)
      .then((res) => {
        seededEmails.add(email);
        return res;
      })
      .finally(() => {
        inFlightSeeds.delete(email);
      });
    inFlightSeeds.set(email, promise);
  }

  await promise;
}
