import { useState, type FormEvent } from 'react';
import { addSeats } from '../api/events';
import type { EventDto } from '../api/types';
import { describeApiError } from '../lib/errors';
import { isSeatCount } from '../lib/eventForm';
import { FormField } from './FormField';
import { Modal } from './Modal';
import { ServerErrors } from './ServerErrors';

interface Props {
  event: EventDto;
  onClose(): void;
  onAdded(seats: number): void;
}

export function AddSeatsModal({ event, onClose, onAdded }: Props) {
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<string | undefined>();
  const [serverErrors, setServerErrors] = useState<string[] | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setServerErrors(null);
    if (!isSeatCount(text, 1)) {
      setProblem('Seats to add must be a whole number from 1 to 1,000,000');
      return;
    }
    setProblem(undefined);
    setSubmitting(true);
    try {
      await addSeats(event.id, Number(text));
      onAdded(Number(text));
    } catch (error) {
      setServerErrors(describeApiError(error as Error));
      setSubmitting(false);
    }
  }

  return (
    <Modal title={`Add seats to ${event.name}`} onClose={onClose}>
      <form onSubmit={onSubmit} noValidate>
        <ServerErrors lines={serverErrors} />
        <p className="mb-3">Now {event.seatsAvailable} seats left.</p>
        <FormField
          label="Seats to add"
          inputMode="numeric"
          data-autofocus
          value={text}
          error={problem}
          onChange={(e) => setText(e.target.value)}
        />
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Adding…' : 'Add seats'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
