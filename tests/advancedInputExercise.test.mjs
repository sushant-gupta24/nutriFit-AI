import test from 'node:test';
import assert from 'node:assert/strict';

import { mapRecognitionCandidates, updateRecognitionCandidate, validateFoodImage, validateRecognitionConfirmation } from '../src/lib/foodRecognitionService.ts';
import { getSafeVideoUrl, filterExercises, isDirectVideoFile, recommendExercises } from '../src/lib/exerciseService.ts';
import { isSpeechRecognitionSupported } from '../src/lib/voiceInput.ts';

const foods = [{
  id: 'oats', name: 'Cooked oats', brand: null, source: 'usda', category: 'grain',
  is_vegetarian: true, is_vegan: true, allergens: [], allergen_data_complete: true, created_at: '',
  nutrition: { id: 'oats-serving', food_id: 'oats', calories: 150, protein_g: 5, carbs_g: 27, fat_g: 3, fiber_g: 4, serving_size: '1 cup', is_default: true, micronutrients: {}, created_at: '' },
  nutritionOptions: [{ id: 'oats-serving', food_id: 'oats', calories: 150, protein_g: 5, carbs_g: 27, fat_g: 3, fiber_g: 4, serving_size: '1 cup', is_default: true, micronutrients: {}, created_at: '' }],
}];

const exercise = (overrides = {}) => ({
  id: 'chair-squat', name: 'Chair squat', description: 'Stand from a stable chair.', category: 'Strength', difficulty: 'beginner',
  target_areas: ['legs'], fitness_goals: ['general_fitness', 'weight_loss'], sets: 2, repetitions: '8-10', duration_minutes: 8,
  rest_seconds: 60, safety_notes: 'Use a stable chair.', safety_tags: ['knee', 'hip'], safety_data_complete: true,
  pregnancy_safe: false, created_at: '', ...overrides,
});

test('image upload validation accepts supported images and rejects unsupported/oversized files', () => {
  assert.equal(validateFoodImage({ type: 'image/jpeg', size: 1024 }), null);
  assert.match(validateFoodImage({ type: 'image/gif', size: 1024 }), /JPEG, PNG, or WebP/);
  assert.match(validateFoodImage({ type: 'image/png', size: 4.5 * 1024 * 1024 }), /4 MB or smaller/);
  assert.match(validateFoodImage(null), /Choose an image/);
});

test('recognition failures and unknown foods stay unconfirmed, while catalog matches are editable', () => {
  assert.deepEqual(mapRecognitionCandidates({ error: 'vision unavailable' }, foods), []);
  assert.deepEqual(mapRecognitionCandidates(null, foods), []);
  const [candidate] = mapRecognitionCandidates([
    { food_id: 'oats', name: 'Cooked oats', quantity: 2, unit: 'cups', confidence: 1.2 },
    { food_id: null, name: 'Unknown item', quantity: 1, confidence: 0.35 },
  ], foods);
  assert.equal(candidate.foodId, 'oats');
  assert.equal(candidate.confidence, 1);
  assert.equal(candidate.nutritionId, 'oats-serving');
  const edited = updateRecognitionCandidate([candidate], candidate.id, { quantity: 1.5, foodName: 'Edited name' });
  assert.equal(edited[0].quantity, 1.5);
  assert.equal(edited[0].foodName, 'Edited name');
  assert.equal(validateRecognitionConfirmation(edited), null);
  const unknownCandidate = mapRecognitionCandidates([{ food_id: null, name: 'Unknown item' }], foods);
  assert.match(validateRecognitionConfirmation(unknownCandidate), /every detected item/);
  assert.equal(validateRecognitionConfirmation([candidate]), null);

  const potato = { ...foods[0], id: 'potato', name: 'Potato', food_type: 'raw_ingredient', nutrition: null, nutritionOptions: [] };
  const [rawIngredient] = mapRecognitionCandidates([{ food_id: null, name: 'Potato', confidence: 0.42 }], [...foods, potato]);
  assert.equal(rawIngredient.foodId, 'potato');
  assert.equal(rawIngredient.nutritionId, '');
  assert.equal(rawIngredient.confidence, 0.42);
  assert.equal(validateRecognitionConfirmation([rawIngredient]), null);
});

test('unsupported browser speech recognition has a graceful feature-detection state', () => {
  assert.equal(isSpeechRecognitionSupported(null), false);
  assert.equal(isSpeechRecognitionSupported({}), false);
  assert.equal(isSpeechRecognitionSupported({ SpeechRecognition: class {} }), true);
});

test('exercise library filters by search, category, and difficulty', () => {
  const entries = [exercise(), exercise({ id: 'box-breathing', name: 'Box breathing', category: 'Yoga', difficulty: 'beginner', target_areas: ['breathing'] }), exercise({ id: 'band-row', name: 'Band row', difficulty: 'intermediate' })];
  assert.deepEqual(filterExercises(entries, { search: 'legs' }).map(item => item.id), ['chair-squat', 'band-row']);
  assert.deepEqual(filterExercises(entries, { category: 'Yoga' }).map(item => item.id), ['box-breathing']);
  assert.deepEqual(filterExercises(entries, { difficulty: 'intermediate' }).map(item => item.id), ['band-row']);
});

test('exercise recommendations respect goal, activity, time, age, pregnancy, and explicit restrictions', () => {
  const entries = [
    exercise(),
    exercise({ id: 'breathing', name: 'Box breathing', category: 'Yoga', difficulty: 'beginner', fitness_goals: ['general_fitness'], target_areas: ['breathing'], duration_minutes: 5, safety_tags: [], pregnancy_safe: true }),
    exercise({ id: 'advanced-run', name: 'Interval running', category: 'Cardio', difficulty: 'advanced', fitness_goals: ['weight_loss'], duration_minutes: 20, pregnancy_safe: false }),
  ];
  const standardProfile = { age: 30, fitness_goal: 'general_fitness', activity_level: 'sedentary', pregnancy_profile: false, exercise_restrictions: [] };
  assert.deepEqual(recommendExercises({ exercises: entries, profile: standardProfile, availableMinutes: 6 }).map(item => item.exercise.id), ['breathing']);
  assert.deepEqual(recommendExercises({ exercises: entries, profile: { ...standardProfile, age: 15 }, availableMinutes: 30 }).map(item => item.exercise.id), ['breathing', 'chair-squat']);
  assert.deepEqual(recommendExercises({ exercises: entries, profile: { ...standardProfile, pregnancy_profile: true }, availableMinutes: 30 }).map(item => item.exercise.id), ['breathing']);
  assert.deepEqual(recommendExercises({ exercises: entries, profile: { ...standardProfile, exercise_restrictions: ['knee injury'] }, availableMinutes: 30 }).map(item => item.exercise.id), ['breathing']);
  assert.deepEqual(recommendExercises({ exercises: entries, profile: { ...standardProfile, exercise_restrictions: ['unknown medical restriction'] }, availableMinutes: 30 }), []);
});

test('video errors and unsafe URLs produce a safe unavailable state', () => {
  assert.equal(getSafeVideoUrl('javascript:alert(1)'), null);
  assert.equal(getSafeVideoUrl('https://media.example.org/demo.mp4'), 'https://media.example.org/demo.mp4');
  assert.equal(isDirectVideoFile('https://media.example.org/demo.mp4'), true);
  assert.equal(isDirectVideoFile('not a video url'), false);
  assert.equal(getSafeVideoUrl(''), null);
});