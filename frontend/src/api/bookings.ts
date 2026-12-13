import { apiRequest } from './client';
import type { BookingDto } from './types';

export function bookEvent(eventId: string, tickets: number): Promise<BookingDto> {
  return apiRequest(`/api/events/${eventId}/book`, { method: 'POST', body: { tickets } });
}
