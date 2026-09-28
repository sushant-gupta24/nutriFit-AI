import test from 'node:test';
import assert from 'node:assert/strict';

import { calculateWaterProgress, validateWaterAmount } from '../src/lib/waterService.ts';

test('water progress uses logged values and the saved target only', () => {
  assert.deepEqual(calculateWaterProgress([{ amount_ml: 250 }, { amount_ml: 350 }], 2000), {
    consumedMl: 600,
    targetMl: 2000,
    progressPercent: 30,
    remainingMl: 1400,
  });
  assert.deepEqual(calculateWaterProgress([], null), { consumedMl: 0, targetMl: null, progressPercent: null, remainingMl: 0 });
  assert.equal(calculateWaterProgress([{ amount_ml: 2500 }], 2000).progressPercent, 100);
});

test('water amounts enforce existing database bounds', () => {
  assert.equal(validateWaterAmount(250), null);
  assert.match(validateWaterAmount(0), /1 to 10,000/);
  assert.match(validateWaterAmount(10.5), /whole number/);
  assert.match(validateWaterAmount(10001), /1 to 10,000/);
});