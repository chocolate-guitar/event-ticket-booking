import { AppError } from '../shared/errors.js';

/** 422: an event that has begun (startsAt <= now, decision 1c) can no longer be booked. */
export class EventStartedError extends AppError {
  constructor() {
    super(422, 'EVENT_STARTED', 'This event has already started and can no longer be booked');
  }
}
