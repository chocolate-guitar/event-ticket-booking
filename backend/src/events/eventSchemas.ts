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

/**
 * Codes are normalised here, once, before any uniqueness check, so " con-001 " and "CON-001"
 * are the same code everywhere (create, update, duplicate detection).
 */
export const eventCodeSchema = z.string().trim().toUpperCase().min(1, 'Event code is required');

/** A required text field: surrounding spaces are dropped and what remains must not be empty. */
const requiredText = (label: string) => z.string().trim().min(1, `${label} is required`);

export const createEventSchema = z
  .object({
    code: eventCodeSchema,
    name: requiredText('Name'),
    venue: requiredText('Venue'),
    category: requiredText('Category'),
    startsAt: z.coerce.date(),
    price: priceSchema,
    seatsAvailable: z.number().int(),
  })
  // The API says "price"; everything behind it says "priceMinor" so the unit is never in doubt.
  .transform(({ price, ...rest }) => ({ ...rest, priceMinor: price }));

export type CreateEventInput = z.infer<typeof createEventSchema>;
