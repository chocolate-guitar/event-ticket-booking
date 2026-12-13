import { z } from 'zod';
import { InvalidMoneyError, toMinorUnits } from '../shared/money.js';
import { EventNotFoundError } from './errors.js';
import { MAX_SEATS } from './limits.js';

/**
 * Turns the JSON price into minor units. The conversion lives in shared/money.ts; this only adapts
 * its error into a validation issue, so the response names the field ("price: ...").
 */
function priceToMinorUnits(value: unknown, ctx: z.RefinementCtx): number {
  try {
    return toMinorUnits(value);
  } catch (error) {
    if (error instanceof InvalidMoneyError) {
      ctx.addIssue({ code: 'custom', message: error.message });
      return z.NEVER;
    }
    throw error;
  }
}

const priceSchema = z.unknown().transform(priceToMinorUnits);

const MAX_CODE_LENGTH = 50;
const MAX_NAME_LENGTH = 200;
const MAX_VENUE_LENGTH = 200;
const MAX_CATEGORY_LENGTH = 100;

/**
 * Codes are normalised here, once, before any uniqueness check, so " con-001 " and "CON-001"
 * are the same code everywhere (create, update, duplicate detection).
 */
export const eventCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .min(1, 'Event code is required')
  .max(MAX_CODE_LENGTH, `Event code must be at most ${MAX_CODE_LENGTH} characters`);

/** A required text field: surrounding spaces are dropped and what remains must not be empty. */
const requiredText = (label: string, maxLength: number) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .max(maxLength, `${label} must be at most ${maxLength} characters`);

/** The rules for each field an admin can set on an event, shared by create and update. */
const eventDetailFields = {
  code: eventCodeSchema,
  name: requiredText('Name', MAX_NAME_LENGTH),
  venue: requiredText('Venue', MAX_VENUE_LENGTH),
  category: requiredText('Category', MAX_CATEGORY_LENGTH),
  // Requires a timezone (Z or an offset): without one the same text means different instants on
  // different machines. The message shows a valid example so the client can fix it.
  startsAt: z.iso
    .datetime({
      offset: true,
      error:
        'Start time must be an ISO 8601 date and time with a timezone, e.g. 2030-02-01T19:00:00Z',
    })
    .transform((text) => new Date(text)),
  price: priceSchema,
};

export const createEventSchema = z
  .object({
    ...eventDetailFields,
    // Only create sets the initial seats; afterwards they change through bookings (decision 3).
    seatsAvailable: z
      .number()
      .int('Seats must be a whole number')
      .min(0, 'Seats cannot be negative')
      .max(MAX_SEATS, `Seats must be at most ${MAX_SEATS}`),
  })
  // The API says "price"; everything behind it says "priceMinor" so the unit is never in doubt.
  .transform(({ price, ...rest }) => ({ ...rest, priceMinor: price }));

/**
 * A field that must not be present at all. Seats change only through bookings, cancellations and
 * add-seats (decision 3), so PUT refuses them loudly instead of stripping them: silently ignoring
 * the field would hide a client mistake.
 */
const seatsNotEditable = z.undefined({
  error:
    'Seats can only be changed by booking, cancelling a booking, or POST /api/events/:id/add-seats',
});

/**
 * PUT sends only the fields to change. Each one that is present must still pass its full rule, which
 * is why the update schema is built from the same field schemas as create.
 */
export const updateEventSchema = z
  .object({ ...eventDetailFields, seats: seatsNotEditable, seatsAvailable: seatsNotEditable })
  .partial()
  .transform(({ price, seats: _seats, seatsAvailable: _seatsAvailable, ...rest }) => ({
    ...rest,
    ...(price === undefined ? {} : { priceMinor: price }),
  }))
  // An update that names no known field would silently do nothing, which hides a client mistake.
  .refine((changes) => Object.keys(changes).length > 0, {
    message: 'Send at least one field to change',
  });

/** The body of POST /api/events/:id/add-seats. */
export const addSeatsSchema = z.object({
  seats: z
    .number()
    .int('Seats to add must be a whole number')
    .min(1, 'Seats to add must be at least 1')
    // No single add can be valid above the ceiling, whatever the event has now. This also keeps
    // absurd numbers away from the database's 32-bit seat column.
    .max(MAX_SEATS, `Seats to add must be at most ${MAX_SEATS.toLocaleString('en-US')}`),
});

export type UpdateEventInput = z.infer<typeof updateEventSchema>;

export type CreateEventInput = z.infer<typeof createEventSchema>;

/**
 * The `includePast` flag of GET /api/events. Only the exact words true and false count: "1", "yes"
 * or a repeated parameter are a 400, because guessing what an admin meant could show or hide events.
 */
export const includePastSchema = z
  .object({
    includePast: z
      .enum(['true', 'false'], { error: 'includePast must be true or false' })
      .transform((text) => text === 'true')
      .optional(),
  })
  .transform(({ includePast }) => includePast === true);

/**
 * The filters of GET /api/events/search, read from the query string. Page and limit are read
 * separately by parsePagination; any other query parameter is stripped (decision 1a).
 */
/** A date bound: like startsAt (decision 14) it needs a timezone, so it names one instant. */
const searchDate = z.iso
  .datetime({
    offset: true,
    error: 'must be an ISO 8601 date and time with a timezone, e.g. 2030-02-01T19:00:00Z',
  })
  .transform((text) => new Date(text))
  .optional();

/**
 * A price bound, read from query-string text. The regex only keeps JS from reading text it would
 * accept as a number ("0x10", " 5", "1e3"); the money rules (at most 2 decimals, range) are still
 * decided by priceToMinorUnits, so there is one place that converts prices (decision 7).
 */
const searchPrice = z
  .string()
  .regex(/^\d+(\.\d+)?$/, new InvalidMoneyError().message)
  .transform(Number)
  .transform(priceToMinorUnits)
  .optional();

/** Text filters: spaces are dropped, and what is left blank (an empty search box) is no filter. */
const searchText = z
  .string()
  .trim()
  .transform((text) => (text === '' ? undefined : text))
  .optional();

export const searchEventsSchema = z
  .object({
    name: searchText,
    venue: searchText,
    category: searchText,
    dateFrom: searchDate,
    dateTo: searchDate,
    minPrice: searchPrice,
    maxPrice: searchPrice,
  })
  // Compared as instants, so "10:00-05:00" correctly counts as later than "12:00Z". Equal is fine.
  .refine(
    ({ dateFrom, dateTo }) =>
      dateFrom === undefined || dateTo === undefined || dateFrom.getTime() <= dateTo.getTime(),
    { path: ['dateFrom'], message: 'must not be after dateTo' },
  )
  .refine(
    ({ minPrice, maxPrice }) =>
      minPrice === undefined || maxPrice === undefined || minPrice <= maxPrice,
    { path: ['minPrice'], message: 'must not be greater than maxPrice' },
  )
  // Like create, everything behind the API names the unit: "...Minor" is integer cents.
  .transform(({ minPrice, maxPrice, ...rest }) => ({
    ...rest,
    ...(minPrice === undefined ? {} : { minPriceMinor: minPrice }),
    ...(maxPrice === undefined ? {} : { maxPriceMinor: maxPrice }),
  }));

export type SearchEventsInput = z.infer<typeof searchEventsSchema>;

/**
 * Reads the :id path parameter. An id that is not a UUID cannot belong to any event (and would make
 * the database fail with a type error), so it is reported as "not found" like any unknown id.
 */
export function parseEventId(raw: unknown): string {
  const parsed = z.uuid().safeParse(raw);
  if (!parsed.success) {
    throw new EventNotFoundError();
  }
  return parsed.data;
}
