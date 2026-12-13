import { http, HttpResponse } from 'msw';
import { API } from './renderApp';
import type { EventDto, Page } from '../api/types';

export function page<T>(data: T[], extra: Partial<Page<T>> = {}): Page<T> {
  return { data, total: data.length, page: 1, limit: 10, ...extra };
}

/** The events list (and search) answering with the given events, so pages that load it stay quiet. */
export function eventsHandler(events: EventDto[] = []) {
  return [
    http.get(`${API}/api/events`, () => HttpResponse.json(page(events))),
    http.get(`${API}/api/events/search`, () => HttpResponse.json(page(events))),
  ];
}

export function apiError(status: number, code: string, message: string) {
  return HttpResponse.json({ error: { code, message } }, { status });
}
