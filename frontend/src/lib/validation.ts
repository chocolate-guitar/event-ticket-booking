export type FieldErrors<K extends string> = Partial<Record<K, string>>;

const MIN_PASSWORD_LENGTH = 8;
// Deliberately loose: the server has the final say, this only catches obvious typos.
const EMAIL_PATTERN = /^\S+@\S+\.\S+$/;

function emailError(email: string): string | undefined {
  if (!email.trim()) return 'Email is required';
  return EMAIL_PATTERN.test(email.trim()) ? undefined : 'Enter a valid email address';
}

export function validateLogin(values: { email: string; password: string }) {
  const errors: FieldErrors<'email' | 'password'> = {};
  const email = emailError(values.email);
  if (email) errors.email = email;
  if (!values.password) errors.password = 'Password is required';
  return errors;
}

export function validateRegister(values: { name: string; email: string; password: string }) {
  const errors: FieldErrors<'name' | 'email' | 'password'> = {};
  if (!values.name.trim()) errors.name = 'Name is required';
  const email = emailError(values.email);
  if (email) errors.email = email;
  if (!values.password) errors.password = 'Password is required';
  else if (values.password.length < MIN_PASSWORD_LENGTH) {
    errors.password = `Password must be at least ${MIN_PASSWORD_LENGTH} characters`;
  }
  return errors;
}
