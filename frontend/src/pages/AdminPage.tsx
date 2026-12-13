import { usePageTitle } from '../lib/usePageTitle';
import { useCallback, useState } from 'react';
import { fetchAllEvents } from '../api/events';
import type { EventDto } from '../api/types';
import { AddSeatsModal } from '../components/AddSeatsModal';
import { DeleteEventDialog } from '../components/DeleteEventDialog';
import { EventFormModal } from '../components/EventFormModal';
import { LoadError } from '../components/LoadError';
import { Pagination } from '../components/Pagination';
import { useToast } from '../components/Toast';
import { EmptyState, Skeleton } from '../components/ui';
import { formatDateTime, formatPrice, hasStarted } from '../lib/format';
import { useApiData } from '../lib/useApiData';

type Dialog = { kind: 'create' } | { kind: 'edit' | 'seats' | 'delete'; event: EventDto } | null;

export function AdminPage() {
  usePageTitle('Manage events');
  const toast = useToast();
  const [pageNumber, setPageNumber] = useState(1);
  const [dialog, setDialog] = useState<Dialog>(null);
  const load = useCallback(() => fetchAllEvents(pageNumber), [pageNumber]);
  const { data, error, loading, refresh } = useApiData(load);

  const close = () => setDialog(null);
  const done = (message: string) => {
    toast.push(message);
    close();
    refresh();
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title mb-0">Manage events</h1>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => setDialog({ kind: 'create' })}
        >
          Create event
        </button>
      </div>
      {loading && (
        <div
          aria-label="Loading events"
          aria-busy="true"
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
        >
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-40" />
          ))}
        </div>
      )}
      {error && <LoadError message={error.message} onRetry={refresh} />}
      {data &&
        (data.data.length === 0 ? (
          <EmptyState title="No events yet">Create the first one.</EmptyState>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {data.data.map((event) => (
                <article key={event.id} className="card flex flex-col gap-2">
                  <p className="flex items-center gap-2 text-sm font-bold text-ink-soft">
                    {event.code}
                    {hasStarted(event.startsAt, new Date()) && (
                      <span className="badge bg-sun text-ink">Started</span>
                    )}
                  </p>
                  <h2 className="text-2xl leading-tight">{event.name}</h2>
                  <p>
                    {event.venue} · {formatDateTime(event.startsAt)}
                  </p>
                  <p className="flex flex-wrap gap-x-3 font-bold">
                    <span>{formatPrice(event.price)}</span>
                    <span>{`${event.seatsAvailable} seats left`}</span>
                  </p>
                  <div className="mt-auto flex flex-wrap gap-2 pt-2">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      aria-label={`Edit ${event.name}`}
                      onClick={() => setDialog({ kind: 'edit', event })}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      aria-label={`Add seats to ${event.name}`}
                      onClick={() => setDialog({ kind: 'seats', event })}
                    >
                      Add seats
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger"
                      aria-label={`Delete ${event.name}`}
                      onClick={() => setDialog({ kind: 'delete', event })}
                    >
                      Delete
                    </button>
                  </div>
                </article>
              ))}
            </div>
            <Pagination
              page={data.page}
              total={data.total}
              limit={data.limit}
              onChange={setPageNumber}
            />
          </>
        ))}
      {dialog?.kind === 'create' && <EventFormModal onClose={close} onSaved={done} />}
      {dialog?.kind === 'edit' && (
        <EventFormModal event={dialog.event} onClose={close} onSaved={done} />
      )}
      {dialog?.kind === 'seats' && (
        <AddSeatsModal
          event={dialog.event}
          onClose={close}
          onAdded={(n) => done(`Added ${n} ${n === 1 ? 'seat' : 'seats'} to ${dialog.event.name}`)}
        />
      )}
      {dialog?.kind === 'delete' && (
        <DeleteEventDialog
          event={dialog.event}
          onClose={close}
          onDeleted={() => done('Event deleted')}
        />
      )}
    </>
  );
}
