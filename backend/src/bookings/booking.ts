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
