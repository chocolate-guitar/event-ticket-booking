import { useState, type FormEvent } from 'react';
import { createEvent, updateEvent } from '../api/events';
import type { EventDto } from '../api/types';
import { describeApiError } from '../lib/errors';
import { currencySymbol, isoToLocalInput } from '../lib/format';
import {
  EMPTY_EVENT_FORM,
  toCreatePayload,
  toUpdatePayload,
  validateEventForm,
  valuesFromEvent,
  type EventFormErrors,
  type EventFormValues,
} from '../lib/eventForm';
import { FormField } from './FormField';
import { Modal } from './Modal';
import { ServerErrors } from './ServerErrors';

interface Props {
  /** Present when editing; absent when creating. */
  event?: EventDto;
  onClose(): void;
  onSaved(message: string): void;
}

export function EventFormModal({ event, onClose, onSaved }: Props) {
  const [values, setValues] = useState<EventFormValues>(
    event ? valuesFromEvent(event) : EMPTY_EVENT_FORM,
  );
  const [errors, setErrors] = useState<EventFormErrors>({});
  const [serverErrors, setServerErrors] = useState<string[] | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const field = (key: keyof EventFormValues) => ({
    value: values[key],
    error: errors[key],
    onChange: (e: { target: { value: string } }) => setValues({ ...values, [key]: e.target.value }),
  });

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setServerErrors(null);
    const found = validateEventForm(values, { withSeats: !event });
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setSubmitting(true);
    try {
      if (event) {
        const changes = toUpdatePayload(values, event);
        if (Object.keys(changes).length === 0) {
          setServerErrors(['Change at least one field before saving']);
          setSubmitting(false);
          return;
        }
        await updateEvent(event.id, changes);
        onSaved('Event updated');
      } else {
        await createEvent(toCreatePayload(values));
        onSaved('Event created');
      }
    } catch (error) {
      setServerErrors(describeApiError(error as Error));
      setSubmitting(false);
    }
  }

  return (
    <Modal title={event ? `Edit ${event.name}` : 'Create event'} onClose={onClose}>
      <form onSubmit={onSubmit} noValidate>
        <ServerErrors lines={serverErrors} />
        <FormField label="Code" data-autofocus {...field('code')} />
        <FormField label="Name" {...field('name')} />
        <FormField label="Venue" {...field('venue')} />
        <FormField label="Category" {...field('category')} />
        <FormField
          label="Starts at"
          type="datetime-local"
          // Greys out the past in the picker. Only a hint: the server still checks (decision 5).
          min={isoToLocalInput(new Date().toISOString())}
          {...field('startsAt')}
        />
        <FormField
          label={`Price (${currencySymbol()})`}
          inputMode="decimal"
          placeholder="19.99"
          {...field('price')}
        />
        {/* Seats change only through bookings, cancellations and "Add seats" (decision 3). */}
        {!event && <FormField label="Seats" inputMode="numeric" {...field('seats')} />}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Saving…' : event ? 'Save changes' : 'Create event'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
