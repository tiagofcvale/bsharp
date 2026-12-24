import type { RecurringRule } from '@/domain/models';
import { expandRecurringRules, getCycleKeyForRule } from '@/engine/recurrence';

const makeRule = (overrides: Partial<RecurringRule>): RecurringRule => ({
  id: 'r1',
  title: 'Rule',
  type: 'expense',
  amountCents: 5000,
  frequency: 'monthly',
  dayOfMonth: 1,
  active: true,
  settledCycles: [],
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  ...overrides,
});

describe('engine/recurrence (US-03)', () => {
  it('clamps monthly rules scheduled on day 31 onto shorter months (Feb 28/29 & Apr 30)', () => {
    const rent = makeRule({
      id: 'rent',
      title: 'Monthly Rent',
      amountCents: 65000,
      frequency: 'monthly',
      dayOfMonth: 31,
    });

    const nonLeap = expandRecurringRules([rent], '2026-01-25', '2026-05-05');
    expect(nonLeap.map((o) => o.date)).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
    ]);

    const leapFeb = expandRecurringRules([rent], '2024-02-01', '2024-02-29');
    expect(leapFeb.map((o) => o.date)).toEqual(['2024-02-29']);
  });

  it('expands weekly rules accurately across 7-day and 14-day windows', () => {
    // 2026-12-24 is Thursday (dayOfWeek = 4)
    const transit = makeRule({
      id: 'weekly-fuel',
      title: 'Weekly Transit',
      amountCents: 2000,
      frequency: 'weekly',
      dayOfMonth: undefined,
      dayOfWeek: 4,
    });

    const oneWeek = expandRecurringRules([transit], '2026-12-24', '2026-12-30');
    expect(oneWeek).toHaveLength(1);
    expect(oneWeek[0].date).toBe('2026-12-24');

    const twoWeeks = expandRecurringRules([transit], '2026-12-24', '2027-01-06');
    expect(twoWeeks.map((o) => o.date)).toEqual(['2026-12-24', '2026-12-31']);
  });

  it('skips inactive rules and prevents double-counting settled cycles', () => {
    const monthlyGym = makeRule({
      id: 'gym',
      title: 'Gym',
      amountCents: 3500,
      frequency: 'monthly',
      dayOfMonth: 28,
      settledCycles: ['2026-12'],
    });
    const inactiveSub = makeRule({
      id: 'sub',
      title: 'Paused Streaming',
      amountCents: 1199,
      frequency: 'monthly',
      dayOfMonth: 26,
      active: false,
    });

    expect(getCycleKeyForRule(monthlyGym, '2026-12-28')).toBe('2026-12');

    // Default: settled Dec 2026 occurrence is excluded, Jan 2027 is projected
    const projected = expandRecurringRules(
      [monthlyGym, inactiveSub],
      '2026-12-24',
      '2027-01-31',
    );
    expect(projected.map((o) => o.date)).toEqual(['2027-01-28']);

    // With includeSettled: true, UI can inspect settled status
    const withSettled = expandRecurringRules(
      [monthlyGym, inactiveSub],
      '2026-12-24',
      '2027-01-31',
      { includeSettled: true },
    );
    expect(withSettled).toHaveLength(2);
    expect(withSettled[0]).toMatchObject({
      date: '2026-12-28',
      isSettled: true,
    });
    expect(withSettled[1]).toMatchObject({
      date: '2027-01-28',
      isSettled: false,
    });
  });
});
