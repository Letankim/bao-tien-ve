import { describe, expect, it } from 'vitest';
import { parseNotification } from '../src/parsers';

describe('Vietnamese bank notification parsers', () => {
  it('parses Vietcombank incoming with Ref and strips balance from content', () => {
    const res = parseNotification({
      app: 'VCB Digibank',
      body: 'So du TK VCB 101756548 +185,000 VND luc 14-12-2026 13:52:10. So du 12,500,000 VND. Ref NGUYEN THI LAN chuyen tien dat hoa',
    });
    expect(res).not.toBeNull();
    expect(res!.bankName).toBe('Vietcombank');
    expect(res!.accountNumber).toBe('101756548');
    expect(res!.direction).toBe('in');
    expect(res!.amount).toBe(185000);
    expect(res!.balance).toBe(12500000);
    expect(res!.content).toBe('NGUYEN THI LAN chuyen tien dat hoa');
    expect(res!.occurredAt).toBe('2026-12-14T06:52:10.000Z');
  });

  it('parses Vietcombank outgoing transaction and extracts machine reference code', () => {
    const res = parseNotification({
      app: 'VCB Digibank',
      body: 'SD TK 0011001236548 -50,000 VND luc 15-12-2026 08:49:00. So du 1,000,000 VND. Ref FT26349123 thanh toan phi',
    });
    expect(res).not.toBeNull();
    expect(res!.direction).toBe('out');
    expect(res!.amount).toBe(50000);
    expect(res!.referenceCode).toBe('FT26349123');
    expect(res!.content).toBe('thanh toan phi');
  });

  it('extracts explicit VA code from notification text', () => {
    const res = parseNotification({
      app: 'VCB Digibank',
      body: 'So du TK VCB 101756548 +185,000 VND luc 14-12-2026 13:52:10. So du 12,500,000 VND. Ref VA:VA001 NGUYEN THI LAN chuyen tien dat hoa',
    });
    expect(res).not.toBeNull();
    expect(res!.vaCode).toBe('VA001');
  });

  it('parses MB Bank notification', () => {
    const res = parseNotification({
      app: 'MB Bank',
      body: 'TK 0987654321|GD: +250,000VND 14/12/26 13:52 |SD: 5,000,000VND|ND: NGUYEN VAN A chuyen tien',
    });
    expect(res).not.toBeNull();
    expect(res!.bankName).toBe('MB Bank');
    expect(res!.accountNumber).toBe('0987654321');
    expect(res!.amount).toBe(250000);
    expect(res!.balance).toBe(5000000);
    expect(res!.content).toBe('NGUYEN VAN A chuyen tien');
  });

  it('parses Techcombank notification', () => {
    const res = parseNotification({
      app: 'Techcombank',
      body: '+ 150,000 VND Tài khoản: 19036548123 Số dư: 10,000,000 VND Nội dung: NGUYEN VAN A CK',
    });
    expect(res).not.toBeNull();
    expect(res!.bankName).toBe('Techcombank');
    expect(res!.accountNumber).toBe('19036548123');
    expect(res!.amount).toBe(150000);
    expect(res!.content).toBe('NGUYEN VAN A CK');
  });

  it('parses BIDV notification', () => {
    const res = parseNotification({
      app: 'BIDV SmartBanking',
      body: 'Tai khoan 21510001234567 +500,000 VND luc 14/12/2026 09:30. So du: 8,000,000 VND. ND: thanh toan don 123',
    });
    expect(res).not.toBeNull();
    expect(res!.bankName).toBe('BIDV');
    expect(res!.accountNumber).toBe('21510001234567');
    expect(res!.amount).toBe(500000);
    expect(res!.content).toBe('thanh toan don 123');
  });

  it('parses ACB notification', () => {
    const res = parseNotification({
      app: 'ACB ONE',
      body: 'ACB: TK 12345678(VND) + 120,000 luc 14:20 14/12/2026. So du 3,000,000. GD: NGUYEN VAN B CK',
    });
    expect(res).not.toBeNull();
    expect(res!.bankName).toBe('ACB');
    expect(res!.accountNumber).toBe('12345678');
    expect(res!.amount).toBe(120000);
    expect(res!.content).toBe('NGUYEN VAN B CK');
  });

  it('parses VPBank notification', () => {
    const res = parseNotification({
      app: 'VPBank NEO',
      body: 'TK 123456789 tang 300,000 VND luc 14/12/2026 10:15. So du 4,500,000 VND. ND: dat coc',
    });
    expect(res).not.toBeNull();
    expect(res!.bankName).toBe('VPBank');
    expect(res!.direction).toBe('in');
    expect(res!.amount).toBe(300000);
    expect(res!.content).toBe('dat coc');
  });

  it('parses TPBank notification', () => {
    const res = parseNotification({
      app: 'TPBank',
      body: 'TPBank: (14/12/26 11:00) TK 000012345678 PS: +75.000 VND SD: 1.200.000 VND ND: mua hoa',
    });
    expect(res).not.toBeNull();
    expect(res!.bankName).toBe('TPBank');
    expect(res!.amount).toBe(75000);
    expect(res!.balance).toBe(1200000);
    expect(res!.content).toBe('mua hoa');
  });

  it('parses MoMo notification', () => {
    const res = parseNotification({
      app: 'MoMo',
      body: 'Bạn vừa nhận được 99.000đ từ NGUYEN THI A. Lời nhắn: tra tien hoa',
    });
    expect(res).not.toBeNull();
    expect(res!.bankName).toBe('MoMo');
    expect(res!.direction).toBe('in');
    expect(res!.amount).toBe(99000);
    expect(res!.content).toBe('tra tien hoa');
  });

  it('parses real KienlongBank Plus notification mentioning MoMo in memo', () => {
    const res = parseNotification({
      app: 'KienLongBank',
      title: 'KienlongBank - Nhận Tiền Thành Công',
      body: [
        'Thay đổi số dư TK 0865341745',
        'Số tiền giao dịch +2,000VND',
        'Số dư 1,174,671VND',
        '6355MOMOM2QMMADR 577018 LE TAN KIM chuyen tien qua MoMo',
        '21/12/2026 00:00:30',
      ].join('\n'),
    });
    expect(res).not.toBeNull();
    expect(res!.bankName).toBe('KienlongBank');
    expect(res!.accountNumber).toBe('0865341745');
    expect(res!.direction).toBe('in');
    expect(res!.amount).toBe(2000);
    expect(res!.balance).toBe(1174671);
    expect(res!.content).toBe('6355MOMOM2QMMADR 577018 LE TAN KIM chuyen tien qua MoMo');
    expect(res!.occurredAt).toBe('2026-12-20T17:00:30.000Z');
  });

  it('parses KienlongBank notification from generic iOS Shortcut app label without title', () => {
    const res = parseNotification({
      app: 'iOS Shortcut',
      body: [
        'KienlongBank - Nhận Tiền Thành Công',
        'Thay đổi số dư TK 0865341745',
        'Số tiền giao dịch +2,000VND',
        'Số dư 1,174,671VND',
        '6355MOMOM2QMMADR 577018 LE TAN KIM chuyen tien qua MoMo',
        '21/12/2026 00:00:30',
      ].join('\n'),
    });
    expect(res).not.toBeNull();
    expect(res!.bankName).toBe('KienlongBank');
    expect(res!.accountNumber).toBe('0865341745');
    expect(res!.amount).toBe(2000);
    expect(res!.balance).toBe(1174671);
    expect(res!.content).toBe('6355MOMOM2QMMADR 577018 LE TAN KIM chuyen tien qua MoMo');
  });

  it('does not let MoMo hijack another bank notification that mentions MoMo in memo', () => {
    const res = parseNotification({
      app: 'VietinBank',
      body: 'Thay đổi số dư TK 102003004005 Số tiền giao dịch +50,000VND Số dư 500,000VND NGUYEN VAN A chuyen tien qua MoMo 21/12/2026 09:00:00',
    });
    expect(res).not.toBeNull();
    expect(res!.bankName).toBe('VietinBank');
    expect(res!.accountNumber).toBe('102003004005');
    expect(res!.amount).toBe(50000);
    expect(res!.balance).toBe(500000);
    expect(res!.content).toBe('NGUYEN VAN A chuyen tien qua MoMo');
  });

  it('parses generic fallback notification', () => {
    const res = parseNotification({
      app: 'Sacombank',
      body: 'TK 060012349999 +220,000 VND luc 15/12/2026 16:00. ND: mua bo hoa',
    });
    expect(res).not.toBeNull();
    expect(res!.bankName).toBe('Sacombank');
    expect(res!.amount).toBe(220000);
    expect(res!.content).toBe('mua bo hoa');
  });

  it('ignores OTP, login, and promotional notifications', () => {
    expect(
      parseNotification({
        app: 'VCB Digibank',
        body: 'Ma OTP xac thuc giao dich 185000 VND la 482910. Khong chia se.',
      }),
    ).toBeNull();
    expect(
      parseNotification({
        app: 'MB Bank',
        body: 'Cảnh báo đăng nhập trên thiết bị mới lúc 10:00',
      }),
    ).toBeNull();
    expect(
      parseNotification({
        app: 'MoMo',
        body: 'Ưu đãi hoàn tiền lên tới 50.000đ khi thanh toán hóa đơn!',
      }),
    ).toBeNull();
  });
});
