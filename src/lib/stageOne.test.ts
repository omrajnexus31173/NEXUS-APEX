import { describe, expect, it } from 'vitest';
import { summarizeChallenge, totalFocusMinutes } from './stageOne';

describe('Stage 1 calculations use recorded values', () => {
  it('totals only recorded focus seconds and clamps negative values', () => {
    expect(totalFocusMinutes([{ completed_seconds: 1500 }, { completed_seconds: 300 }, { completed_seconds: -10 }])).toBe(30);
    expect(totalFocusMinutes([])).toBe(0);
  });

  it('reports actual challenge completion, daily progress and streak', () => {
    const today = new Date(2026, 11, 8, 12);
    const result = summarizeChallenge('2026-12-06', 7, 2, [
      { checked_on: '2026-12-08', progress: 2 },
      { checked_on: '2026-12-07', progress: 2 },
      { checked_on: '2026-12-06', progress: 1 },
    ], today);
    expect(result).toMatchObject({ elapsed: 3, doneDays: 2, progress: 36, streak: 2, checked: true, todayProgress: 2, complete: false });
  });

  it('does not mark partial check-ins complete or count future days', () => {
    const result = summarizeChallenge('2026-12-10', 7, 1, [{ checked_on: '2026-12-11', progress: 1 }], new Date(2026, 11, 8, 12));
    expect(result).toMatchObject({ elapsed: 0, doneDays: 0, streak: 0, checked: false, complete: false });
  });
});
