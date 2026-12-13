/**
 * The most seats an event may have (decisions 13 and 20). It lives here, not in the schemas, so the
 * repository can enforce it atomically without depending on request validation.
 * It is also a sanity ceiling far below the 32-bit column limit, so a typo cannot overflow the database.
 */
export const MAX_SEATS = 1_000_000;

/**
 * How far ahead an event may start, in days (decision 29). The one place the number lives: the
 * service checks against it and the error message names it.
 */
export const MAX_LEAD_TIME_DAYS = 730;

/** The same limit in milliseconds. Plain 24-hour days, so it never depends on a time zone or DST. */
export const MAX_LEAD_TIME_MS = MAX_LEAD_TIME_DAYS * 24 * 60 * 60 * 1000;
