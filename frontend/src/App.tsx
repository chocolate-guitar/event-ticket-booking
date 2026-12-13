import { AuthProvider } from './auth/AuthContext';
import { ToastProvider } from './components/Toast';
import { AppRoutes } from './AppRoutes';

/** Providers and routes. The router itself is supplied by main.tsx (and by MemoryRouter in tests). */
export function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </ToastProvider>
  );
}
