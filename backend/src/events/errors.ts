import { AppError } from '../shared/errors.js';

/** 409: another event already uses this code (codes are compared after normalisation). */
export class EventCodeAlreadyExistsError extends AppError {
  constructor(code: string) {
    super(409, 'EVENT_CODE_ALREADY_EXISTS', `An event with the code "${code}" already exists`);
  }
}
