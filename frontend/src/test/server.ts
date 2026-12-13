import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { API_URL } from '../config';

const emptyPage = { data: [], total: 0, page: 1, limit: 10 };

/**
 * Fallbacks for the three read-only lists that pages load as soon as they appear. A test that has
 * finished its business while such a page is still loading would otherwise log an "unhandled
 * request" for something it does not care about. Every other request without a handler is still an
 * error, and a test that cares about a list overrides it with server.use(...).
 */
const defaultHandlers = [
  http.get(`${API_URL}/api/events`, () => HttpResponse.json(emptyPage)),
  http.get(`${API_URL}/api/events/search`, () => HttpResponse.json(emptyPage)),
  http.get(`${API_URL}/api/bookings/me`, () => HttpResponse.json(emptyPage)),
];

/** The MSW server shared by every test. Tests add their own handlers with server.use(...). */
export const server = setupServer(...defaultHandlers);
