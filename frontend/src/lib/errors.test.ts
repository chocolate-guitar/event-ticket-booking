import { ApiError } from '../api/client';
import { describeApiError } from './errors';

describe('describeApiError', () => {
  it('splits a validation message into one line per problem, with friendly field names', () => {
    const error = new ApiError(
      400,
      'VALIDATION_ERROR',
      'minPrice: must not be greater than maxPrice; dateFrom: must not be after dateTo',
    );

    expect(describeApiError(error)).toEqual([
      'Min price: must not be greater than max price',
      'From date: must not be after to date',
    ]);
  });

  it('returns other messages unchanged', () => {
    expect(describeApiError(new ApiError(422, 'NOT_ENOUGH_SEATS', 'Only 2 seats left'))).toEqual([
      'Only 2 seats left',
    ]);
  });
});
