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

export const vcbParser: BankParser = {
  id: 'vcb',
  bankName: 'Vietcombank',
  matches(raw: RawNotification): boolean {
    const s = `${raw.app ?? ''} ${raw.title ?? ''} ${raw.body}`.toLowerCase();
    return /\b(vcb|vietcombank|digibank)\b/.test(s);
  },
  parse(raw: RawNotification): ParsedTransaction | null {
    const text = normalizeText(`${raw.title ?? ''} ${raw.body}`);
    const amt = extractSignedAmount(text);
    if (!amt) return null;

    const accountNumber = extractAccountFromText(text);
    const balance = extractBalanceFromText(text);
    const occurredAt = parseVnDateTime(text, raw.receivedAt);
    const vaCode = extractVaCode(text);

    let referenceCode: string | null = null;
    let content = '';
    const refMatch = text.match(/\bRef\b\s*[:\-]?\s*(.+)$/i);
    if (refMatch) {
      let rest = stripBalanceFromContent(refMatch[1]);
      // Optional machine ref token at start (e.g. "FT24012345.12345 NGUYEN THI LAN...")
      const refToken = rest.match(/^([A-Z0-9]{6,20}(?:\.\d+)?)\s+(.+)$/);
      if (refToken && /\d/.test(refToken[1])) {
        referenceCode = refToken[1];
        rest = refToken[2];
      }
      content = rest.trim();
    } else {
      content = extractContentFallback(text);
    }

    return {
      bankName: 'Vietcombank',
      accountNumber,
      vaCode,
      direction: amt.direction,
      amount: amt.amount,
      balance,
      content,
      referenceCode,
      occurredAt,
    };
  },
};
