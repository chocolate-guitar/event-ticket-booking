import { z } from 'zod';
import { InvalidMoneyError, toMinorUnits } from '../shared/money.js';

/**
 * Turns the JSON price into minor units. The conversion lives in shared/money.ts; this only adapts
 * its error into a validation issue, so the response names the field ("price: ...").
 */
const priceSchema = z.unknown().transform((value, ctx) => {
  try {
    return toMinorUnits(value);
  } catch (error) {
    if (error instanceof InvalidMoneyError) {
      ctx.addIssue({ code: 'custom', message: error.message });
      return z.NEVER;
    }
    throw error;
  }
});

export const createEventSchema = z
  .object({
    code: z.string(),
    name: z.string(),
    venue: z.string(),
    category: z.string(),
    startsAt: z.coerce.date(),
    price: priceSchema,
    seatsAvailable: z.number().int(),
  })
  // The API says "price"; everything behind it says "priceMinor" so the unit is never in doubt.
  .transform(({ price, ...rest }) => ({ ...rest, priceMinor: price }));

export type CreateEventInput = z.infer<typeof createEventSchema>;
