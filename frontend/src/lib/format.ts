import { CURRENCY, LOCALE } from '../config';

const pad = (n: number, width = 2) => String(n).padStart(width, '0');

/** The one price formatter: the API sends decimals, the screen shows currency. */
export function formatPrice(amount: number): string {
  return new Intl.NumberFormat(LOCALE, { style: 'currency', currency: CURRENCY }).format(amount);
}

/** Date and time in the user's own locale and timezone. */
export function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(iso),
  );
}

/** Reads "YYYY-MM-DD" as a day in the user's timezone: the API needs a full instant, not a bare date. */
function parseDay(day: string): [number, number, number] {
  const [y, m, d] = day.split('-').map(Number);
  return [y ?? 0, (m ?? 1) - 1, d ?? 1];
}

export function startOfLocalDayIso(day: string): string {
  const [y, m, d] = parseDay(day);
  return new Date(y, m, d, 0, 0, 0, 0).toISOString();
}

/** dateTo covers the whole chosen day, so it is the last millisecond of that local day. */
export function endOfLocalDayIso(day: string): string {
  const [y, m, d] = parseDay(day);
  return new Date(y, m, d, 23, 59, 59, 999).toISOString();
}

/** A datetime-local value ("2030-03-10T19:00") is local time with no zone: add the zone (decision 21). */
export function localInputToIso(value: string): string {
  return new Date(value).toISOString();
}

/** The reverse, to fill a datetime-local input from an event's startsAt. */
export function isoToLocalInput(iso: string): string {
  const d = new Date(iso);
  return `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Decision 1c: the instant an event begins counts as started. */
export function hasStarted(startsAt: string, now: Date): boolean {
  return new Date(startsAt).getTime() <= now.getTime();
}

/**
 * Price times tickets, worked out in whole cents like the server does (decision 7), so floating point
 * never shows up in the total. The API price has at most two decimals, so rounding to cents is exact.
 */
export function totalPrice(price: number, tickets: number): number {
  return (Math.round(price * 100) * tickets) / 100;
}

/** The symbol of the configured currency. */
export function currencySymbol(): string {
  const parts = new Intl.NumberFormat(LOCALE, {
    style: 'currency',
    currency: CURRENCY,
  }).formatToParts(0);
  return parts.find((part) => part.type === 'currency')?.value ?? CURRENCY;
}
