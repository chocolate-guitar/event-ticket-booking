import type { EventDto, MyBookingDto } from '../api/types';

/** An upcoming event (far in the future, so "started" never depends on the real clock). */
export function makeEvent(overrides: Partial<EventDto> = {}): EventDto {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    code: 'ROCK-1',
    name: 'Rock Night',
    venue: 'Grand Hall',
    category: 'Music',
    startsAt: '2090-06-15T14:30:00.000Z',
    price: 19.99,
    seatsAvailable: 12,
    ...overrides,
  };
}

export function makeBooking(overrides: Partial<MyBookingDto> = {}): MyBookingDto {
  return {
    id: 'b1111111-1111-4111-8111-111111111111',
    tickets: 2,
    price: 19.99,
    totalPrice: 39.98,
    status: 'CONFIRMED',
    bookedAt: '2090-01-02T09:15:00.000Z',
    event: {
      id: '11111111-1111-4111-8111-111111111111',
      code: 'ROCK-1',
      name: 'Rock Night',
      venue: 'Grand Hall',
      startsAt: '2090-06-15T14:30:00.000Z',
    },
    canCancel: true,
    ...overrides,
  };
}
