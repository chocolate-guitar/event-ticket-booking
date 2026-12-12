/**
 * Escapes the three characters that mean something inside a SQL LIKE / ILIKE pattern, so the text
 * is matched literally: "%" (any run of characters), "_" (any one character) and the backslash
 * that escapes them. PostgreSQL uses the backslash as the escape character by default.
 *
 * Prisma passes `contains` and case-insensitive `equals` values to ILIKE as they are, so without
 * this a search for "100%" would match "1000 Fun" and "_" would match every name.
 */
export function escapeLikePattern(text: string): string {
  return text.replace(/[\\%_]/g, (character) => `\\${character}`);
}
