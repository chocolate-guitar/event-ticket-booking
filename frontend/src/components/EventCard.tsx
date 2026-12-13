import type { EventDto } from '../api/types';
import { formatDateTime, formatPrice } from '../lib/format';

export function EventCard({ event }: { event: EventDto }) {
  const seats = event.seatsAvailable;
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
    </article>
  );
}
