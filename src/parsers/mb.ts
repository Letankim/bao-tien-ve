import {
  extractAccountFromText,
  extractBalanceFromText,
  extractContentFallback,
  extractSignedAmount,
  extractVaCode,
  normalizeText,
  parseVnDateTime,
  stripBalanceFromContent,
} from './helpers';
import type { BankParser, ParsedTransaction, RawNotification } from './types';

export const mbParser: BankParser = {
  id: 'mb',
  bankName: 'MB Bank',
  matches(raw: RawNotification): boolean {
    const s = `${raw.app ?? ''} ${raw.title ?? ''} ${raw.body}`.toLowerCase();
    return /\b(mb|mbbank|mb\s*bank)\b/.test(s);
  },
  parse(raw: RawNotification): ParsedTransaction | null {
    const text = normalizeText(`${raw.title ?? ''} ${raw.body}`);
    const amt = extractSignedAmount(text);
    if (!amt) return null;

    const accountNumber = extractAccountFromText(text);
    const balance = extractBalanceFromText(text);
    const occurredAt = parseVnDateTime(text, raw.receivedAt);
    const vaCode = extractVaCode(text);

    let content = '';
    const ndMatch = text.match(/(?:\|\s*)?\bND\s*[:\-]\s*(.+)$/i);
    if (ndMatch) {
      content = stripBalanceFromContent(ndMatch[1]);
    } else {
      content = extractContentFallback(text);
    }

    return {
      bankName: 'MB Bank',
      accountNumber,
      vaCode,
      direction: amt.direction,
      amount: amt.amount,
      balance,
      content,
      referenceCode: null,
      occurredAt,
    };
  },
};
