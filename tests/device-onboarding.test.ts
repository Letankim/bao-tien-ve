import { describe, expect, it } from 'vitest';
import workerApp from '../src/index';
import {
  buildMacroDroidTemplate,
  slugifyFilename,
  VN_BANK_ANDROID_PACKAGES,
} from '../src/services/macrodroid';
import { isValidIcloudShortcutUrl } from '../src/services/settings';
import type { Env, Shop } from '../src/types';

function createIngestMockEnv() {
  const shop: Shop = {
    id: 'shop_test_1',
    user_id: 'usr_1',
    name: 'Quán Cà Phê 3DO',
    description: '',
    is_active: 1,
    ingest_api_key: 'btv_test_key_1234567890abcdef',
    sepay_api_key: null,
    casso_secret: null,
    created_at: '2026-12-01T00:00:00.000Z',
  };
  const rawLogs: Array<{ source: string; parseStatus: string; payloadJson: string }> = [];
  const rateLimits = new Map<string, { count: number; reset_at: number }>();

  const db = {
    prepare(sql: string) {
      const normalized = sql.replace(/\s+/g, ' ').trim();
      let bound: unknown[] = [];
      const stmt = {
        bind(...values: unknown[]) {
          bound = values;
          return stmt;
        },
        async first<T>() {
          if (normalized.includes('FROM rate_limits WHERE key = ?')) {
            return (rateLimits.get(String(bound[0])) ?? null) as T | null;
          }
          if (normalized.includes('FROM shops WHERE ingest_api_key = ?')) {
            return (bound[0] === shop.ingest_api_key ? shop : null) as T | null;
          }
          return null;
        },
        async all<T>() {
          return { results: [] as T[], success: true, meta: {} };
        },
        async run() {
          if (normalized.startsWith('INSERT INTO rate_limits')) {
            rateLimits.set(String(bound[0]), {
              count: Number(bound[1]),
              reset_at: Number(bound[2]),
            });
          } else if (normalized.startsWith('UPDATE rate_limits SET count = count + 1')) {
            const cur = rateLimits.get(String(bound[0]));
            if (cur) cur.count += 1;
          } else if (normalized.startsWith('INSERT INTO raw_logs')) {
            rawLogs.push({
              source: String(bound[2]),
              payloadJson: String(bound[3]),
              parseStatus: String(bound[4]),
            });
          }
          return { results: [], success: true, meta: { changes: 1 } };
        },
      };
      return stmt;
    },
  };

  const env: Env = {
    DB: db as unknown as D1Database,
    APP_ENCRYPTION_KEY: 'test-key-at-least-16-chars',
    DISABLE_AUTO_SEED: 'true',
  };

  return { env, shop, rawLogs };
}

describe('iOS Shortcut URL validation', () => {
  it('accepts valid iCloud shortcut URLs and rejects invalid or malicious ones', () => {
    expect(isValidIcloudShortcutUrl('https://www.icloud.com/shortcuts/abc123def456')).toBe(true);
    expect(isValidIcloudShortcutUrl('https://icloud.com/shortcuts/abcd-efgh_1234/')).toBe(true);

    expect(isValidIcloudShortcutUrl('http://www.icloud.com/shortcuts/abc123def456')).toBe(false);
    expect(isValidIcloudShortcutUrl('https://evil.com/shortcuts/abc123def456')).toBe(false);
    expect(isValidIcloudShortcutUrl('javascript:alert(1)')).toBe(false);
    expect(isValidIcloudShortcutUrl('https://www.icloud.com/shortcuts/abc123?redirect=evil')).toBe(false);
    expect(isValidIcloudShortcutUrl('')).toBe(false);
  });
});

describe('MacroDroid dynamic .macro generator', () => {
  it('builds a valid template embedding shop endpoint, API key, and VN bank packages', () => {
    expect(slugifyFilename('Quán Cà Phê Đẹp #1')).toBe('quan-ca-phe-dep-1');

    const tpl = buildMacroDroidTemplate({
      shopName: 'Quán Cà Phê 3DO',
      endpointUrl: 'https://money.3dotech.vn/api/ingest/android',
      apiKey: 'btv_secret_key_999',
    }) as {
      exportFormat: number;
      macro: {
        m_name: string;
        m_triggerList: Array<{ m_classType: string; m_packageNameList: string[] }>;
        m_actionList: Array<{
          m_classType: string;
          requestConfig: {
            urlToOpen: string;
            requestType: number;
            contentBodyText: string;
            headerParams: Array<{ paramName: string; paramValue: string }>;
          };
        }>;
      };
    };

    expect(tpl.exportFormat).toBe(1);
    expect(tpl.macro.m_name).toContain('Quán Cà Phê 3DO');
    expect(tpl.macro.m_triggerList[0].m_classType).toBe('NotificationTrigger');
    expect(tpl.macro.m_triggerList[0].m_packageNameList).toHaveLength(
      VN_BANK_ANDROID_PACKAGES.length,
    );
    expect(tpl.macro.m_triggerList[0].m_packageNameList).toContain('com.VCB');
    expect(tpl.macro.m_triggerList[0].m_packageNameList).toContain('com.mbmobile');

    const req = tpl.macro.m_actionList[0].requestConfig;
    expect(req.urlToOpen).toBe('https://money.3dotech.vn/api/ingest/android');
    expect(req.requestType).toBe(1);
    expect(req.headerParams).toContainEqual({ paramName: 'x-api-key', paramValue: 'btv_secret_key_999' });
    expect(req.contentBodyText).toContain('{notification}');
  });
});

describe('Device ingest ping test', () => {
  it('handles ping: true and body: "ping" for both iOS and Android without parsing as transaction', async () => {
    const { env, shop, rawLogs } = createIngestMockEnv();

    const iosRes = await workerApp.request(
      'http://localhost/api/ingest/ios',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': shop.ingest_api_key,
        },
        body: JSON.stringify({ ping: true, app: 'iOS Shortcut' }),
      },
      env,
    );
    expect(iosRes.status).toBe(200);
    const iosJson = await iosRes.json<{ ok: boolean; status: string }>();
    expect(iosJson.ok).toBe(true);
    expect(iosJson.status).toBe('ping_ok');

    const androidRes = await workerApp.request(
      'http://localhost/api/ingest/android',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': shop.ingest_api_key,
        },
        body: JSON.stringify({ body: 'ping' }),
      },
      env,
    );
    expect(androidRes.status).toBe(200);
    const androidJson = await androidRes.json<{ ok: boolean; status: string }>();
    expect(androidJson.ok).toBe(true);
    expect(androidJson.status).toBe('ping_ok');

    expect(rawLogs).toHaveLength(2);
    expect(rawLogs[0]).toMatchObject({ source: 'ios_shortcut', parseStatus: 'ping_ok' });
    expect(rawLogs[1]).toMatchObject({ source: 'android', parseStatus: 'ping_ok' });
  });
});
