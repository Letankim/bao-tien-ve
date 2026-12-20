import { timingSafeEqual } from '../lib/crypto';
import { parseVnDateTime } from '../parsers/helpers';
import type { ParsedTransaction } from '../parsers/types';

export interface SepayWebhookPayload {
  id?: number | string;
  gateway?: string;
  transactionDate?: string;
  accountNumber?: string;
  subAccount?: string | null;
  code?: string | null;
  content?: string;
  description?: string;
  transferType?: 'in' | 'out' | string;
  transferAmount?: number;
  accumulated?: number;
  referenceCode?: string;
}

export async function verifySepayRequest(
  headers: Headers,
  _rawBody: string,
  expectedApiKey: string | null,
): Promise<boolean> {
  if (!expectedApiKey || expectedApiKey.trim().length === 0) {
    return false;
  }
  const auth = headers.get('authorization') ?? headers.get('Authorization');
  if (!auth) {
    return false;
  }
  const m = auth.trim().match(/^Apikey\s+(.+)$/i);
  if (!m) {
    return false;
  }
  return timingSafeEqual(m[1].trim(), expectedApiKey.trim());
}

export function normalizeSepayPayload(body: unknown): ParsedTransaction | null {
  if (!body || typeof body !== 'object') {
    return null;
  }
  const p = body as SepayWebhookPayload;
  const rawAmount = Number(p.transferAmount);
  if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
    return null;
  }

  const direction: 'in' | 'out' = p.transferType === 'out' ? 'out' : 'in';
  const content = (p.content?.trim() || p.description?.trim() || '').trim();
  const vaCode = p.subAccount?.trim() ? p.subAccount.trim() : null;
  const referenceCode = p.referenceCode?.trim()
    ? p.referenceCode.trim()
    : p.id != null
      ? `SEPAY-${String(p.id)}`
      : null;

  const balance =
    typeof p.accumulated === 'number' && Number.isFinite(p.accumulated)
      ? Math.round(p.accumulated)
      : null;

  return {
    bankName: p.gateway?.trim() || 'SePay',
    accountNumber: p.accountNumber?.trim() || null,
    vaCode,
    direction,
    amount: Math.round(rawAmount),
    balance,
    content,
    referenceCode,
    occurredAt: parseVnDateTime(p.transactionDate ?? ''),
  };
}
