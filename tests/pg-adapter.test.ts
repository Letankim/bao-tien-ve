import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { convertPlaceholdersToPg } from '../src/db/pg-adapter';
import { csrfMiddleware, getRequestOrigin, isRequestHttps } from '../src/lib/security';
import type { AppEnv } from '../src/types';

describe('PostgreSQL adapter & Render proxy compatibility', () => {
  it('converts ? placeholders to $1, $2 while ignoring single-quoted string literals', () => {
    expect(convertPlaceholdersToPg('SELECT * FROM users WHERE email = ? AND id = ?')).toBe(
      'SELECT * FROM users WHERE email = $1 AND id = $2',
    );
    expect(
      convertPlaceholdersToPg("SELECT '?' AS q, 'it''s ?' AS e FROM shops WHERE id = ? AND name = ?"),
    ).toBe("SELECT '?' AS q, 'it''s ?' AS e FROM shops WHERE id = $1 AND name = $2");
    expect(convertPlaceholdersToPg('SELECT 1')).toBe('SELECT 1');
  });

  it('derives HTTPS origin behind Render reverse proxy and validates CSRF properly', async () => {
    const app = new Hono<AppEnv>();
    app.use('/api/*', csrfMiddleware);
    app.post('/api/shops', (c) =>
      c.json({
        ok: true,
        origin: getRequestOrigin(c),
        https: isRequestHttps(c),
      }),
    );

    const resOk = await app.request('http://127.0.0.1:10000/api/shops', {
      method: 'POST',
      headers: {
        Host: '3do-money.onrender.com',
        'X-Forwarded-Proto': 'https',
        'X-Requested-With': 'XMLHttpRequest',
        Origin: 'https://3do-money.onrender.com',
      },
    });
    expect(resOk.status).toBe(200);
    const data = (await resOk.json()) as { ok: boolean; origin: string; https: boolean };
    expect(data.origin).toBe('https://3do-money.onrender.com');
    expect(data.https).toBe(true);

    const resBad = await app.request('http://127.0.0.1:10000/api/shops', {
      method: 'POST',
      headers: {
        Host: '3do-money.onrender.com',
        'X-Forwarded-Proto': 'https',
        'X-Requested-With': 'XMLHttpRequest',
        Origin: 'https://evil.example',
      },
    });
    expect(resBad.status).toBe(403);
  });
});
