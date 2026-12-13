import { useState } from 'react';
import { ApiError } from '../api/client';
import { deleteEvent } from '../api/events';
import type { EventDto } from '../api/types';
import { describeApiError } from '../lib/errors';
import { Modal } from './Modal';
import { ServerErrors } from './ServerErrors';

const HAS_BOOKINGS_MESSAGE =
  "This event has bookings, including cancelled ones, so it can't be deleted. Its history is kept.";

interface Props {
  event: EventDto;
  onClose(): void;
  onDeleted(): void;
}

export function DeleteEventDialog({ event, onClose, onDeleted }: Props) {
  const [errors, setErrors] = useState<string[] | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function confirm() {
    setSubmitting(true);
    setErrors(null);
    try {
      await deleteEvent(event.id);
      onDeleted();
    } catch (error) {
      // 409 means the event has bookings, confirmed or cancelled (decision 11). Say why a
      // cancelled booking still blocks the delete; any other failure shows the server's words.
      setErrors(
        error instanceof ApiError && error.status === 409
          ? [HAS_BOOKINGS_MESSAGE]
          : describeApiError(error as Error),
      );
      setSubmitting(false);
    }
  }

  return (
    <Modal title={`Delete ${event.name}?`} onClose={onClose}>
      <ServerErrors lines={errors} />
      <p className="mb-4">
        This removes the event for good. Events with bookings cannot be deleted.
      </p>
      <div className="flex justify-end gap-2">
        <button type="button" className="btn btn-secondary" data-autofocus onClick={onClose}>
          Keep event
        </button>
        <button type="button" className="btn btn-danger" disabled={submitting} onClick={confirm}>
          {submitting ? 'Deleting…' : 'Yes, delete event'}
        </button>
      </div>
    </Modal>
  );
}
