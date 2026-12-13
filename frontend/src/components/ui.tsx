import type { ReactNode } from 'react';

/** A grey block that pulses while content loads. Decorative: hidden from screen readers. */
export function Skeleton({ className = '' }: { className?: string }) {
  return <div aria-hidden="true" className={`animate-pulse rounded-lg bg-ink/10 ${className}`} />;
}

/** An error the user should see in the page (not a toast), announced to screen readers. */
export function ErrorMessage({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="card border-accent bg-accent/10 font-semibold text-accent-dark">
      {children}
    </p>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="card border-dashed text-center">
      <h2 className="text-xl">{title}</h2>
      {children && <p className="mt-1 text-ink-soft">{children}</p>}
    </div>
  );
}
