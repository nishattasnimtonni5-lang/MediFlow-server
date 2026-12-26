import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { calculateUpdatedRating } from './doctor-rating.service.js';

describe('doctor rating calculation', () => {
  it('stores the first rating as the average', () => {
    assert.deepEqual(calculateUpdatedRating(0, 0, 5), {
      rating: 5,
      reviewCount: 1,
    });
  });

  it('increments the review count and averages the new rating', () => {
    assert.deepEqual(calculateUpdatedRating(4, 2, 1), {
      rating: 3,
      reviewCount: 3,
    });
  });

  it('keeps fractional averages accurate', () => {
    const result = calculateUpdatedRating(4.5, 2, 5);
    assert.equal(result.reviewCount, 3);
    assert.equal(result.rating, 14 / 3);
  });
});
