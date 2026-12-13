import { useState } from 'react';
import { deleteEvent } from '../api/events';
import type { EventDto } from '../api/types';
import { describeApiError } from '../lib/errors';
import { Modal } from './Modal';
import { ServerErrors } from './ServerErrors';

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
      // 409: the event has bookings and cannot be deleted. The server's words say so.
      setErrors(describeApiError(error as Error));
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
