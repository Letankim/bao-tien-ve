import { describe, expect, it, vi } from 'vitest';
import workerApp from '../src/index';
import { HTML_CACHE_CONTROL, STATIC_CSP, isStaticAssetPath } from '../src/lib/static';
import type { Env } from '../src/types';

function createMockEnv(html = '<!doctype html><html><body><div id="root"></div></body></html>'): Env {
  const fetchSpy = vi.fn(async (input: RequestInfo | URL) => {
    const req = input instanceof Request ? input : new Request(input);
    const url = new URL(req.url);
    if (url.pathname === '/') {
      return new Response(req.method === 'HEAD' ? null : html, {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    }
    return new Response('Not found', { status: 404 });
  });

  return {
    DB: {} as D1Database,
    ASSETS: { fetch: fetchSpy } as unknown as Fetcher,
    APP_ENCRYPTION_KEY: 'test-key-at-least-16-chars',
    APP_NAME: '3DO Money',
  };
}

describe('isStaticAssetPath', () => {
  it('identifies static asset paths and file extensions', () => {
    expect(isStaticAssetPath('/assets/index-abc.js')).toBe(true);
    expect(isStaticAssetPath('/assets/missing')).toBe(true);
    expect(isStaticAssetPath('/favicon.svg')).toBe(true);
    expect(isStaticAssetPath('/robots.txt')).toBe(true);
    expect(isStaticAssetPath('/assets/chunk.js.map')).toBe(true);
    expect(isStaticAssetPath('/fonts/inter.woff2')).toBe(true);
  });

  it('allows SPA routes without file extensions', () => {
    expect(isStaticAssetPath('/')).toBe(false);
    expect(isStaticAssetPath('/login')).toBe(false);
    expect(isStaticAssetPath('/shops')).toBe(false);
    expect(isStaticAssetPath('/shops/12345')).toBe(false);
    expect(isStaticAssetPath('/transactions')).toBe(false);
    expect(isStaticAssetPath('/audit-logs')).toBe(false);
  });
});

describe('Worker SPA fallback and static asset 404 protection', () => {
  it('returns 404 (not text/html) for missing JS assets', async () => {
    const env = createMockEnv();
    const res = await workerApp.request('http://localhost/assets/old-hash.js', undefined, env);
    expect(res.status).toBe(404);
    expect(res.headers.get('Content-Type') ?? '').not.toContain('text/html');
  });

  it('returns 404 (not text/html) for missing root files like /missing.svg', async () => {
    const env = createMockEnv();
    const res = await workerApp.request('http://localhost/missing.svg', undefined, env);
    expect(res.status).toBe(404);
    expect(res.headers.get('Content-Type') ?? '').not.toContain('text/html');
  });

  it('serves SPA index.html with no-cache and CSP headers for client routes', async () => {
    const env = createMockEnv();

    for (const path of ['/login', '/shops/abc123']) {
      const res = await workerApp.request(`http://localhost${path}`, undefined, env);
      expect(res.status).toBe(200);
      expect(res.headers.get('Content-Type')).toContain('text/html');
      expect(res.headers.get('Cache-Control')).toBe(HTML_CACHE_CONTROL);
      expect(res.headers.get('Content-Security-Policy')).toBe(STATIC_CSP);
      const body = await res.text();
      expect(body).toContain('<!doctype html>');
    }
  });

  it('keeps /api/* 404 responses as JSON', async () => {
    const env = createMockEnv();
    const res = await workerApp.request('http://localhost/api/nonexistent', undefined, env);
    expect(res.status).toBe(404);
    const data = await res.json<{ ok: boolean; code: string }>();
    expect(data).toEqual({ ok: false, error: 'Not found', code: 'NOT_FOUND' });
  });
});
