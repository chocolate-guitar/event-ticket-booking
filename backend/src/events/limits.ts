/**
 * The most seats an event may have (decisions 13 and 20). It lives here, not in the schemas, so the
 * repository can enforce it atomically without depending on request validation.
 * It is also a sanity ceiling far below the 32-bit column limit, so a typo cannot overflow the database.
 */
export const MAX_SEATS = 1_000_000;
