import { z } from 'zod';

/**
 * The body of POST /api/events/:id/book. Tickets must be a JSON number that is a whole number of at
 * least 1: a numeric string such as "2" is refused rather than converted.
 */
export const bookEventSchema = z.object({
  tickets: z.number().int('Tickets must be a whole number').min(1, 'Tickets must be at least 1'),
});
