import { acbParser } from './acb';
import { bidvParser } from './bidv';
import { genericParser } from './generic';
import { isIgnoredNotification } from './helpers';
import { kienlongbankParser } from './kienlongbank';
import { mbParser } from './mb';
import { momoParser } from './momo';
import { tcbParser } from './tcb';
import { tpbankParser } from './tpbank';
import type { BankParser, ParsedTransaction, RawNotification } from './types';
import { vcbParser } from './vcb';
import { vpbankParser } from './vpbank';

const BANK_PARSERS: BankParser[] = [
  vcbParser,
  mbParser,
  tcbParser,
  bidvParser,
  acbParser,
  vpbankParser,
  tpbankParser,
  kienlongbankParser,
  momoParser,
];

export function parseNotification(raw: RawNotification): ParsedTransaction | null {
  if (!raw.body || raw.body.trim().length === 0) {
    return null;
  }
  if (isIgnoredNotification(raw)) {
    return null;
  }

  for (const parser of BANK_PARSERS) {
    if (parser.matches(raw)) {
      const parsed = parser.parse(raw);
      if (parsed && Number.isInteger(parsed.amount) && parsed.amount > 0) {
        return parsed;
      }
    }
  }

  const fallback = genericParser.parse(raw);
  if (fallback && Number.isInteger(fallback.amount) && fallback.amount > 0) {
    return fallback;
  }
  return null;
}
