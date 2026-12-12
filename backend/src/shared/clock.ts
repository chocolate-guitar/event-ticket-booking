/** Source of the current time. Services take a Clock instead of calling Date directly. */
export interface Clock {
  now(): Date;
}

export const systemClock: Clock = { now: () => new Date() };
