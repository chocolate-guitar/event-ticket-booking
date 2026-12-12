import { fromMinorUnits } from '../shared/money.js';

/** An event as the rest of the app sees it, independent of the database library. */
export interface Event {
  id: string;
  code: string;
  name: string;
  venue: string;
  category: string;
  startsAt: Date;
  /** Integer minor units (cents). Only shared/money.ts converts to and from decimals. */
  priceMinor: number;
  seatsAvailable: number;
}

/** What the API sends to clients: a decimal price and an ISO date, never minor units. */
export interface PublicEvent {
  id: string;
  code: string;
  name: string;
  venue: string;
  category: string;
  startsAt: string;
  price: number;
  seatsAvailable: number;
}

export function toPublicEvent(event: Event): PublicEvent {
  return {
    id: event.id,
    code: event.code,
    name: event.name,
    venue: event.venue,
    category: event.category,
    startsAt: event.startsAt.toISOString(),
    price: fromMinorUnits(event.priceMinor),
    seatsAvailable: event.seatsAvailable,
  };
}
