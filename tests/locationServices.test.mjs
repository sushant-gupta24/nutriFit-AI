import test from 'node:test';
import assert from 'node:assert/strict';

import { filterSeasonalFoods, seasonalAvailabilityNotice } from '../src/lib/seasonalService.ts';
import { readNearbyResponse } from '../src/lib/nearbyService.ts';

const seasonalFood = (overrides = {}) => ({
  id: 'food-1', name: 'Catalog fruit', brand: null, source: 'usda', category: 'fruit',
  seasonal_seasons: ['spring'], local_regions: ['north'], is_vegetarian: true, is_vegan: true,
  allergens: [], allergen_data_complete: true, created_at: '', ...overrides,
});

test('seasonal results require explicit matching catalog season and region tags', () => {
  assert.deepEqual(filterSeasonalFoods([seasonalFood(), seasonalFood({ id: 'ai', source: 'ai_estimate' })], 'spring', 'North').map(food => food.id), ['food-1']);
  assert.deepEqual(filterSeasonalFoods([seasonalFood()], 'winter', 'north'), []);
  assert.match(seasonalAvailabilityNotice, /do not confirm current local availability/);
});

test('nearby maps failures and malformed responses produce safe empty states', () => {
  assert.equal(readNearbyResponse(null, new Error('network')).shops.length, 0);
  assert.match(readNearbyResponse(null, new Error('network')).error, /unavailable/);
  assert.equal(readNearbyResponse({ error: 'Maps key missing' }, null).error, 'Maps key missing');
  assert.equal(readNearbyResponse({ places: [{ name: 'no id' }] }, null).shops.length, 0);
});

test('nearby results preserve address, distance, opening hours and never claim inventory', () => {
  const result = readNearbyResponse({
    places: [{ id: 'shop-1', name: 'Market', address: '1 Road', latitude: 1, longitude: 2, distance_m: 1200, opening_hours: ['Monday'], open_now: false, maps_url: 'https://maps.google.com' }],
    map_image: 'data:image/png;base64,AA==',
    inventory_available: false,
  }, null);
  assert.equal(result.shops[0].distance_m, 1200);
  assert.deepEqual(result.shops[0].opening_hours, ['Monday']);
  assert.equal(result.inventoryAvailable, false);
  assert.equal(result.mapImage, 'data:image/png;base64,AA==');
});