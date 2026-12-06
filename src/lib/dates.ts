const DAY_NAMES = ['Mandag', 'Tirsdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lørdag', 'Søndag'];
const MONTH_SHORT = ['jan', 'feb', 'mar', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'des'];

export interface WeekDayInfo {
  dateKey: string; // YYYY-MM-DD
  dayName: string;
  dayNumber: number;
  monthLabel: string;
  isToday: boolean;
}

export function formatDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getMondayOfWeek(weekOffset = 0, reference = new Date()): Date {
  const d = new Date(reference.getFullYear(), reference.getMonth(), reference.getDate());
  const day = d.getDay(); // 0=Sun, 1=Mon
  const diffToMonday = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diffToMonday + weekOffset * 7);
  return d;
}

export function getIsoWeekNumber(date: Date): number {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
}

export function getWeekDays(weekOffset = 0, reference = new Date()): {
  weekNumber: number;
  year: number;
  days: WeekDayInfo[];
} {
  const monday = getMondayOfWeek(weekOffset, reference);
  const todayKey = formatDateKey(reference);
  const days: WeekDayInfo[] = [];

  for (let i = 0; i < 7; i++) {
    const current = new Date(monday);
    current.setDate(monday.getDate() + i);
    const dateKey = formatDateKey(current);
    days.push({
      dateKey,
      dayName: DAY_NAMES[i],
      dayNumber: current.getDate(),
      monthLabel: MONTH_SHORT[current.getMonth()],
      isToday: dateKey === todayKey,
    });
  }

  return {
    weekNumber: getIsoWeekNumber(monday),
    year: monday.getFullYear(),
    days,
  };
}

export type ExpiryStatus = 'expired' | 'soon' | 'ok' | 'none';

export function getExpiryStatus(expiryDate?: string, reference = new Date()): {
  status: ExpiryStatus;
  daysLeft: number | null;
  label: string;
} {
  if (!expiryDate) return { status: 'none', daysLeft: null, label: '' };

  const match = expiryDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return { status: 'none', daysLeft: null, label: expiryDate };

  const target = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const today = new Date(reference.getFullYear(), reference.getMonth(), reference.getDate());
  const daysLeft = Math.round((target.getTime() - today.getTime()) / 86400000);

  if (daysLeft < 0) {
    return { status: 'expired', daysLeft, label: `Utløpt (${Math.abs(daysLeft)} d siden)` };
  }
  if (daysLeft === 0) {
    return { status: 'soon', daysLeft: 0, label: 'Utløper i dag' };
  }
  if (daysLeft <= 4) {
    return { status: 'soon', daysLeft, label: `Utløper om ${daysLeft} d` };
  }
  return { status: 'ok', daysLeft, label: `${target.getDate()}. ${MONTH_SHORT[target.getMonth()]}` };
}

export function timestampToMs(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'number') return ts;
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (typeof ts === 'object') {
    const obj = ts as { toMillis?: () => number; toDate?: () => Date; seconds?: number };
    if (typeof obj.toMillis === 'function') return obj.toMillis();
    if (typeof obj.toDate === 'function') return obj.toDate().getTime();
    if (typeof obj.seconds === 'number') return obj.seconds * 1000;
  }
  return 0;
}
