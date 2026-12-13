import {
  endOfLocalDayIso,
  formatDateTime,
  currencySymbol,
  formatPrice,
  hasStarted,
  isoToLocalInput,
  localInputToIso,
  startOfLocalDayIso,
  totalPrice,
} from './format';

// vite.config.ts pins TZ to Asia/Kolkata (UTC+05:30, no daylight saving), so the expected
// instants below are exact and the same on every machine.
describe('local day bounds', () => {
  it('starts the day at local midnight, as a UTC ISO string', () => {
    expect(startOfLocalDayIso('2030-03-10')).toBe('2030-03-09T18:30:00.000Z');
  });

  it('ends the day at the last millisecond of the local day', () => {
    expect(endOfLocalDayIso('2030-03-10')).toBe('2030-03-10T18:29:59.999Z');
  });
});

describe('datetime-local conversion', () => {
  it('converts a typed local time to a full ISO string with a timezone', () => {
    expect(localInputToIso('2030-03-10T19:00')).toBe('2030-03-10T13:30:00.000Z');
  });

  it('converts an ISO instant back to the value a datetime-local input shows', () => {
    expect(isoToLocalInput('2030-03-10T13:30:00.000Z')).toBe('2030-03-10T19:00');
  });
});

describe('formatPrice', () => {
  it('formats with two decimals and a currency symbol', () => {
    expect(formatPrice(19.99)).toBe('₹19.99');
  });

  it('shows a free event as ₹0.00', () => {
    expect(formatPrice(0)).toBe('₹0.00');
  });

  it('shows rupees the Indian way by default: ₹499.00 and lakh grouping', () => {
    expect(formatPrice(499)).toBe('₹499.00');
    expect(formatPrice(100000)).toBe('₹1,00,000.00');
  });
});

describe('currencySymbol', () => {
  it('is the symbol of the configured currency, for the input labels', () => {
    expect(currencySymbol()).toBe('₹');
  });
});

describe('formatDateTime', () => {
  it('shows the date and time in the local timezone', () => {
    const text = formatDateTime('2030-03-10T13:30:00.000Z');
    expect(text).toContain('2030');
    expect(text).toMatch(/7:00/);
  });
});

describe('hasStarted (decision 1c: startsAt <= now counts as started)', () => {
  const startsAt = '2030-03-10T13:30:00.000Z';
  const at = new Date(startsAt).getTime();

  it('is false one millisecond before the start', () => {
    expect(hasStarted(startsAt, new Date(at - 1))).toBe(false);
  });

  it('is true exactly at the start', () => {
    expect(hasStarted(startsAt, new Date(at))).toBe(true);
  });

  it('is true after the start', () => {
    expect(hasStarted(startsAt, new Date(at + 1))).toBe(true);
  });
});

describe('totalPrice', () => {
  it('multiplies in whole cents, so floating point cannot leak into the total', () => {
    expect(totalPrice(19.99, 3)).toBe(59.97);
    // 0.29 * 3 is 0.8699999999999999 in plain floating point.
    expect(totalPrice(0.29, 3)).toBe(0.87);
  });

  it('is 0 for a free event', () => {
    expect(totalPrice(0, 5)).toBe(0);
  });
});
