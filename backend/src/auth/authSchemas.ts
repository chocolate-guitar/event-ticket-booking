import { z } from 'zod';

/**
 * Emails are normalised here, once, so registration, login and the uniqueness check
 * all see the same value: "  Asha@Example.COM " and "asha@example.com" are one account.
 */
export const emailSchema = z.string().trim().toLowerCase().pipe(z.email('Invalid email address'));

export const registerSchema = z.object({
  name: z.string(),
  email: emailSchema,
  password: z.string(),
});

export type RegisterInput = z.infer<typeof registerSchema>;
