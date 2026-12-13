import { AppError } from '../shared/errors.js';
import { MAX_LEAD_TIME_DAYS } from './limits.js';

/** 409: another event already uses this code (codes are compared after normalisation). */
export class EventCodeAlreadyExistsError extends AppError {
  constructor(code: string) {
    super(409, 'EVENT_CODE_ALREADY_EXISTS', `An event with the code "${code}" already exists`);
  }
}

/** 400: an event cannot be created, or moved, to a start time that has already begun. */
export class EventInThePastError extends AppError {
  constructor() {
    super(400, 'EVENT_IN_THE_PAST', 'An event must start in the future');
  }
}

/** 400: an event cannot start further ahead than the maximum lead time (decision 29). */
export class EventTooFarAheadError extends AppError {
  constructor() {
    super(
      400,
      'EVENT_TOO_FAR_AHEAD',
      `An event can start at most ${MAX_LEAD_TIME_DAYS} days from now`,
    );
  }
}

/** 404: there is no event with this id. */
export class EventNotFoundError extends AppError {
  constructor() {
    super(404, 'EVENT_NOT_FOUND', 'Event not found');
  }
}

/** 409: confirmed or cancelled, a booking keeps its event; deleting it would erase booking history. */
export class EventHasBookingsError extends AppError {
  constructor() {
    super(409, 'EVENT_HAS_BOOKINGS', 'This event has bookings and cannot be deleted');
  }
}

/** 400: an add that would take an event above the most seats it may have (decision 20). */
export class SeatsLimitExceededError extends AppError {
  constructor(limit: number) {
    super(
      400,
      'SEATS_LIMIT_EXCEEDED',
      `An event can have at most ${limit.toLocaleString('en-US')} seats, so that many cannot be added`,
    );
  }
}
