import type { PrismaClient } from '../../src/generated/prisma/client.js';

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

export interface EventRowOverrides {
  code?: string;
  name?: string;
  venue?: string;
  category?: string;
  startsAt?: Date;
  priceMinor?: number;
  seatsAvailable?: number;
}

let nextCode = 1;

/**
 * Inserts an event straight into the database, skipping the API, so a test can create states the
 * API refuses (an event that already started) or set exact start times for boundary checks.
 */
export function createEventRow(prisma: PrismaClient, overrides: EventRowOverrides = {}) {
  return prisma.event.create({
    data: {
      code: `ROW-${nextCode++}`,
      name: 'Row event',
      venue: 'Row hall',
      category: 'concert',
      startsAt: new Date(FUTURE_START),
      priceMinor: 1000,
      seatsAvailable: 10,
      ...overrides,
    },
  });
}
