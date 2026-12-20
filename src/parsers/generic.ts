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

export const genericParser: BankParser = {
  id: 'generic',
  bankName: 'Ngân hàng',
  matches(): boolean {
    return true;
  },
  parse(raw: RawNotification): ParsedTransaction | null {
    const text = normalizeText(`${raw.title ?? ''} ${raw.body}`);
    const amt = extractSignedAmount(text);
    if (!amt) return null;

    const bankName = raw.app?.trim() || 'Ngân hàng';
    return {
      bankName,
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
