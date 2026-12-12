import { AppError } from '../shared/errors.js';

/** 422: an event that has begun (startsAt <= now, decision 1c) can no longer be booked. */
export class EventStartedError extends AppError {
  constructor() {
    super(422, 'EVENT_STARTED', 'This event has already started and can no longer be booked');
  }
}

/** 422: fewer seats are left than the tickets asked for (a sold-out event has none left). */
export class NotEnoughSeatsError extends AppError {
  constructor() {
    super(422, 'NOT_ENOUGH_SEATS', 'There are not enough seats left for that many tickets');
  }
}

/** 404: there is no booking with this id. */
export class BookingNotFoundError extends AppError {
  constructor() {
    super(404, 'BOOKING_NOT_FOUND', 'Booking not found');
  }
}

/** 409: a booking can be cancelled only once. */
export class BookingAlreadyCancelledError extends AppError {
  constructor() {
    super(409, 'BOOKING_ALREADY_CANCELLED', 'This booking has already been cancelled');
  }
}

/** 422: once an event has started (startsAt <= now, decision 1c) its bookings can no longer be cancelled. */
export class CancellationClosedError extends AppError {
  constructor() {
    super(
      422,
      'CANCELLATION_CLOSED',
      'This event has already started, so the booking can no longer be cancelled',
    );
  }
}
