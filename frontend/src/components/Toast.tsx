import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

export type ToastKind = 'success' | 'error';
interface ToastItem {
  id: number;
  message: string;
  kind: ToastKind;
}
interface ToastApi {
  push(message: string, kind?: ToastKind): void;
}

const ToastContext = createContext<ToastApi | null>(null);
const VISIBLE_MS = 6000;
let nextId = 1;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((t) => t.id !== id));
  }, []);

  const api = useMemo<ToastApi>(
    () => ({
      push(message, kind = 'success') {
        const id = nextId++;
        setToasts((current) => [...current, { id, message, kind }]);
        // A toast is UI chrome, not business time, so a plain timer is fine here.
        setTimeout(() => dismiss(id), VISIBLE_MS);
      },
    }),
    [dismiss],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className="fixed inset-x-3 bottom-3 z-50 flex flex-col gap-2 sm:left-auto sm:w-96"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`card flex items-start justify-between gap-3 ${t.kind === 'error' ? 'bg-accent/10' : 'bg-mint/10'}`}
          >
            <p className="font-semibold">{t.message}</p>
            <button
              type="button"
              className="font-bold"
              aria-label="Dismiss message"
              onClick={() => dismiss(t.id)}
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error('useToast must be used inside ToastProvider');
  return api;
}
