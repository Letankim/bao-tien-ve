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

export const kienlongbankParser: BankParser = {
  id: 'kienlongbank',
  bankName: 'KienlongBank',
  matches(raw: RawNotification): boolean {
    const s = `${raw.app ?? ''} ${raw.title ?? ''} ${raw.body}`.toLowerCase();
    return /\b(?:kien\s*long(?:\s*bank)?|klb)\b/i.test(s);
  },
  parse(raw: RawNotification): ParsedTransaction | null {
    const text = normalizeText(`${raw.title ?? ''} ${raw.body}`);
    const amt = extractSignedAmount(text);
    if (!amt) return null;

    return {
      bankName: 'KienlongBank',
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
