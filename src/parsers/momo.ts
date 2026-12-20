import {
  extractBalanceFromText,
  extractContentFallback,
  extractSignedAmount,
  normalizeText,
  parseVnDateTime,
  stripBalanceFromContent,
} from './helpers';
import type { BankParser, ParsedTransaction, RawNotification } from './types';

export const momoParser: BankParser = {
  id: 'momo',
  bankName: 'MoMo',
  matches(raw: RawNotification): boolean {
    const s = `${raw.app ?? ''} ${raw.title ?? ''} ${raw.body}`.toLowerCase();
    return /\bmomo\b/.test(s);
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
