import {
  extractBalanceFromText,
  extractContentFallback,
  extractSignedAmount,
  normalizeText,
  parseVnDateTime,
  stripBalanceFromContent,
} from './helpers';
import type { BankParser, ParsedTransaction, RawNotification } from './types';

const GENERIC_SOURCE_APPS = new Set(['ios shortcut', 'android', 'notification', 'shortcuts']);

const BANK_TRANSFER_HINT_RE =
  /thay\s+đ[ổo]i\s+s[ốo]\s+d[ưuu]\s+tk|s[ốo]\s+ti[ềe]n\s+giao\s+d[ịi]ch|chuy[ểe]n\s+ti[ềe]n\s+qua\s+momo|t[ừu]\s+momo/i;

export const momoParser: BankParser = {
  id: 'momo',
  bankName: 'MoMo',
  matches(raw: RawNotification): boolean {
    const appLower = (raw.app ?? '').trim().toLowerCase();
    const titleLower = (raw.title ?? '').trim().toLowerCase();
    const bodyLower = raw.body.toLowerCase();

    if (/\bmomo\b/.test(appLower) || /\bmomo\b/.test(titleLower)) {
      return true;
    }

    if (appLower && !GENERIC_SOURCE_APPS.has(appLower)) {
      return false;
    }

    if (BANK_TRANSFER_HINT_RE.test(bodyLower)) {
      return false;
    }

    return /\bmomo\b/.test(bodyLower);
  },
  parse(raw: RawNotification): ParsedTransaction | null {
    const text = normalizeText(`${raw.title ?? ''} ${raw.body}`);
    const amt = extractSignedAmount(text);
    if (!amt) return null;

    let content = extractContentFallback(text);
    if (!content) {
      const fromMatch = text.match(/t[ừu]\s+([^.]+)\./i);
      if (fromMatch) {
        content = stripBalanceFromContent(fromMatch[1]);
      }
    }

    return {
      bankName: 'MoMo',
      accountNumber: null,
      vaCode: null,
      direction: amt.direction,
      amount: amt.amount,
      balance: extractBalanceFromText(text),
      content,
      referenceCode: null,
      occurredAt: parseVnDateTime(text, raw.receivedAt),
    };
  },
};
