import type { Env } from '../types';

export const IOS_SHORTCUT_URL_KEY = 'ios_shortcut_icloud_url';

const ICLOUD_SHORTCUT_URL_RE = /^https:\/\/(?:www\.)?icloud\.com\/shortcuts\/[A-Za-z0-9_-]{8,128}\/?$/;

export function isValidIcloudShortcutUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  return ICLOUD_SHORTCUT_URL_RE.test(trimmed);
}

export async function getSystemSetting(db: D1Database, key: string): Promise<string | null> {
  try {
    const row = await db
      .prepare('SELECT value FROM system_settings WHERE key = ? LIMIT 1')
      .bind(key)
      .first<{ value: string }>();
    return row?.value ?? null;
  } catch {
    return null;
  }
}

export async function setSystemSetting(
  db: D1Database,
  key: string,
  value: string,
): Promise<void> {
  const nowIso = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO system_settings (key, value, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    )
    .bind(key, value, nowIso)
    .run();
}

export async function getIosShortcutIcloudUrl(env: Env): Promise<string | null> {
  const fromDb = await getSystemSetting(env.DB, IOS_SHORTCUT_URL_KEY);
  const cleanedDb = fromDb?.trim();
  if (cleanedDb && isValidIcloudShortcutUrl(cleanedDb)) {
    return cleanedDb;
  }
  const fromEnv = env.IOS_SHORTCUT_ICLOUD_URL?.trim();
  if (fromEnv && isValidIcloudShortcutUrl(fromEnv)) {
    return fromEnv;
  }
  return null;
}
