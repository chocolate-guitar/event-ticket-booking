import { apiRequest } from './client';
import type { BookingDto, MyBookingDto, Page } from './types';

export function bookEvent(eventId: string, tickets: number): Promise<BookingDto> {
  return apiRequest(`/api/events/${eventId}/book`, { method: 'POST', body: { tickets } });
}

export function listMyBookings(page: number): Promise<Page<MyBookingDto>> {
  return apiRequest('/api/bookings/me', { query: { page, limit: 10 } });
}

export function cancelBooking(bookingId: string): Promise<BookingDto> {
  return apiRequest(`/api/bookings/${bookingId}/cancel`, { method: 'POST' });
}
