import { AppError } from '../shared/errors.js';

export class EmailAlreadyRegisteredError extends AppError {
  constructor() {
    super(409, 'EMAIL_ALREADY_REGISTERED', 'An account with this email already exists');
  }
}
