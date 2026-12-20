import { describe, expect, it } from 'vitest';
import { formatVietnamDateTime, formatVnd, formatZaloMessage } from '../src/lib/format';

describe('Zalo message formatter', () => {
  it('matches the exact screenshot format with VA Quầy 1', () => {
    const msg = formatZaloMessage(
      {
        bankName: 'Vietcombank',
        accountNumber: '101756548',
        vaCode: 'VA001',
        vaLabel: 'VA Quầy 1',
        direction: 'in',
        amount: 185000,
        balance: 12500000,
        content: 'NGUYEN THI LAN chuyen tien dat hoa',
        referenceCode: null,
        occurredAt: '2026-12-14T06:52:00.000Z',
      },
      { showBalance: false },
    );

    expect(msg).toBe(
      [
        'Tiền vào: +185.000 đ',
        'Tài khoản: Vietcombank ••••6548 · VA Quầy 1',
        'Nội dung: NGUYEN THI LAN chuyen tien dat hoa',
        'Lúc: 13:52 14/12/2026',
      ].join('\n'),
    );
  });

  it('matches the exact screenshot format without VA', () => {
    const msg = formatZaloMessage(
      {
        bankName: 'Vietcombank',
        accountNumber: '101756548',
        vaCode: null,
        vaLabel: null,
        direction: 'in',
        amount: 51000,
        balance: 9000000,
        content: 'TRAN VAN MINH chuyen tien',
        referenceCode: null,
        occurredAt: '2026-12-15T01:49:00.000Z',
      },
      { showBalance: false },
    );

    expect(msg).toBe(
      [
        'Tiền vào: +51.000 đ',
        'Tài khoản: Vietcombank ••••6548',
        'Nội dung: TRAN VAN MINH chuyen tien',
        'Lúc: 08:49 15/12/2026',
      ].join('\n'),
    );
  });

  it('formats outgoing transaction and optionally includes balance', () => {
    const msg = formatZaloMessage(
      {
        bankName: 'MB Bank',
        accountNumber: '0987654321',
        vaCode: null,
        direction: 'out',
        amount: 50000,
        balance: 4950000,
        content: 'Tra tien ship',
        referenceCode: null,
        occurredAt: '2026-12-15T02:05:00.000Z',
      },
      { showBalance: true },
    );

    expect(msg).toBe(
      [
        'Tiền ra: -50.000 đ',
        'Tài khoản: MB Bank ••••4321',
        'Nội dung: Tra tien ship',
        'Số dư: 4.950.000 đ',
        'Lúc: 09:05 15/12/2026',
      ].join('\n'),
    );
  });

  it('formats VND and Vietnam time correctly', () => {
    expect(formatVnd(185000)).toBe('185.000');
    expect(formatVnd(12500000)).toBe('12.500.000');
    expect(formatVietnamDateTime('2026-12-14T06:52:00.000Z')).toBe('13:52 14/12/2026');
  });
});
