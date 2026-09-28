import test from 'node:test';
import assert from 'node:assert/strict';

import { buildWeeklyAnalysis, buildWeeklyInsights, getHistoryRange } from '../src/lib/analyticsService.ts';

test('history date presets use local day boundaries and Monday week start', () => {
  const now = new Date(2026, 8, 30, 15, 30);
  const today = getHistoryRange('today', '', '', now);
  const yesterday = getHistoryRange('yesterday', '', '', now);
  const week = getHistoryRange('this_week', '', '', now);

  assert.equal(today.start.getDate(), 30);
  assert.equal(today.endExclusive.getDate(), 1);
  assert.equal(yesterday.start.getDate(), 29);
  assert.equal(week.start.getDate(), 28);
  assert.equal(week.endExclusive.getDate(), 1);
});

test('custom date filters reject invalid/reversed inputs and include the selected end day', () => {
  const valid = getHistoryRange('custom', '2026-09-24', '2026-09-26', new Date(2026, 8, 30));
  assert.equal(valid.start.getDate(), 24);
  assert.equal(valid.endExclusive.getDate(), 27);
  assert.equal(getHistoryRange('custom', '2026-02-30', '2026-03-02'), null);
  assert.equal(getHistoryRange('custom', '2026-09-27', '2026-09-26'), null);
});

test('weekly analysis averages complete logged days and uses only stored foods', () => {
  const records = [
    { id: '1', food_id: 'oats', food_name: 'Oats', meal_type: 'breakfast', servings: 1, logged_at: '2026-09-27T08:00:00', calories: 100, protein_g: 10, carbs_g: 20, fat_g: 2, fiber_g: 4 },
    { id: '2', food_id: 'beans', food_name: 'Beans', meal_type: 'lunch', servings: 1, logged_at: '2026-09-27T12:00:00', calories: 200, protein_g: 20, carbs_g: 30, fat_g: 5, fiber_g: 8 },
    { id: '4', food_id: 'oats', food_name: 'Oats', meal_type: 'dinner', servings: 1, logged_at: '2026-09-27T18:00:00', calories: 100, protein_g: 10, carbs_g: 20, fat_g: 2, fiber_g: 4 },
    { id: '3', food_id: 'oats', food_name: 'Oats', meal_type: 'dinner', servings: 1, logged_at: '2026-09-28T18:00:00', calories: null, protein_g: null, carbs_g: null, fat_g: null, fiber_g: null },
  ];
  const analysis = buildWeeklyAnalysis(records, 40, new Date(2026, 8, 28, 12));

  assert.equal(analysis.averages.calories, 400);
  assert.equal(analysis.averageDays.calories, 1);
  assert.equal(analysis.days[6].totals.calories, null);
  assert.equal(analysis.foodVariety, 2);
  assert.deepEqual(analysis.topFoods[0], { name: 'Oats', count: 3 });
  assert.equal(analysis.activeDays, 2);
  assert.equal(analysis.consistentMealDays, 1);
  assert.equal(analysis.daysBelowProteinTarget, 0);
  assert.match(buildWeeklyInsights(analysis).join(' '), /2 distinct foods/);
});

test('empty or incomplete data does not fabricate averages', () => {
  const empty = buildWeeklyAnalysis([], 80, new Date(2026, 8, 28, 12));
  assert.equal(empty.averages.calories, null);
  assert.equal(empty.averages.protein_g, null);
  assert.equal(empty.mealConsistencyPercent, null);
  assert.deepEqual(buildWeeklyInsights(empty), ['No food history is recorded for this week yet. Log meals to build a weekly analysis.']);
});