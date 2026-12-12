import { z } from 'zod';

/** The body of POST /api/events/:id/book. */
export const bookEventSchema = z.object({ tickets: z.number() });
