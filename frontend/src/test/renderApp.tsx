import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { App } from '../App';
import type { User } from '../api/types';
import { STORAGE_KEY } from '../auth/storage';

export const API = 'http://localhost:3000';

export const alice: User = { id: 'u1', name: 'Alice', email: 'alice@example.com', role: 'USER' };
export const boss: User = { id: 'u2', name: 'Boss', email: 'boss@example.com', role: 'ADMIN' };

/** Renders the whole app at a route. Pass a user to start logged in (token kept in localStorage). */
export function renderApp(route = '/', user?: User) {
  if (user) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ token: `token-of-${user.id}`, user }));
  }
  return {
    user: userEvent.setup(),
    ...render(
      <MemoryRouter initialEntries={[route]}>
        <App />
      </MemoryRouter>,
    ),
  };
}
