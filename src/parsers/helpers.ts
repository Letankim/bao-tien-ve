import type { RawNotification } from './types';

export function normalizeText(input: string): string {
  return input
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n+/g, ' ')
    .trim();
}

export function isIgnoredNotification(raw: RawNotification): boolean {
  const combined = normalizeText(`${raw.title ?? ''} ${raw.body}`);
  const hasExplicitSignedAmount =
    /(?:^|[\s:|])([+-])\s*\d{1,3}(?:[.,]\d{3})+\s*(?:VND|VNĐ|đ|d)(?=$|[\s.,;!?|])/i.test(combined) ||
    /(?:PS|GD|Biến động|Bien dong)\s*[:\-]?\s*([+-])\s*[\d.,]+/i.test(combined);

  if (hasExplicitSignedAmount) {
    return false;
  }

  const ignorePatterns = [
    /\bOTP\b/i,
    /\bsmart\s*otp\b/i,
    /\bm[ãa]\s*x[áa]c\s*th[ựự]c\b/i,
    /\bđ[ăa]ng\s*nh[ậa]p\b/i,
    /\bkhuy[ếe]n\s*m[ãa]i\b/i,
    /\b[ưu]u\s*đ[ãa]i\b/i,
    /\bm[ãa]\s*k[íi]ch\s*ho[ạa]t\b/i,
  ];
  return ignorePatterns.some((re) => re.test(combined));
}

export function parseVndNumber(raw: string): number | null {
  let cleaned = raw.trim().replace(/\s+/g, '');
  // Drop trailing decimal .00 or ,00 if clearly 2-digit fractional decimals after 3-digit grouping
  if (/^\d{1,3}(?:,\d{3})+\.\d{2}$/.test(cleaned)) {
    cleaned = cleaned.replace(/\.\d{2}$/, '');
  } else if (/^\d{1,3}(?:\.\d{3})+,\d{2}$/.test(cleaned)) {
    cleaned = cleaned.replace(/,\d{2}$/, '');
  }
  const digits = cleaned.replace(/[.,]/g, '');
  if (!/^\d+$/.test(digits)) {
    return null;
  }
  const num = Number.parseInt(digits, 10);
  return Number.isFinite(num) ? num : null;
}

function buildIsoFromVnParts(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second = 0,
): string | null {
  const fullYear = year < 100 ? 2000 + year : year;
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) {
    return null;
  }
  const utcMs = Date.UTC(fullYear, month - 1, day, hour - 7, minute, second);
  const d = new Date(utcMs);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function parseVnDateTime(text: string, fallbackIso?: string): string {
  // DD/MM/YYYY HH:mm(:ss)? or DD-MM-YYYY HH:mm(:ss)? or DD/MM/YY HH:mm
  let m = text.match(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (m) {
    const iso = buildIsoFromVnParts(
      Number(m[3]),
      Number(m[2]),
      Number(m[1]),
      Number(m[4]),
      Number(m[5]),
      m[6] ? Number(m[6]) : 0,
    );
    if (iso) return iso;
  }

  // HH:mm(:ss)? DD/MM/YYYY or DD-MM-YYYY
  m = text.match(/\b(\d{1,2}):(\d{2})(?::(\d{2}))?\s+(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/);
  if (m) {
    const iso = buildIsoFromVnParts(
      Number(m[6]),
      Number(m[5]),
      Number(m[4]),
      Number(m[1]),
      Number(m[2]),
      m[3] ? Number(m[3]) : 0,
    );
    if (iso) return iso;
  }

  // YYYY-MM-DD HH:mm:ss
  m = text.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (m) {
    const iso = buildIsoFromVnParts(
      Number(m[1]),
      Number(m[2]),
      Number(m[3]),
      Number(m[4]),
      Number(m[5]),
      m[6] ? Number(m[6]) : 0,
    );
    if (iso) return iso;
  }

  if (fallbackIso) {
    const d = new Date(fallbackIso);
    if (!Number.isNaN(d.getTime())) {
      return d.toISOString();
    }
  }
  return new Date().toISOString();
}

export function stripBalanceFromContent(content: string): string {
  let cleaned = content.trim();
  // Remove trailing SD / So du / Số dư clauses
  cleaned = cleaned.replace(
    /(?:\|\s*)?\b(?:SD|So du|Số dư)\s*[:\-]?\s*[\d.,]+\s*(?:VND|VNĐ|đ|d)?\.?.*$/i,
    '',
  );
  // Remove leading ND: / Noi dung: / Mô tả: / GD: / Ref
  cleaned = cleaned.replace(
    /^(?:ND|Noi dung|Nội dung|Mo ta|Mô tả|Loi nhan|Lời nhắn|GD|Ref)\s*[:\-]?\s*/i,
    '',
  );
  return cleaned.replace(/\|\s*$/g, '').replace(/\s+/g, ' ').trim();
}

export function extractAccountFromText(text: string): string | null {
  const m = text.match(
    /(?:TK(?:\s+VCB)?|T[àa]i\s+kho[ảa]n)\s*[:\-]?\s*([0-9xX*•]{4,20})/i,
  );
  return m ? m[1] : null;
}

export function extractBalanceFromText(text: string): number | null {
  const m = text.match(
    /(?:\bSD\b|S[ốo]\s*d[ưuu])\s*[:\-]?\s*([\d.,]+)\s*(?:VND|VNĐ|đ|d)?/i,
  );
  return m ? parseVndNumber(m[1]) : null;
}

export function extractVaCode(text: string): string | null {
  const labelled = text.match(
    /(?:\bVA\b|TKTT|T[àa]i\s+kho[ảa]n\s+đ[ịi]nh\s+danh|subAccount)\s*[:\-]?\s*([A-Z0-9_-]{3,24})/i,
  );
  if (labelled) {
    return labelled[1];
  }
  const prefixed = text.match(/\b(V3C[A-Z0-9]{3,20})\b/);
  return prefixed ? prefixed[1] : null;
}

export function extractSignedAmount(
  text: string,
): { direction: 'in' | 'out'; amount: number } | null {
  // Prefer explicit + / - before number
  const signed = text.match(/([+-])\s*([\d.,]+)\s*(?:VND|VNĐ|đ|d)(?=$|[\s.,;!?|])/i);
  if (signed) {
    const amount = parseVndNumber(signed[2]);
    if (amount && amount > 0) {
      return {
        direction: signed[1] === '-' ? 'out' : 'in',
        amount,
      };
    }
  }

  // Fallback without currency right after sign (e.g. ACB: + 120,000 luc)
  const signedNoCur = text.match(/(?:^|[\s:(])([+-])\s*(\d{1,3}(?:[.,]\d{3})+|\d{4,})\b/);
  if (signedNoCur) {
    const amount = parseVndNumber(signedNoCur[2]);
    if (amount && amount > 0) {
      return {
        direction: signedNoCur[1] === '-' ? 'out' : 'in',
        amount,
      };
    }
  }

  // Phrased direction: tang / cong / nhan duoc vs giam / tru / thanh toan
  const inPhrase = text.match(
    /(?:t[ăa]ng|c[ộo]ng|nh[ậa]n\s+đ[ưu][ợo]c|bi[ếe]n\s+đ[ộo]ng\s*\+)\s*([\d.,]+)\s*(?:VND|VNĐ|đ|d)(?=$|[\s.,;!?|])/i,
  );
  if (inPhrase) {
    const amount = parseVndNumber(inPhrase[1]);
    if (amount && amount > 0) {
      return { direction: 'in', amount };
    }
  }

  const outPhrase = text.match(
    /(?:gi[ảa]m|tr[ừu]|chi\s+ti[êe]u|r[úu]t)\s*([\d.,]+)\s*(?:VND|VNĐ|đ|d)(?=$|[\s.,;!?|])/i,
  );
  if (outPhrase) {
    const amount = parseVndNumber(outPhrase[1]);
    if (amount && amount > 0) {
      return { direction: 'out', amount };
    }
  }

  return null;
}

export function extractContentFallback(text: string): string {
  const m = text.match(
    /(?:N[ộo]i\s+dung|Noi\s+dung|\bND\b|M[ôo]\s+t[ảa]|L[ờo]i\s+nh[ắa]n|\bRef\b|\bGD\b)\s*[:\-]?\s*(.+)$/i,
  );
  if (m) {
    return stripBalanceFromContent(m[1]);
  }

  // Fallback for bank notifications like KienlongBank that place the transfer memo right after balance
  const afterBalance = text.match(
    /(?:\bSD\b|S[ốo]\s*d[ưuu])\s*[:\-]?\s*[\d.,]+\s*(?:VND|VNĐ|đ|d)\.?\s+(.+)$/i,
  );
  if (afterBalance) {
    let memo = afterBalance[1].trim();
    memo = memo.replace(/\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\s+\d{1,2}:\d{2}(?::\d{2})?\s*$/g, '');
    memo = memo.replace(/\b\d{1,2}:\d{2}(?::\d{2})?\s+\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\s*$/g, '');
    return stripBalanceFromContent(memo);
  }

  return '';
}
