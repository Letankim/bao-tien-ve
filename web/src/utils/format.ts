export function formatVnd(amount: number): string {
  const intStr = String(Math.abs(Math.round(amount)));
  return intStr.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function maskAccount(account?: string | null): string {
  if (!account) return '';
  const digits = account.replace(/\D/g, '');
  const tail = digits.length >= 4 ? digits.slice(-4) : account.trim().slice(-4);
  return tail ? `••••${tail}` : '';
}

export function formatVnDateTime(isoOrDate: string | Date): string {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) return '';
  const vn = new Date(d.getTime() + 7 * 60 * 60 * 1000);
  const hh = String(vn.getUTCHours()).padStart(2, '0');
  const mm = String(vn.getUTCMinutes()).padStart(2, '0');
  const dd = String(vn.getUTCDate()).padStart(2, '0');
  const mo = String(vn.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = vn.getUTCFullYear();
  return `${hh}:${mm} ${dd}/${mo}/${yyyy}`;
}

const VN_DAYS = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];

export function formatVnTodayHeader(now = new Date()): string {
  const vn = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const dayName = VN_DAYS[vn.getUTCDay()];
  const dd = String(vn.getUTCDate()).padStart(2, '0');
  const mo = String(vn.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = vn.getUTCFullYear();
  return `${dayName} ngày ${dd}/${mo}/${yyyy}`;
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
