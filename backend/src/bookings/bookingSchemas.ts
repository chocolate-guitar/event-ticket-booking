import { z } from 'zod';
import { BookingNotFoundError } from './errors.js';

/**
 * The body of POST /api/events/:id/book. Tickets must be a JSON number that is a whole number of at
 * least 1: a numeric string such as "2" is refused rather than converted.
 */
export const bookEventSchema = z.object({
  tickets: z.number().int('Tickets must be a whole number').min(1, 'Tickets must be at least 1'),
});

/**
 * Reads the :id path parameter of a booking. An id that is not a UUID cannot belong to any booking
 * (and would make the database fail with a type error), so it is reported as "not found" like any
 * unknown id, the same rule events follow (decision 15).
 */
export function parseBookingId(raw: unknown): string {
  const parsed = z.uuid().safeParse(raw);
  if (!parsed.success) {
    throw new BookingNotFoundError();
  }
  return parsed.data;
}
