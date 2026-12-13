import { ErrorMessage } from './ui';

/** A failed load: the message, and a Retry button that tries again. */
export function LoadError({ message, onRetry }: { message: string; onRetry(): void }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <ErrorMessage>{message}</ErrorMessage>
      <button type="button" className="btn btn-secondary" onClick={onRetry}>
        Retry
      </button>
    </div>
  );
}
