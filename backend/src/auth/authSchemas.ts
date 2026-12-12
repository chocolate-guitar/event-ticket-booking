import { z } from 'zod';

/**
 * Emails are normalised here, once, so registration, login and the uniqueness check
 * all see the same value: "  Asha@Example.COM " and "asha@example.com" are one account.
 */
export const emailSchema = z.string().trim().toLowerCase().pipe(z.email('Invalid email address'));

const MIN_PASSWORD_LENGTH = 8;

export const registerSchema = z.object({
  name: z.string(),
  email: emailSchema,
  password: z
    .string()
    .min(MIN_PASSWORD_LENGTH, `Password must be at least ${MIN_PASSWORD_LENGTH} characters`),
});

export type RegisterInput = z.infer<typeof registerSchema>;
