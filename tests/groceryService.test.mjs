import test from 'node:test';
import assert from 'node:assert/strict';

import { buildGroceryReview, selectGroceryDrafts, validateGroceryItem } from '../src/lib/groceryService.ts';

test('grocery recommendations are reviewed against kitchen availability', () => {
  const review = buildGroceryReview([
    { name: 'Paneer', quantity: '1 serving' },
    { name: 'Rice', quantity: '1 cup' },
  ], ['Rice']);
  assert.equal(review[0].selected, true);
  assert.equal(review[0].available, false);
  assert.equal(review[1].selected, false);
  assert.deepEqual(selectGroceryDrafts(review), [{ name: 'Paneer', quantity: '1 serving' }]);
});

test('grocery entry validation accepts optional quantity and rejects invalid values', () => {
  assert.equal(validateGroceryItem(' Apples ', ''), null);
  assert.match(validateGroceryItem('', '2 kg'), /Item name/);
  assert.match(validateGroceryItem('Rice', 'x'.repeat(101)), /Quantity/);
});