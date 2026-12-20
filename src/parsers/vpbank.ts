import {
  extractAccountFromText,
  extractBalanceFromText,
  extractContentFallback,
  extractSignedAmount,
  extractVaCode,
  normalizeText,
  parseVnDateTime,
} from './helpers';
import type { BankParser, ParsedTransaction, RawNotification } from './types';

export const vpbankParser: BankParser = {
  id: 'vpbank',
  bankName: 'VPBank',
  matches(raw: RawNotification): boolean {
    const s = `${raw.app ?? ''} ${raw.title ?? ''} ${raw.body}`.toLowerCase();
    return /\b(vpbank|vp\s*bank|vpbank\s*neo)\b/.test(s);
  },
  parse(raw: RawNotification): ParsedTransaction | null {
    const text = normalizeText(`${raw.title ?? ''} ${raw.body}`);
    const amt = extractSignedAmount(text);
    if (!amt) return null;

    return {
      bankName: 'VPBank',
      accountNumber: extractAccountFromText(text),
      vaCode: extractVaCode(text),
      direction: amt.direction,
      amount: amt.amount,
      balance: extractBalanceFromText(text),
      content: extractContentFallback(text),
      referenceCode: null,
      occurredAt: parseVnDateTime(text, raw.receivedAt),
    };
  },
};
