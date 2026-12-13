import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterAll, afterEach, beforeAll } from 'vitest';
import { server } from './server';
import { setAuthToken, setUnauthorizedHandler } from '../api/client';

// Any request a test did not mock is an error, so a missing handler cannot hide.
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  // Unmount rendered components and reset shared state so tests cannot leak into each other.
  cleanup();
  server.resetHandlers();
  localStorage.clear();
  setAuthToken(null);
  setUnauthorizedHandler(null);
});
afterAll(() => server.close());
