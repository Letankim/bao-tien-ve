import { CASSO_MAX_AGE_MS } from '../config/limits';
import { hmacHex, timingSafeEqual } from '../lib/crypto';
import { parseVnDateTime } from '../parsers/helpers';
import type { ParsedTransaction } from '../parsers/types';

export function sortObj(obj: unknown): unknown {
  if (obj === null || typeof obj !== 'object') {
    return obj;
  }
  if (Array.isArray(obj)) {
    return obj.map(sortObj);
  }
  const record = obj as Record<string, unknown>;
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(record).sort()) {
    sorted[key] = sortObj(record[key]);
  }
  return sorted;
}

export async function verifyCassoRequest(
  headers: Headers,
  rawBody: string,
  secret: string | null,
  options?: { nowMs?: number; maxAgeMs?: number },
): Promise<boolean> {
  if (!secret || secret.trim().length === 0) {
    return false;
  }
  const cleanSecret = secret.trim();

  const sigHeader = headers.get('x-casso-signature') ?? headers.get('X-Casso-Signature');
  if (sigHeader) {
    const parts = sigHeader.split(',').map((s) => s.trim());
    const tPart = parts.find((p) => p.startsWith('t='));
    const v1Part = parts.find((p) => p.startsWith('v1='));
    if (!tPart || !v1Part) {
      return false;
    }
    const timestamp = tPart.slice(2).trim();
    const signatureV1 = v1Part.slice(3).trim().toLowerCase();
    if (!timestamp || !signatureV1) {
      return false;
    }

    const tsNum = Number(timestamp);
    if (!Number.isFinite(tsNum) || tsNum <= 0) {
      return false;
    }
    const tsMs = tsNum < 1e12 ? tsNum * 1000 : tsNum;
    const nowMs = options?.nowMs ?? Date.now();
    const maxAgeMs = options?.maxAgeMs ?? CASSO_MAX_AGE_MS;
    if (Math.abs(nowMs - tsMs) > maxAgeMs) {
      return false;
    }

    try {
      const parsed = JSON.parse(rawBody) as unknown;
      const sorted = sortObj(parsed);
      const stringToSign = `${timestamp}.${JSON.stringify(sorted)}`;
      const expected = await hmacHex('SHA-512', cleanSecret, stringToSign);
      return timingSafeEqual(expected, signatureV1);
    } catch {
      return false;
    }
  }

  const secureToken = headers.get('secure-token') ?? headers.get('Secure-Token');
  if (secureToken) {
    return timingSafeEqual(secureToken.trim(), cleanSecret);
  }

  return false;
}

interface CassoItem {
  id?: number | string;
  reference?: string;
  tid?: string;
  description?: string;
  amount?: number;
  runningBalance?: number;
  cusum_balance?: number;
  transactionDateTime?: string;
  when?: string;
  accountNumber?: string;
  bankSubAccId?: string;
  bankName?: string;
  bankAbbreviation?: string;
  virtualAccountNumber?: string;
}

function mapCassoItem(item: CassoItem): ParsedTransaction | null {
  const rawAmount = Number(item.amount);
  if (!Number.isFinite(rawAmount) || rawAmount === 0) {
    return null;
  }

  const direction: 'in' | 'out' = rawAmount < 0 ? 'out' : 'in';
  const amount = Math.round(Math.abs(rawAmount));
  const rawBal = item.runningBalance ?? item.cusum_balance;
  const balance =
    typeof rawBal === 'number' && Number.isFinite(rawBal) ? Math.round(rawBal) : null;

  const accountNumber =
    item.accountNumber?.trim() || item.bankSubAccId?.trim() || null;
  const vaCode = item.virtualAccountNumber?.trim() || null;
  const referenceCode =
    item.reference?.trim() ||
    item.tid?.trim() ||
    (item.id != null ? `CASSO-${String(item.id)}` : null);

  return {
    bankName: item.bankName?.trim() || item.bankAbbreviation?.trim() || 'Casso',
    accountNumber,
    vaCode,
    direction,
    amount,
    balance,
    content: (item.description ?? '').trim(),
    referenceCode,
    occurredAt: parseVnDateTime(item.transactionDateTime ?? item.when ?? ''),
  };
}

export function normalizeCassoPayload(body: unknown): ParsedTransaction[] {
  if (!body || typeof body !== 'object') {
    return [];
  }
  const obj = body as { data?: unknown };
  const data = obj.data;
  if (!data) {
    return [];
  }
  const items = Array.isArray(data) ? data : [data];
  const result: ParsedTransaction[] = [];
  for (const item of items) {
    if (item && typeof item === 'object') {
      const mapped = mapCassoItem(item as CassoItem);
      if (mapped) {
        result.push(mapped);
      }
    }
  }
  return result;
}
