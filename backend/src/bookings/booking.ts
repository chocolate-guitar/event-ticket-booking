import type { Event } from '../events/event.js';
import { fromMinorUnits } from '../shared/money.js';

export type BookingStatus = 'CONFIRMED' | 'CANCELLED';

/** A booking as the rest of the app sees it, independent of the database library. */
export interface Booking {
  id: string;
  userId: string;
  eventId: string;
  tickets: number;
  /** The price of one ticket when the booking was made (decision 10). Integer minor units. */
  priceMinor: number;
  /** priceMinor * tickets. A bigint because it can exceed 32 bits (decision 18). */
  totalPriceMinor: bigint;
  status: BookingStatus;
  bookedAt: Date;
}

/** What the API sends to clients: decimal prices and an ISO date, never minor units. */
export interface PublicBooking {
  id: string;
  userId: string;
  eventId: string;
  tickets: number;
  price: number;
  totalPrice: number;
  status: BookingStatus;
  bookedAt: string;
}

export function toPublicBooking(booking: Booking): PublicBooking {
  return {
    id: booking.id,
    userId: booking.userId,
    eventId: booking.eventId,
    tickets: booking.tickets,
    price: fromMinorUnits(booking.priceMinor),
    // JSON cannot carry a bigint. The largest possible total (1,000,000.00 x 1,000,000 tickets) is
    // 10^14 cents, far below 2^53, so the conversion to a number is exact.
    totalPrice: fromMinorUnits(Number(booking.totalPriceMinor)),
    status: booking.status,
    bookedAt: booking.bookedAt.toISOString(),
  };
}

/** A booking together with the event it is for, as the repository reads them in one go. */
export interface BookingWithEvent {
  booking: Booking;
  event: Event;
}

/** One entry of "my bookings": the booking's own fields plus the details of its event. */
export interface MyBooking {
  id: string;
  tickets: number;
  price: number;
  totalPrice: number;
  status: BookingStatus;
  bookedAt: string;
  event: {
    id: string;
    code: string;
    name: string;
    venue: string;
    startsAt: string;
  };
  /** True when the booking is CONFIRMED and its event has not started, so a cancel would work. */
  canCancel: boolean;
}

/** @param now the Clock reading that decides whether the event has started (decision 1c) */
export function toMyBooking({ booking, event }: BookingWithEvent, now: Date): MyBooking {
  // The booking's money fields are converted by toPublicBooking, the one place that does it.
  const { id, tickets, price, totalPrice, status, bookedAt } = toPublicBooking(booking);
  return {
    id,
    tickets,
    price,
    totalPrice,
    status,
    bookedAt,
    event: {
      id: event.id,
      code: event.code,
      name: event.name,
      venue: event.venue,
      startsAt: event.startsAt.toISOString(),
    },
    canCancel: booking.status === 'CONFIRMED' && event.startsAt.getTime() > now.getTime(),
  };
}
