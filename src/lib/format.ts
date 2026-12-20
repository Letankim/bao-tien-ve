import type { ParsedTransaction } from '../parsers/types';

export function formatVnd(amount: number): string {
  const intStr = String(Math.abs(Math.round(amount)));
  return intStr.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function last4Digits(account?: string | null): string {
  if (!account) return '';
  const digits = account.replace(/\D/g, '');
  if (digits.length >= 4) {
    return digits.slice(-4);
  }
  const trimmed = account.trim();
  return trimmed.length > 4 ? trimmed.slice(-4) : trimmed;
}

export function maskAccount(account?: string | null): string {
  const last4 = last4Digits(account);
  return last4 ? `••••${last4}` : '';
}

export function formatVietnamDateTime(isoOrDate: string | Date): string {
  const date = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;
  const vnTime = new Date(safeDate.getTime() + 7 * 60 * 60 * 1000);
  const hh = String(vnTime.getUTCHours()).padStart(2, '0');
  const mm = String(vnTime.getUTCMinutes()).padStart(2, '0');
  const dd = String(vnTime.getUTCDate()).padStart(2, '0');
  const mo = String(vnTime.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = vnTime.getUTCFullYear();
  return `${hh}:${mm} ${dd}/${mo}/${yyyy}`;
}

export function sanitizeContent(content?: string | null): string {
  if (!content) return '';
  return content
    .replace(/\b(?:SD|So du|Số dư)\s*[:\-]?\s*[\d.,]+\s*(?:VND|VNĐ|đ|d)?/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function formatZaloMessage(
  tx: ParsedTransaction & { vaLabel?: string | null },
  options: { showBalance: boolean },
): string {
  const sign = tx.direction === 'out' ? '-' : '+';
  const dirLabel = tx.direction === 'out' ? 'Tiền ra' : 'Tiền vào';
  const lines: string[] = [`${dirLabel}: ${sign}${formatVnd(tx.amount)} đ`];

  const masked = maskAccount(tx.accountNumber);
  const vaPart = tx.vaLabel?.trim() || tx.vaCode?.trim() || '';
  let accountLine = `Tài khoản: ${tx.bankName}`;
  if (masked) {
    accountLine += ` ${masked}`;
  }
  if (vaPart) {
    accountLine += ` · ${vaPart}`;
  }
  lines.push(accountLine);

  const cleanContent = sanitizeContent(tx.content);
  if (cleanContent) {
    lines.push(`Nội dung: ${cleanContent}`);
  }

  if (options.showBalance && tx.balance != null) {
    lines.push(`Số dư: ${formatVnd(tx.balance)} đ`);
  }

  lines.push(`Lúc: ${formatVietnamDateTime(tx.occurredAt)}`);
  return lines.join('\n');
}
