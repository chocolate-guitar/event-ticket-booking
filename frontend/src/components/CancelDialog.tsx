import { useState } from 'react';
import { cancelBooking } from '../api/bookings';
import type { MyBookingDto } from '../api/types';
import { describeApiError } from '../lib/errors';
import { Modal } from './Modal';

interface Props {
  booking: MyBookingDto;
  onClose(): void;
  onCancelled(): void;
}

export function CancelDialog({ booking, onClose, onCancelled }: Props) {
  const [errors, setErrors] = useState<string[] | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function confirm() {
    setSubmitting(true);
    setErrors(null);
    try {
      await cancelBooking(booking.id);
      onCancelled();
    } catch (error) {
      setErrors(describeApiError(error as Error));
      setSubmitting(false);
    }
  }

  return (
    <Modal title="Cancel this booking?" onClose={onClose}>
      {errors && (
        <div
          role="alert"
          className="card mb-4 border-accent bg-accent/10 font-semibold text-accent-dark"
        >
          {errors.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      )}
      <p className="mb-4">
        {booking.tickets === 1 ? '1 ticket' : `${booking.tickets} tickets`} for{' '}
        <strong>{booking.event.name}</strong> will go back on sale.
      </p>
      <div className="flex justify-end gap-2">
        <button type="button" className="btn btn-secondary" data-autofocus onClick={onClose}>
          Keep booking
        </button>
        <button type="button" className="btn btn-danger" disabled={submitting} onClick={confirm}>
          {submitting ? 'Cancelling…' : 'Yes, cancel booking'}
        </button>
      </div>
    </Modal>
  );
}
