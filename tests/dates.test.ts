import { describe, expect, it } from 'vitest';
import { getExpiryStatus, getWeekDays } from '../src/lib/dates';

describe('dates helpers', () => {
  it('returns 7 days starting on Monday for any day of the week', () => {
    // 2026-12-06 is a Sunday
    const ref = new Date(2026, 11, 6);
    const week = getWeekDays(0, ref);
    expect(week.days).toHaveLength(7);
    expect(week.days[0].dayName).toBe('Mandag');
    expect(week.days[0].dateKey).toBe('2026-11-30');
    expect(week.days[6].dayName).toBe('Søndag');
    expect(week.days[6].dateKey).toBe('2026-12-06');
    expect(week.days[6].isToday).toBe(true);
  });

  it('classifies expiry dates into expired, soon, and ok', () => {
    const today = new Date(2026, 11, 6);
    expect(getExpiryStatus('2026-12-04', today).status).toBe('expired');
    expect(getExpiryStatus('2026-12-06', today).status).toBe('soon');
    expect(getExpiryStatus('2026-12-09', today).status).toBe('soon');
    expect(getExpiryStatus('2026-12-20', today).status).toBe('ok');
    expect(getExpiryStatus(undefined, today).status).toBe('none');
  });
});
