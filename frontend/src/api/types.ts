export type Role = 'USER' | 'ADMIN';
export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
}

export interface EventDto {
  id: string;
  code: string;
  name: string;
  venue: string;
  category: string;
  startsAt: string;
  price: number;
  seatsAvailable: number;
}

export interface Page<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
}

export type BookingStatus = 'CONFIRMED' | 'CANCELLED';

export interface BookingDto {
  id: string;
  userId: string;
  eventId: string;
  tickets: number;
  price: number;
  totalPrice: number;
  status: BookingStatus;
  bookedAt: string;
}

export interface MyBookingDto {
  id: string;
  tickets: number;
  price: number;
  totalPrice: number;
  status: BookingStatus;
  bookedAt: string;
  event: { id: string; code: string; name: string; venue: string; startsAt: string };
  canCancel: boolean;
}
