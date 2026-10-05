import test from 'node:test';
import assert from 'node:assert/strict';

import {
  calculateFoodNutrition,
  calculateRecipeNutrition,
  draftFoodCandidates,
  createFoodLogPayload,
  preferredFoodNutrition,
  matchCatalogFoodName,
  matchRecipes,
  processMatchedFood,
  searchCatalogFoods,
  usableFoodNutrition,
  validateFoodLogInput,
} from '../src/lib/foodService.ts';
import {
  filterEligibleFoods,
  recommendKitchenMeals,
  replaceFood,
} from '../src/lib/recommendationService.ts';
import { buildLocalAssistantReply } from '../src/lib/assistantService.ts';
import { createKitchenItemPayload } from '../src/lib/kitchenService.ts';

const foods = [
  {
    id: 'lentils', name: 'Cooked lentils', brand: null, source: 'usda', category: 'legume',
    is_vegetarian: true, is_vegan: true, allergens: [], allergen_data_complete: true, created_at: '',
    nutrition: { id: 'n-lentils', food_id: 'lentils', calories: 230, protein_g: 18, carbs_g: 40, fat_g: 1, fiber_g: 16, serving_size: '1 cup', micronutrients: { iron_mg: 6 }, created_at: '' },
  },
  {
    id: 'rice', name: 'Cooked rice', brand: null, source: 'usda', category: 'grain',
    is_vegetarian: true, is_vegan: true, allergens: [], allergen_data_complete: true, created_at: '',
    nutrition: { id: 'n-rice', food_id: 'rice', calories: 205, protein_g: 4, carbs_g: 45, fat_g: 0.4, fiber_g: 1, serving_size: '1 cup', micronutrients: {}, created_at: '' },
  },
  {
    id: 'paneer', name: 'Paneer', brand: null, source: 'usda', category: 'dairy',
    is_vegetarian: true, is_vegan: false, allergens: ['milk'], allergen_data_complete: true, created_at: '',
    nutrition: { id: 'n-paneer', food_id: 'paneer', calories: 265, protein_g: 18, carbs_g: 4, fat_g: 21, fiber_g: 0, serving_size: '100 g', micronutrients: {}, created_at: '' },
  },
  {
    id: 'unverified', name: 'Unverified meal', brand: null, source: 'manual', category: null,
    is_vegetarian: null, is_vegan: null, allergens: [], allergen_data_complete: false, created_at: '', nutrition: null,
  },
];

test('AI-estimated catalog rows cannot supply calculated food nutrition', () => {
  assert.equal(usableFoodNutrition({ ...foods[0], source: 'ai_estimate' }, [foods[0].nutrition]), null);
  assert.equal(usableFoodNutrition(foods[0], [foods[0].nutrition]).id, 'n-lentils');
});

test('food search matches catalog names and categories', () => {
  assert.deepEqual(searchCatalogFoods(foods, 'cooked rice').map(food => food.id), ['rice']);
  assert.deepEqual(searchCatalogFoods(foods, 'dairy').map(food => food.id), ['paneer']);
});

test('food nutrition scales from the catalog serving and validates quantities', () => {
  const amount = calculateFoodNutrition(foods[0].nutrition, 1.5);
  assert.equal(amount.calories, 345);
  assert.equal(amount.protein_g, 27);
  assert.equal(amount.fiber_g, 24);
  assert.equal(amount.micronutrients.iron_mg, 9);
  assert.equal(validateFoodLogInput('lentils', 'lunch', 1), null);
  assert.match(validateFoodLogInput('', 'lunch', 1), /Choose a food/);
  assert.match(validateFoodLogInput('rice', 'dinner', 0), /Quantity/);
  assert.throws(() => calculateFoodNutrition(foods[0].nutrition, 101), /Quantity/);
});

test('food log payload records the selected catalog serving and quantity', () => {
  const payload = createFoodLogPayload({
    userId: 'user-1',
    foodId: 'lentils',
    nutritionId: 'n-lentils',
    meal: 'lunch',
    quantity: 2,
    loggedAt: '2026-09-28T12:00:00.000Z',
  });
  assert.deepEqual(payload, {
    user_id: 'user-1',
    food_id: 'lentils',
    nutrition_id: 'n-lentils',
    label_nutrition: null,
    meal_type: 'lunch',
    servings: 2,
    logged_at: '2026-09-28T12:00:00.000Z',
  });
  const labelPayload = createFoodLogPayload({
    userId: 'user-1', foodId: 'unverified', nutritionId: null, meal: 'snack', quantity: 1,
    labelNutrition: { calories: 120, protein_g: 4, carbs_g: 20, fat_g: 3, fiber_g: null, micronutrients: {} },
  });
  assert.equal(labelPayload.nutrition_id, null);
  assert.equal(labelPayload.label_nutrition.calories, 120);
  assert.throws(() => createFoodLogPayload({
    userId: 'user-1', foodId: 'unverified', nutritionId: null, meal: 'snack', quantity: 1,
    labelNutrition: { calories: -1, protein_g: 4, carbs_g: 20, fat_g: 3, fiber_g: null, micronutrients: {} },
  }), /non-negative/);
  assert.throws(() => createFoodLogPayload({ userId: 'user-1', foodId: 'lentils', nutritionId: '', meal: 'lunch', quantity: 2 }), /catalog serving/);
});

test('text parsing creates catalog candidates and never supplies nutrition', () => {
  const candidates = draftFoodCandidates('2 cooked lentils and one cooked rice', foods);
  assert.equal(candidates.length, 2);
  assert.equal(candidates[0].foodId, 'lentils');
  assert.equal(candidates[0].quantity, 2);
  assert.equal(candidates[1].foodId, 'rice');
  assert.equal(candidates[1].unit, 'servings');
  assert.equal('calories' in candidates[0], false);
  assert.equal(draftFoodCandidates('one banana', foods)[0].foodId, null);
});

test('text extraction preserves every food phrase and leaves uncertain names editable', () => {
  const availableFoods = [
    ...foods,
    { ...foods[0], id: 'potato', name: 'Potato', food_type: 'raw_ingredient', nutrition: null },
    { ...foods[0], id: 'tomato', name: 'Tomato', food_type: 'raw_ingredient', nutrition: null },
    { ...foods[0], id: 'peas', name: 'Peas', food_type: 'raw_ingredient', nutrition: null },
  ];
  const candidates = draftFoodCandidates('I have potato, tomato and peas, plus dragon fruit', availableFoods);
  assert.deepEqual(candidates.map(candidate => candidate.foodName), ['Potato', 'Tomato', 'Peas', 'dragon fruit']);
  assert.deepEqual(candidates.map(candidate => candidate.foodId), ['potato', 'tomato', 'peas', null]);
  assert.equal(matchCatalogFoodName('potato', availableFoods).id, 'potato');
  assert.equal(candidates[3].foodName, 'dragon fruit');
});

test('recipe matching ranks overlap and calculates only from verified gram-based servings', () => {
  const potato = { ...foods[0], id: 'potato', name: 'Potato', food_type: 'raw_ingredient', nutrition: { ...foods[0].nutrition, id: 'potato-nutrition', food_id: 'potato', calories: 80, protein_g: 2, carbs_g: 18, fat_g: 0, fiber_g: 2, serving_size: '100 g' } };
  const tomato = { ...foods[0], id: 'tomato', name: 'Tomato', food_type: 'raw_ingredient', nutrition: { ...foods[0].nutrition, id: 'tomato-nutrition', food_id: 'tomato', calories: 18, protein_g: 1, carbs_g: 4, fat_g: 0, fiber_g: 1, serving_size: '100g' } };
  const recipes = [
    { id: 'stew', name: 'Potato tomato stew', description: null, instructions: 'Cook.', servings: 2, created_at: '' },
    { id: 'potatoes', name: 'Potatoes', description: null, instructions: 'Cook.', servings: 1, created_at: '' },
  ];
  const ingredients = [
    { id: 'a', recipe_id: 'stew', food_id: 'potato', quantity_g: 200 },
    { id: 'b', recipe_id: 'stew', food_id: 'tomato', quantity_g: 100 },
    { id: 'c', recipe_id: 'potatoes', food_id: 'potato', quantity_g: 100 },
  ];
  const matches = matchRecipes(recipes, ingredients, ['potato', 'tomato']);
  assert.deepEqual(matches.map(item => item.recipe.id), ['stew', 'potatoes']);
  assert.equal(matches[0].matchingIngredients, 2);
  const nutrition = calculateRecipeNutrition(recipes[0], ingredients, [potato, tomato]);
  assert.equal(nutrition.available, true);
  assert.equal(nutrition.total.calories, 178);
  assert.equal(nutrition.perServing.calories, 89);
  assert.equal(calculateRecipeNutrition(recipes[0], ingredients, [{ ...tomato, nutrition: { ...tomato.nutrition, serving_size: '1 cup' } }, potato]).available, false);
});

test('diet and allergen filtering is conservative with incomplete data', () => {
  assert.deepEqual(filterEligibleFoods(foods, 'vegan', ['milk']).map(food => food.id), ['lentils', 'rice']);
  assert.deepEqual(filterEligibleFoods(foods, 'vegetarian', []).map(food => food.id), ['lentils', 'rice', 'paneer']);
  assert.deepEqual(filterEligibleFoods(foods, 'non_vegetarian', ['milk']).map(food => food.id), ['lentils', 'rice']);
  assert.deepEqual(filterEligibleFoods(foods, 'vegetarian', ['milks']).map(food => food.id), ['lentils', 'rice']);
});

test('recommendations use kitchen foods, current target context, and explanations', () => {
  const result = recommendKitchenMeals({
    foods,
    kitchenItems: [
      { food_id: 'lentils', name: 'Cooked lentils', quantity: 2 },
      { food_id: 'rice', name: 'Cooked rice', quantity: 1 },
      { food_id: 'paneer', name: 'Paneer', quantity: 1 },
    ],
    profile: { diet_type: 'vegan', fitness_goal: 'muscle_gain', allergies: ['milk'] },
    targets: { calories: 2200, protein_g: 130, carbs_g: 250, fat_g: 70, fiber_g: 30 },
    intake: { calories: 900, protein_g: 30, carbs_g: 100, fat_g: 20, fiber_g: 8 },
    recentFoodIds: ['rice'],
  });

  assert.equal(result.length, 1);
  assert.deepEqual(result[0].foods.map(food => food.id), ['lentils', 'rice']);
  assert.ok(result[0].nutrition.protein_g > 0);
  assert.match(result[0].why, /protein|goal/i);
});

test('replacement only uses available foods that pass diet and allergen filters', () => {
  const result = replaceFood({
    unavailable: foods[2],
    foods,
    kitchenItems: [
      { food_id: 'lentils', name: 'Cooked lentils', quantity: 1 },
      { food_id: 'rice', name: 'Cooked rice', quantity: 1 },
    ],
    profile: { diet_type: 'vegan', fitness_goal: 'general_fitness', allergies: ['milk'] },
  });

  assert.ok(result.length > 0);
  assert.ok(result.every(item => ['lentils', 'rice'].includes(item.food.id)));
  assert.match(result[0].why, /available|passes/i);
});

test('assistant answers structured intake questions and labels unsupported AI as unavailable', () => {
  const context = { caloriesConsumed: 900, caloriesTarget: 2000, proteinConsumed: 40, proteinTarget: 120, kitchenItems: ['rice', 'lentils'] };
  const intake = buildLocalAssistantReply('How much protein have I consumed?', context);
  assert.match(intake.answer, /40 of 120 g protein/);
  assert.equal(intake.source, 'structured-data');
  assert.match(buildLocalAssistantReply('What can replace paneer?', context).answer, /verified, available catalog replacement/);
  assert.match(buildLocalAssistantReply('Can you tell me a personal story?', context).answer, /AI assistant is not configured/);
  assert.equal(buildLocalAssistantReply('I have dal and rice. What can I make?', { ...context, mealIdeas: [{ name: 'Rice + lentils', why: 'It matches the available pantry.' }] }).source, 'structured-data');
});

test('multiple servings require an explicit default or a user choice', () => {
  const alternate = { ...foods[0].nutrition, id: 'n-lentils-alt', serving_size: '100 g', is_default: false };
  assert.equal(preferredFoodNutrition([foods[0].nutrition, alternate]), null);
  assert.equal(preferredFoodNutrition([{ ...foods[0].nutrition, is_default: true }, alternate]).id, 'n-lentils');
  assert.equal(preferredFoodNutrition([foods[0].nutrition]).id, 'n-lentils');
  const food = { ...foods[0], food_type: 'direct', nutrition: null, nutritionOptions: [alternate, foods[0].nutrition] };
  assert.equal(processMatchedFood(food, 1).action, 'choose_serving');
  const chosen = processMatchedFood(food, 2, alternate.id);
  assert.equal(chosen.action, 'calculate_nutrition');
  assert.equal(chosen.amount.calories, alternate.calories * 2);
});

test('recommendations do not exceed recorded whole-serving availability', () => {
  const result = recommendKitchenMeals({
    foods,
    kitchenItems: [
      { food_id: 'lentils', name: 'Cooked lentils', quantity: 0.5, unit: 'servings' },
      { food_id: 'rice', name: 'Cooked rice', quantity: 1, unit: 'servings' },
    ],
    profile: { diet_type: 'vegan', fitness_goal: 'general_fitness', allergies: [] },
    targets: null,
    intake: { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0 },
  });
  assert.equal(result.length, 0);
});

test('kitchen item payload validates and preserves owner, quantity, and unit', () => {
  const payload = createKitchenItemPayload({
    userId: 'user-1',
    foodId: 'rice',
    name: ' Cooked rice ',
    quantity: 2.5,
    unit: 'cups',
  });
  assert.equal(payload.user_id, 'user-1');
  assert.equal(payload.food_id, 'rice');
  assert.equal(payload.name, 'Cooked rice');
  assert.equal(payload.quantity, 2.5);
  assert.equal(payload.unit, 'cups');
  assert.throws(() => createKitchenItemPayload({ userId: 'user-1', foodId: null, name: 'Rice', quantity: -1, unit: 'cups' }), /Quantity/);
  assert.throws(() => createKitchenItemPayload({ userId: '', foodId: null, name: 'Rice', quantity: 1, unit: 'cups' }), /signed-in user/);
});

test('matched foods route through classification and only calculate from verified catalog nutrition', () => {
  const direct = { ...foods[0], food_type: 'direct' };
  const directResult = processMatchedFood(direct, 2);
  assert.equal(directResult.action, 'calculate_nutrition');
  assert.equal(directResult.amount.calories, 460);

  assert.equal(processMatchedFood({ ...foods[0], food_type: 'raw_ingredient' }, 1).action, 'find_recipes');
  assert.equal(processMatchedFood({ ...foods[0], food_type: 'prepared_dish' }, 1).action, 'calculate_nutrition');
  assert.equal(processMatchedFood({ ...foods[3], food_type: 'packaged' }, 1).action, 'scan_nutrition_label');
  assert.equal(processMatchedFood({ ...foods[3], food_type: 'prepared_dish' }, 1).action, 'nutrition_unavailable');
  assert.equal(processMatchedFood({ ...direct, source: 'ai_estimate' }, 1).action, 'nutrition_unavailable');
  assert.equal(processMatchedFood({ ...foods[0], food_type: null }, 1).action, 'classification_required');
});