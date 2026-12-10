export type AttendanceStatus = 'present' | 'absent';
export interface AttendanceSummary { total: number; present: number; absent: number; percentage: number; lecturesToTarget: number | null }

/** Derive strictly from attendance records; never infer classes that weren't recorded. */
export function summarizeAttendance(statuses: readonly AttendanceStatus[], targetPercent: number): AttendanceSummary {
  const present = statuses.filter(status => status === 'present').length;
  const total = statuses.length;
  const target = Math.min(100, Math.max(0, targetPercent));
  const exactPercentage = total === 0 ? 0 : (present / total) * 100;
  const percentage = Math.round(exactPercentage * 100) / 100;
  const lecturesToTarget = total === 0 || exactPercentage >= target ? 0 : target >= 100 ? null : Math.max(0, Math.ceil((target * total - 100 * present) / (100 - target)));
  return { total, present, absent: total - present, percentage, lecturesToTarget };
}

export interface MoneyEntry { amount: number; kind: 'income' | 'expense'; date: string; category?: string }
export function summarizeFinance(entries: readonly MoneyEntry[], month: string) {
  const selected = entries.filter(entry => entry.date.slice(0, 7) === month);
  const income = selected.filter(entry => entry.kind === 'income').reduce((sum, entry) => sum + entry.amount, 0);
  const expenses = selected.filter(entry => entry.kind === 'expense').reduce((sum, entry) => sum + entry.amount, 0);
  const byCategory = selected.filter(entry => entry.kind === 'expense').reduce<Record<string, number>>((result, entry) => {
    const key = entry.category?.trim() || 'Other';
    result[key] = (result[key] ?? 0) + entry.amount;
    return result;
  }, {});
  return { income, expenses, balance: income - expenses, count: selected.length, byCategory };
}

export function summarizeBudget(limit: number, entries: readonly MoneyEntry[], month: string, category: string) {
  const spent = entries.filter(entry => entry.kind === 'expense' && entry.date.slice(0, 7) === month && (entry.category?.trim() || 'Other') === category).reduce((sum, entry) => sum + entry.amount, 0);
  return { limit, spent, remaining: limit - spent, percentUsed: limit > 0 ? Math.round((spent / limit) * 10000) / 100 : 0 };
}

/** Logs are ISO calendar dates (YYYY-MM-DD), compared in UTC to avoid local DST drift. */
export function habitStreak(loggedDates: readonly string[], today: string): number {
  const logged = new Set(loggedDates);
  let day = new Date(`${today}T00:00:00.000Z`);
  if (!logged.has(today)) day = new Date(day.getTime() - 86_400_000);
  let streak = 0;
  while (logged.has(day.toISOString().slice(0, 10))) { streak += 1; day = new Date(day.getTime() - 86_400_000); }
  return streak;
}

export type Recurrence = 'none' | 'daily' | 'weekly' | 'monthly';
export interface CalendarEvent { id: string; title: string; startsAt: string; recurrence: Recurrence }
/** Expand a recurring event into [rangeStart, rangeEnd), preserving its UTC time. */
export function expandRecurringEvent(event: CalendarEvent, rangeStart: Date, rangeEnd: Date): Date[] {
  const first = new Date(event.startsAt);
  if (Number.isNaN(first.getTime()) || rangeEnd <= rangeStart) return [];
  const dates: Date[] = [];
  let occurrence = new Date(first);
  while (occurrence < rangeStart) {
    if (event.recurrence === 'none') return [];
    occurrence = nextOccurrence(occurrence, event.recurrence, first.getUTCDate());
  }
  while (occurrence < rangeEnd) {
    dates.push(new Date(occurrence));
    if (event.recurrence === 'none') break;
    occurrence = nextOccurrence(occurrence, event.recurrence, first.getUTCDate());
  }
  return dates;
}
function nextOccurrence(date: Date, recurrence: Recurrence, anchorDay: number): Date {
  const next = new Date(date);
  if (recurrence === 'daily') next.setUTCDate(next.getUTCDate() + 1);
  if (recurrence === 'weekly') next.setUTCDate(next.getUTCDate() + 7);
  if (recurrence === 'monthly') {
    const year = next.getUTCFullYear();
    const month = next.getUTCMonth() + 1;
    const monthEnd = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    next.setUTCDate(1);
    next.setUTCMonth(month);
    next.setUTCDate(Math.min(anchorDay, monthEnd));
  }
  return next;
}
