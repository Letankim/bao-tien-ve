import { describe, expect, it } from 'vitest';
import { buildAnalyticsReport, vnDateToUtcRange } from '../src/services/analytics';

describe('Revenue analytics service', () => {
  it('computes UTC+7 date range, previous period, and day keys accurately', () => {
    const res = vnDateToUtcRange('2026-12-10', '2026-12-12');
    expect(res.from).toBe('2026-12-10');
    expect(res.to).toBe('2026-12-12');
    expect(res.dayKeys).toEqual(['2026-12-10', '2026-12-11', '2026-12-12']);
    // 2026-12-10 00:00:00+07:00 == 2026-12-09T17:00:00.000Z
    expect(res.fromUtcIso).toBe('2026-12-09T17:00:00.000Z');
    // 2026-12-12 23:59:59.999+07:00 == 2026-12-12T16:59:59.999Z
    expect(res.toUtcIso).toBe('2026-12-12T16:59:59.999Z');
    // Previous 3-day period: 2026-12-07..2026-12-09
    expect(res.prevFromUtcIso).toBe('2026-12-06T17:00:00.000Z');
    expect(res.prevToUtcIso).toBe('2026-12-09T16:59:59.999Z');
  });

  it('clamps inverted or overly long date spans to <= 366 days', () => {
    const swapped = vnDateToUtcRange('2026-12-15', '2026-12-10');
    expect(swapped.from).toBe('2026-12-10');
    expect(swapped.to).toBe('2026-12-15');

    const longSpan = vnDateToUtcRange('2020-01-01', '2026-12-20');
    expect(longSpan.dayKeys.length).toBe(366);
  });

  it('buckets transactions into Vietnam dates/hours and calculates shares & growth', () => {
    const report = buildAnalyticsReport(
      [
        {
          shop_id: 's1',
          shop_name: 'Shop Hoa 1',
          source: 'ios_shortcut',
          bank_name: 'Vietcombank',
          direction: 'in',
          amount: 200000,
          // 2026-12-10T18:30:00Z == 2026-12-11 01:30 VN time!
          occurred_at: '2026-12-10T18:30:00.000Z',
        },
        {
          shop_id: 's2',
          shop_name: 'Shop Hoa 2',
          source: 'android',
          bank_name: 'MB Bank',
          direction: 'in',
          amount: 300000,
          // 2026-12-12T03:00:00Z == 2026-12-12 10:00 VN time
          occurred_at: '2026-12-12T03:00:00.000Z',
        },
        {
          shop_id: 's1',
          shop_name: 'Shop Hoa 1',
          source: 'sepay',
          bank_name: 'Vietcombank',
          direction: 'out',
          amount: 50000,
          occurred_at: '2026-12-12T04:00:00.000Z',
        },
      ],
      400000,
      ['2026-12-10', '2026-12-11', '2026-12-12'],
    );

    expect(report.summary.totalInAmount).toBe(500000);
    expect(report.summary.totalOutAmount).toBe(50000);
    expect(report.summary.netAmount).toBe(450000);
    expect(report.summary.inCount).toBe(2);
    expect(report.summary.outCount).toBe(1);
    expect(report.summary.avgInAmount).toBe(250000);
    expect(report.summary.growthPercent).toBe(25);
    expect(report.summary.activeDays).toBe(2);

    // Day 2026-12-10 has 0, 2026-12-11 gets the UTC 18:30 rollover tx
    expect(report.dailySeries[0].inAmount).toBe(0);
    expect(report.dailySeries[1].inAmount).toBe(200000);
    expect(report.dailySeries[2].inAmount).toBe(300000);
    expect(report.dailySeries[2].outAmount).toBe(50000);

    // Peak hour check
    expect(report.byHour[1].inAmount).toBe(200000);
    expect(report.byHour[10].inAmount).toBe(300000);

    // Breakdown checks
    expect(report.byShop[0].shopId).toBe('s2');
    expect(report.byShop[0].sharePercent).toBe(60);
    expect(report.byShop[1].sharePercent).toBe(40);
    expect(report.bySource).toHaveLength(2);
    expect(report.byBank).toHaveLength(2);
  });
});
