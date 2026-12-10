import { describe, expect, it } from 'vitest';
import { expandRecurringEvent, habitStreak, summarizeAttendance, summarizeBudget, summarizeFinance } from './domain';

describe('attendance', () => {
  it('returns explicit empty values with no recorded lectures', () => {
    expect(summarizeAttendance([], 85)).toEqual({ total: 0, present: 0, absent: 0, percentage: 0, lecturesToTarget: 0 });
  });
  it('calculates present rate and required future lectures', () => {
    expect(summarizeAttendance(['present', 'present', 'absent'], 75)).toEqual({ total: 3, present: 2, absent: 1, percentage: 66.67, lecturesToTarget: 1 });
    expect(summarizeAttendance(['present', 'present', 'present'], 75).lecturesToTarget).toBe(0);
    expect(summarizeAttendance(['present', 'absent'], 100).lecturesToTarget).toBeNull();
  });
});

describe('finance and budgets', () => {
  const entries = [
    { amount: 1500, kind: 'income' as const, date: '2026-12-01', category: 'Work' },
    { amount: 200, kind: 'expense' as const, date: '2026-12-02', category: 'Food' },
    { amount: 75, kind: 'expense' as const, date: '2026-12-03', category: 'Food' },
    { amount: 99, kind: 'expense' as const, date: '2026-11-30', category: 'Food' },
  ];
  it('filters a monthly report and breaks expense down by category', () => {
    expect(summarizeFinance(entries, '2026-12')).toEqual({ income: 1500, expenses: 275, balance: 1225, count: 3, byCategory: { Food: 275 } });
  });
  it('calculates budget remaining and percentage used', () => {
    expect(summarizeBudget(300, entries, '2026-12', 'Food')).toEqual({ limit: 300, spent: 275, remaining: 25, percentUsed: 91.67 });
  });
});

describe('habit streaks', () => {
  it('counts consecutive dates ending today or yesterday', () => {
    expect(habitStreak(['2026-12-06', '2026-12-07', '2026-12-08'], '2026-12-08')).toBe(3);
    expect(habitStreak(['2026-12-06', '2026-12-07'], '2026-12-08')).toBe(2);
  });
  it('resets after a missed day', () => {
    expect(habitStreak(['2026-12-05', '2026-12-07'], '2026-12-08')).toBe(1);
  });
});

describe('calendar recurrence', () => {
  it('clamps monthly repeats to month-end without drifting the anchor date', () => {
    const dates = expandRecurringEvent({ id: 'monthly', title: 'Rent', startsAt: '2026-01-31T10:00:00Z', recurrence: 'monthly' }, new Date('2026-01-01'), new Date('2026-05-01'));
    expect(dates.map(date => date.toISOString().slice(0, 10))).toEqual(['2026-01-31','2026-02-28','2026-03-31','2026-04-30']);
  });
  it('expands daily and weekly events only inside the requested range', () => {
    const start = new Date('2026-12-01T09:00:00Z');
    const end = new Date('2026-12-15T00:00:00Z');
    const weekly = expandRecurringEvent({ id: 'event', title: 'Review', startsAt: start.toISOString(), recurrence: 'weekly' }, start, end);
    expect(weekly.map(d => d.toISOString())).toEqual(['2026-12-01T09:00:00.000Z', '2026-12-08T09:00:00.000Z']);
  });
});
