import { useState, type FormEvent } from 'react';
import { bookEvent } from '../api/bookings';
import type { EventDto } from '../api/types';
import { describeApiError } from '../lib/errors';
import { formatPrice, totalPrice } from '../lib/format';
import { Modal } from './Modal';
import { ApiError } from '../api/client';

interface Props {
  event: EventDto;
  onClose(): void;
  onBooked(tickets: number): void;
  /** The server said the seat count we showed is out of date (422): reload the events. */
  onStale(): void;
}

/** Whole numbers only: "1.5", "1e1" and "" are not tickets. Returns a message, or null when fine. */
function ticketsProblem(text: string, seats: number): string | null {
  if (seats < 1) return 'Sold out';
  if (text !== '' && !/^\d+$/.test(text)) return 'Tickets must be a whole number';
  const n = Number(text);
  if (text === '' || n < 1 || n > seats) return `Tickets must be between 1 and ${seats}`;
  return null;
}

export function BookModal({ event, onClose, onBooked, onStale }: Props) {
  const seats = event.seatsAvailable;
  const [text, setText] = useState('1');
  // The page reloads the event after a refused booking. When fewer seats are left than before,
  // a count above them is pulled down to the seats left (adjusting state while rendering is the
  // documented way to react to a prop change without an effect).
  const [seenSeats, setSeenSeats] = useState(seats);
  if (seats !== seenSeats) {
    setSeenSeats(seats);
    if (/^\d+$/.test(text) && Number(text) > seats) setText(String(Math.max(1, seats)));
  }
  const [serverError, setServerError] = useState<string[] | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const problem = ticketsProblem(text, seats);
  const tickets = problem ? null : Number(text);
  const step = (delta: number) =>
    setText(String(Math.min(seats, Math.max(1, (tickets ?? 1) + delta))));

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (tickets === null) return;
    setSubmitting(true);
    setServerError(null);
    try {
      await bookEvent(event.id, tickets);
      onBooked(tickets);
    } catch (error) {
      setServerError(describeApiError(error as Error));
      if (error instanceof ApiError && error.status === 422) onStale();
      setSubmitting(false);
    }
  }

  return (
    <Modal title={`Book ${event.name}`} onClose={onClose}>
      <form onSubmit={onSubmit} noValidate>
        {serverError && (
          <div
            role="alert"
            className="card mb-4 border-accent bg-accent/10 font-semibold text-accent-dark"
          >
            {serverError.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
        )}
        <label htmlFor="tickets" className="label">
          Tickets
        </label>
        <p className="mb-2 text-sm font-semibold">
          {seats === 1 ? '1 seat left' : `${seats} seats left`}
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            className="btn btn-secondary"
            aria-label="Decrease tickets"
            disabled={tickets === null || tickets <= 1}
            onClick={() => step(-1)}
          >
            −
          </button>
          <input
            id="tickets"
            className="input text-center"
            type="number"
            inputMode="numeric"
            min={1}
            max={seats}
            step={1}
            value={text}
            data-autofocus
            aria-invalid={problem ? true : undefined}
            aria-describedby={problem ? 'tickets-error' : undefined}
            onChange={(e) => setText(e.target.value)}
          />
          <button
            type="button"
            className="btn btn-secondary"
            aria-label="Increase tickets"
            disabled={tickets === null || tickets >= seats}
            onClick={() => step(1)}
          >
            +
          </button>
        </div>
        {problem && (
          <p id="tickets-error" className="field-error">
            {problem}
          </p>
        )}
        <p className="my-4 font-display text-2xl font-black">
          {tickets === null
            ? 'Total: —'
            : `Total: ${formatPrice(totalPrice(event.price, tickets))}`}
        </p>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={tickets === null || submitting}
          >
            {submitting ? 'Booking…' : 'Confirm booking'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
