import { useId } from 'react';
import type { EventDto } from '../api/types';
import { formatDateTime, formatPrice, hasStarted } from '../lib/format';

interface Props {
  event: EventDto;
  onBook(event: EventDto): void;
}

/** Why Book is disabled, in words, or null when booking is possible (decision 1c for "started"). */
function bookingBlockedReason(event: EventDto): string | null {
  if (hasStarted(event.startsAt, new Date())) return 'Already started';
  if (event.seatsAvailable === 0) return 'Sold out';
  return null;
}

export function EventCard({ event, onBook }: Props) {
  const reasonId = useId();
  const seats = event.seatsAvailable;
  const reason = bookingBlockedReason(event);
  return (
    <article className="card flex flex-col gap-2">
      <span className="badge self-start bg-sun">{event.category}</span>
      <h2 className="text-2xl leading-tight">{event.name}</h2>
      <p className="font-semibold">{event.venue}</p>
      <p className="text-ink-soft">{formatDateTime(event.startsAt)}</p>
      {/* The dashed rule is the ticket's tear-off line. */}
      <div className="mt-auto flex items-end justify-between border-t-2 border-dashed border-ink pt-3">
        <span className="font-display text-2xl font-black">{formatPrice(event.price)}</span>
        <span className="text-sm font-bold">
          {seats === 1 ? '1 seat left' : `${seats} seats left`}
        </span>
      </div>
      <button
        type="button"
        className="btn btn-primary"
        aria-label={`Book ${event.name}`}
        aria-describedby={reason ? reasonId : undefined}
        disabled={reason !== null}
        onClick={() => onBook(event)}
      >
        Book
      </button>
      {reason && (
        <p id={reasonId} className="text-center text-sm font-bold text-accent-dark">
          {reason}
        </p>
      )}
    </article>
  );
}
