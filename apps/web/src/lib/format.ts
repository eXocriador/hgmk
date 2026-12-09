import { units } from '../i18n/uk';

const TZ = 'Europe/Kyiv';

const dateFmt = new Intl.DateTimeFormat('uk-UA', { timeZone: TZ, day: 'numeric', month: 'long' });
const dateYearFmt = new Intl.DateTimeFormat('uk-UA', { timeZone: TZ, day: 'numeric', month: 'long', year: 'numeric' });
const timeFmt = new Intl.DateTimeFormat('uk-UA', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
const weekdayFmt = new Intl.DateTimeFormat('uk-UA', { timeZone: TZ, weekday: 'short' });

export function formatDate(iso: string, withYear = false): string {
  const d = new Date(iso);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return (withYear || !sameYear ? dateYearFmt : dateFmt).format(d);
}

const dayNumFmt = new Intl.DateTimeFormat('uk-UA', { timeZone: TZ, day: 'numeric' });
const monthShortFmt = new Intl.DateTimeFormat('uk-UA', { timeZone: TZ, month: 'short' });
const longDayFmt = new Intl.DateTimeFormat('uk-UA', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' });

export const formatDayNumber = (iso: string) => dayNumFmt.format(new Date(iso));
/** Short month without the trailing dot: redundant in the date block. */
export const formatMonthShort = (iso: string) => monthShortFmt.format(new Date(iso)).replace('.', '');
export const formatLongDay = (d: Date = new Date()) => longDayFmt.format(d);

export const formatTime = (iso: string) => timeFmt.format(new Date(iso));
export const formatWeekday = (iso: string) => weekdayFmt.format(new Date(iso));
export const formatDateTime = (iso: string) => `${formatDate(iso)}, ${formatTime(iso)}`;

export const formatDay = (day: string) => dateFmt.format(new Date(`${day}T12:00:00Z`));

export function formatSize(bytes: number): string {
  if (bytes < 1024) return units.bytes(bytes);
  if (bytes < 1024 * 1024) return units.kb(Math.round(bytes / 1024));
  return units.mb((bytes / 1024 / 1024).toFixed(1));
}

export const formatPoints = (n: number) => n.toLocaleString('uk-UA');

/** Ukrainian plural of "point" (1 / 2-4 / 5+). */
export function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

/** `datetime-local` <-> ISO in Kyiv time (the browser may be in another zone). */
export function toLocalInput(iso: string): string {
  const d = new Date(iso);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`;
}

export function fromLocalInput(value: string): string {
  // Find Kyiv's offset for this date: first pass as UTC, second refines.
  const asUtc = new Date(`${value}:00Z`);
  const offset = (d: Date) => {
    const local = toLocalInput(d.toISOString());
    return new Date(`${local}:00Z`).getTime() - d.getTime();
  };
  const guess = new Date(asUtc.getTime() - offset(asUtc));
  return new Date(asUtc.getTime() - offset(guess)).toISOString();
}
