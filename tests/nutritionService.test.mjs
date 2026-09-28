import test from 'node:test';
import assert from 'node:assert/strict';

import {
  calculateDashboardIntake,
  calculateNutritionTargets,
  hasNutritionTargetsChanged,
  validateNutritionFormData,
} from '../src/lib/nutritionService.ts';

test('calculates a maintenance target for a moderate activity profile', () => {
  const result = calculateNutritionTargets({
    age: 30,
    gender: 'female',
    height_cm: 170,
    weight_kg: 65,
    activity_level: 'moderately_active',
    fitness_goal: 'maintain_weight',
  });

  assert.equal(result.calories, 2172);
  assert.equal(result.protein_g, 111);
  assert.equal(result.carbs_g, 244);
  assert.equal(result.fat_g, 60);
  assert.equal(result.fiber_g, 20);
});

test('reduces calories for weight loss and increase protein', () => {
  const result = calculateNutritionTargets({
    age: 28,
    gender: 'male',
    height_cm: 180,
    weight_kg: 80,
    activity_level: 'lightly_active',
    fitness_goal: 'weight_loss',
  });

  assert.ok(result.calories < 2500);
  assert.ok(result.protein_g > 120);
  assert.ok(result.carbs_g < 340);
});

test('rejects unrealistic validation inputs', () => {
  const invalid = validateNutritionFormData({
    age: 4,
    gender: 'female',
    height_cm: 70,
    weight_kg: 10,
    activity_level: 'moderately_active',
    fitness_goal: 'maintain_weight',
    diet_type: 'vegetarian',
    allergies: [],
    dietary_restrictions: ['low sodium'],
  });

  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.length > 0);
});

test('activity levels and goals change targets transparently', () => {
  const profile = {
    age: 32,
    gender: 'male',
    height_cm: 178,
    weight_kg: 76,
    activity_level: 'sedentary',
    fitness_goal: 'maintain_weight',
  };
  const sedentary = calculateNutritionTargets(profile);
  const active = calculateNutritionTargets({ ...profile, activity_level: 'very_active' });
  const weightLoss = calculateNutritionTargets({ ...profile, fitness_goal: 'weight_loss' });
  const weightGain = calculateNutritionTargets({ ...profile, fitness_goal: 'weight_gain' });
  const muscleGain = calculateNutritionTargets({ ...profile, fitness_goal: 'muscle_gain' });
  const generalFitness = calculateNutritionTargets({ ...profile, fitness_goal: 'general_fitness' });

  assert.ok(active.calories > sedentary.calories);
  assert.ok(weightLoss.calories < sedentary.calories);
  assert.ok(weightGain.calories > sedentary.calories);
  assert.ok(muscleGain.calories > weightGain.calories);
  assert.ok(generalFitness.calories < sedentary.calories);
  assert.ok(muscleGain.protein_g > sedentary.protein_g);
});

test('body measurements change calculated targets', () => {
  const profile = {
    age: 32,
    gender: 'female',
    height_cm: 160,
    weight_kg: 60,
    activity_level: 'moderately_active',
    fitness_goal: 'maintain_weight',
  };

  const baseline = calculateNutritionTargets(profile);
  const taller = calculateNutritionTargets({ ...profile, height_cm: 175 });
  const heavier = calculateNutritionTargets({ ...profile, weight_kg: 70 });
  const older = calculateNutritionTargets({ ...profile, age: 42 });

  assert.ok(taller.calories > baseline.calories);
  assert.ok(heavier.calories > baseline.calories);
  assert.ok(older.calories < baseline.calories);
});

test('profile snapshot changes invalidate saved nutrition targets', () => {
  const profile = {
    id: 'user-1',
    full_name: 'Example User',
    age: 32,
    gender: 'female',
    height_cm: 160,
    weight_kg: 60,
    activity_level: 'moderately_active',
    fitness_goal: 'maintain_weight',
    diet_type: 'vegetarian',
    allergies: [],
    dietary_restrictions: [],
    created_at: '',
    updated_at: '',
  };
  const sourceProfile = {
    age: profile.age,
    gender: profile.gender,
    height_cm: profile.height_cm,
    weight_kg: profile.weight_kg,
    activity_level: profile.activity_level,
    fitness_goal: profile.fitness_goal,
  };

  assert.equal(hasNutritionTargetsChanged(profile, { source_profile: sourceProfile }), false);
  assert.equal(hasNutritionTargetsChanged({ ...profile, weight_kg: 61 }, { source_profile: sourceProfile }), true);
  assert.equal(hasNutritionTargetsChanged({ ...profile, diet_type: 'vegan' }, { source_profile: sourceProfile }), false);
});

test('dashboard totals use servings, group meals, and flag missing catalog data', () => {
  const intake = calculateDashboardIntake([
    { id: 'food-1', name: 'Oats', meal_type: 'breakfast', servings: 2, calories: 150, protein_g: 5, carbs_g: 27, fat_g: 3, fiber_g: 4 },
    { id: 'food-2', name: 'Unknown item', meal_type: 'lunch', servings: 1, calories: null, protein_g: null, carbs_g: null, fat_g: null, fiber_g: null },
  ], [{ amount_ml: 250 }, { amount_ml: 350 }]);

  assert.equal(intake.consumed.calories, 300);
  assert.equal(intake.consumed.protein_g, 10);
  assert.equal(intake.meals.breakfast.totals.carbs_g, 54);
  assert.equal(intake.meals.breakfast.entries.length, 1);
  assert.equal(intake.meals.lunch.incomplete.calories, true);
  assert.equal(intake.incomplete.calories, true);
  assert.equal(intake.water_ml, 600);
});
