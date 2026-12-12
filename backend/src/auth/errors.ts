import { AppError } from '../shared/errors.js';

export class EmailAlreadyRegisteredError extends AppError {
  constructor() {
    super(409, 'EMAIL_ALREADY_REGISTERED', 'An account with this email already exists');
  }
}

/** Deliberately vague: it must not reveal whether the email or the password was wrong. */
export class InvalidCredentialsError extends AppError {
  constructor() {
    super(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  }
}
