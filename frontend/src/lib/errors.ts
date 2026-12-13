/** API parameter names as the server writes them, and how a person would say them. */
const FIELD_WORDS: Record<string, string> = {
  minPrice: 'min price',
  maxPrice: 'max price',
  dateFrom: 'from date',
  dateTo: 'to date',
  startsAt: 'start time',
  seatsAvailable: 'seats',
};

const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * The server lists validation problems as "field: reason; field: reason". Show one line per problem,
 * with the field named the way the screen names it. Other messages are shown as they are.
 */
export function describeApiError(error: Error): string[] {
  const pattern = new RegExp(`\\b(${Object.keys(FIELD_WORDS).join('|')})\\b`, 'g');
  return error.message
    .split('; ')
    .map((line) => capitalise(line.replace(pattern, (name) => FIELD_WORDS[name] ?? name)));
}
