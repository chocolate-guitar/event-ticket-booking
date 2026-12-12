/** The event start used by most tests: one month after the FakeClock's usual "now" (2030-01-01T10:00Z). */
export const FUTURE_START = '2030-02-01T19:00:00.000Z';

/** A valid POST /api/events body. Override any field to make one invalid. */
export function validEventBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    code: 'CON-001',
    name: 'Summer Concert',
    venue: 'City Hall',
    category: 'concert',
    startsAt: FUTURE_START,
    price: 19.99,
    seatsAvailable: 100,
    ...overrides,
  };
}
