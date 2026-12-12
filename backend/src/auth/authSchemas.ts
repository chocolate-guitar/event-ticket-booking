import { z } from 'zod';

/**
 * Emails are normalised here, once, so registration, login and the uniqueness check
 * all see the same value: "  Asha@Example.COM " and "asha@example.com" are one account.
 */
export const emailSchema = z.string().trim().toLowerCase().pipe(z.email('Invalid email address'));

const MIN_PASSWORD_LENGTH = 8;
/** bcrypt only reads the first 72 bytes, so anything longer would silently be truncated. */
const MAX_PASSWORD_BYTES = 72;

export const registerSchema = z.object({
  name: z.string().trim().min(1, 'Name is required'),
  email: emailSchema,
  password: z
    .string()
    .min(MIN_PASSWORD_LENGTH, `Password must be at least ${MIN_PASSWORD_LENGTH} characters`)
    .refine((value) => Buffer.byteLength(value, 'utf8') <= MAX_PASSWORD_BYTES, {
      message: `Password must be at most ${MAX_PASSWORD_BYTES} bytes`,
    }),
});

export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string(),
});

export type LoginInput = z.infer<typeof loginSchema>;
