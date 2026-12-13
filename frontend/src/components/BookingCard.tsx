import type { MyBookingDto } from '../api/types';
import { formatDateTime, formatPrice } from '../lib/format';

interface Props {
  booking: MyBookingDto;
  onCancel(booking: MyBookingDto): void;
}

export function BookingCard({ booking, onCancel }: Props) {
  const cancelled = booking.status === 'CANCELLED';
  return (
    <article className="card flex flex-col gap-2">
      <div className="flex items-start justify-between gap-2">
        <h2 className="text-2xl leading-tight">{booking.event.name}</h2>
        <span className={`badge ${cancelled ? 'bg-accent/20' : 'bg-mint/20'}`}>
          {cancelled ? 'Cancelled' : 'Confirmed'}
        </span>
      </div>
      <p className="font-semibold">{booking.event.venue}</p>
      <p className="text-ink-soft">{formatDateTime(booking.event.startsAt)}</p>
      <div className="mt-auto border-t-2 border-dashed border-ink pt-3">
        <p className="font-bold">
          <span>{booking.tickets === 1 ? '1 ticket' : `${booking.tickets} tickets`}</span>
          {' · '}
          <span>{formatPrice(booking.price)} each</span>
        </p>
        <p className="font-display text-2xl font-black">{`Total ${formatPrice(booking.totalPrice)}`}</p>
        <p className="text-sm text-ink-soft">{`Booked ${formatDateTime(booking.bookedAt)}`}</p>
      </div>
      {booking.canCancel && (
        <button
          type="button"
          className="btn btn-secondary"
          aria-label={`Cancel booking for ${booking.event.name}`}
          onClick={() => onCancel(booking)}
        >
          Cancel booking
        </button>
      )}
    </article>
  );
}
