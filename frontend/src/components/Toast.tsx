import type { ReactNode } from 'react';
// Stub: the real toasts arrive in the green commit.
export type ToastKind = 'success' | 'error';
export function ToastProvider({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
export function useToast() {
  return { push: (_message: string, _kind?: ToastKind) => {} };
}
