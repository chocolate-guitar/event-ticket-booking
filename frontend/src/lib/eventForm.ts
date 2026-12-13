import type { CreateEventPayload, UpdateEventPayload } from '../api/events';
import type { EventDto } from '../api/types';
import { isoToLocalInput, localInputToIso } from './format';
import type { FieldErrors } from './validation';

/** Everything in the form is text until it is checked, so typing never fights a number input. */
export interface EventFormValues {
  code: string;
  name: string;
  venue: string;
  category: string;
  startsAt: string;
  price: string;
  seats: string;
}

export type EventFormErrors = FieldErrors<keyof EventFormValues>;

/** How far ahead an event may start, in days. The server enforces it (decision 29); this mirrors it for the picker. */
export const MAX_LEAD_TIME_DAYS = 730;

/**
 * The earliest and latest start the picker should offer: now, and now plus the lead time limit, in
 * local time. Hints only: the server decides (decisions 5 and 29).
 */
export function startTimeBounds(): { min: string; max: string } {
  const now = Date.now();
  return {
    min: isoToLocalInput(new Date(now).toISOString()),
    max: isoToLocalInput(new Date(now + MAX_LEAD_TIME_DAYS * 24 * 60 * 60 * 1000).toISOString()),
  };
}

export const MAX_SEATS = 1_000_000;
const MAX_PRICE = 1_000_000;

export const EMPTY_EVENT_FORM: EventFormValues = {
  code: '',
  name: '',
  venue: '',
  category: '',
  startsAt: '',
  price: '',
  seats: '',
};

export function valuesFromEvent(event: EventDto): EventFormValues {
  return {
    code: event.code,
    name: event.name,
    venue: event.venue,
    category: event.category,
    startsAt: isoToLocalInput(event.startsAt),
    price: String(event.price),
    seats: '',
  };
}

function priceError(text: string): string | undefined {
  const price = text.trim();
  if (!price) return 'Price is required';
  if (!/^\d+(\.\d+)?$/.test(price)) return 'Price must be a number like 19.99';
  if (/\.\d{3,}/.test(price)) return 'Price must have at most 2 decimal places';
  if (Number(price) > MAX_PRICE) return 'Price must be at most 1,000,000.00';
  return undefined;
}

/** Whole number in [min, MAX_SEATS], or false. */
export function isSeatCount(text: string, min: number): boolean {
  return /^\d+$/.test(text.trim()) && Number(text) >= min && Number(text) <= MAX_SEATS;
}

/** The same rules the server applies, to save a round trip. The server still has the last word. */
export function validateEventForm(values: EventFormValues, { withSeats }: { withSeats: boolean }) {
  const errors: EventFormErrors = {};
  if (!values.code.trim()) errors.code = 'Code is required';
  if (!values.name.trim()) errors.name = 'Name is required';
  if (!values.venue.trim()) errors.venue = 'Venue is required';
  if (!values.category.trim()) errors.category = 'Category is required';
  if (!values.startsAt) errors.startsAt = 'Start time is required';
  const price = priceError(values.price);
  if (price) errors.price = price;
  if (withSeats) {
    if (!values.seats.trim()) errors.seats = 'Seats is required';
    else if (!isSeatCount(values.seats, 0)) {
      errors.seats = 'Seats must be a whole number from 0 to 1,000,000';
    }
  }
  return errors;
}

export function toCreatePayload(values: EventFormValues): CreateEventPayload {
  return {
    code: values.code.trim(),
    name: values.name.trim(),
    venue: values.venue.trim(),
    category: values.category.trim(),
    // A datetime-local value has no timezone: send a full instant (decision 21).
    startsAt: localInputToIso(values.startsAt),
    price: Number(values.price.trim()),
    seatsAvailable: Number(values.seats),
  };
}

/** Only what differs from the event, so the server's "date must be future" check sees only real changes. */
export function toUpdatePayload(values: EventFormValues, event: EventDto): UpdateEventPayload {
  const payload: UpdateEventPayload = {};
  if (values.code.trim() !== event.code) payload.code = values.code.trim();
  if (values.name.trim() !== event.name) payload.name = values.name.trim();
  if (values.venue.trim() !== event.venue) payload.venue = values.venue.trim();
  if (values.category.trim() !== event.category) payload.category = values.category.trim();
  if (values.startsAt !== isoToLocalInput(event.startsAt)) {
    payload.startsAt = localInputToIso(values.startsAt);
  }
  if (Number(values.price.trim()) !== event.price) payload.price = Number(values.price.trim());
  return payload;
}
