import type { CatalogFood } from './foodService'
import type { DietType, FitnessGoal } from '../types/database'

export type RecommendationProfile = {
  diet_type: DietType | null
  fitness_goal: FitnessGoal | null
  allergies: string[]
}

export type RecommendationKitchenItem = {
  food_id: string | null
  name: string
  quantity: number | null
  unit?: string
}

export type RecommendationTargets = {
  calories: number
  protein_g: number
  carbs_g: number
  fat_g: number
  fiber_g: number
}

export type RecommendationIntake = RecommendationTargets

export type MealRecommendation = {
  id: string
  name: string
  foods: CatalogFood[]
  quantities: number[]
  nutrition: RecommendationTargets
  why: string
}

type ScoredMealRecommendation = MealRecommendation & { score: number }

export function filterEligibleFoods(
  foods: CatalogFood[],
  diet: DietType | null,
  allergies: string[],
): CatalogFood[] {
  const normalizeAllergen = (value: string) => value.trim().toLocaleLowerCase().replace(/[^a-z0-9]/g, '').replace(/s$/, '')
  const allergensToAvoid = new Set(allergies.map(normalizeAllergen).filter(Boolean))

  return foods.filter(food => {
    if (food.source === 'ai_estimate' || !food.nutrition || food.nutrition.fiber_g == null) return false
    if (diet === 'vegan' && food.is_vegan !== true) return false
    if (diet === 'vegetarian' && food.is_vegetarian !== true && food.is_vegan !== true) return false

    if (allergensToAvoid.size > 0) {
      if (!food.allergen_data_complete) return false
      const foodAllergens = new Set(food.allergens.map(normalizeAllergen))
      if ([...allergensToAvoid].some(allergen => foodAllergens.has(allergen))) return false
    }

    return true
  })
}

function addNutrition(foods: CatalogFood[], quantities: number[]): RecommendationTargets {
  return foods.reduce((total, food, index) => {
    const nutrition = food.nutrition!
    const quantity = quantities[index]
    return {
      calories: total.calories + nutrition.calories * quantity,
      protein_g: total.protein_g + nutrition.protein_g * quantity,
      carbs_g: total.carbs_g + nutrition.carbs_g * quantity,
      fat_g: total.fat_g + nutrition.fat_g * quantity,
      fiber_g: total.fiber_g + (nutrition.fiber_g ?? 0) * quantity,
    }
  }, { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0 })
}

function availableCatalogFoods(items: RecommendationKitchenItem[], foods: CatalogFood[]) {
  const availableIds = new Set(items.flatMap(item => {
    const food = foods.find(candidate => candidate.id === item.food_id)
    if (!food || (item.quantity != null && item.quantity < 1)) return []
    const unit = item.unit?.trim().toLocaleLowerCase()
    const servingSize = food.nutrition?.serving_size.toLocaleLowerCase() ?? ''
    if (unit && unit !== 'servings' && !servingSize.includes(unit)) return []
    return [food.id]
  }))
  return foods.filter(food => availableIds.has(food.id))
}

export function recommendKitchenMeals(input: {
  foods: CatalogFood[]
  kitchenItems: RecommendationKitchenItem[]
  profile: RecommendationProfile
  targets: RecommendationTargets | null
  intake: RecommendationIntake
  recentFoodIds?: string[]
  limit?: number
}): MealRecommendation[] {
  const eligible = filterEligibleFoods(
    availableCatalogFoods(input.kitchenItems, input.foods),
    input.profile.diet_type,
    input.profile.allergies,
  )
  const candidates: ScoredMealRecommendation[] = []

  for (let first = 0; first < eligible.length; first += 1) {
    for (let second = first + 1; second < eligible.length; second += 1) {
      const foods = [eligible[first], eligible[second]]
      const quantities = [1, 1]
      const nutrition = addNutrition(foods, quantities)
      const remainingCalories = input.targets ? Math.max(input.targets.calories - input.intake.calories, 1) : nutrition.calories
      const remainingProtein = input.targets ? Math.max(input.targets.protein_g - input.intake.protein_g, 0) : 0
      const historyPenalty = foods.filter(food => input.recentFoodIds?.includes(food.id)).length * 3
      const calorieFit = Math.abs(remainingCalories - nutrition.calories) / Math.max(remainingCalories, 300)
      const proteinFit = remainingProtein > 0 ? Math.min(nutrition.protein_g / remainingProtein, 1) : 0
      const goalProteinWeight = input.profile.fitness_goal === 'muscle_gain' || input.profile.fitness_goal === 'weight_loss' ? 2 : 1
      const goalCalorieWeight = input.profile.fitness_goal === 'weight_gain' ? 0.5 : 1
      const score = proteinFit * goalProteinWeight - calorieFit * goalCalorieWeight - historyPenalty
      const whyParts = [`Uses ${foods.length} foods listed as available in My Kitchen.`]
      if (remainingProtein > 0) whyParts.push(`Provides ${nutrition.protein_g.toFixed(1)} g protein toward a remaining ${remainingProtein.toFixed(1)} g daily target.`)
      if (input.profile.fitness_goal) whyParts.push(`Its ranking considers your ${input.profile.fitness_goal.replaceAll('_', ' ')} goal.`)

      candidates.push({
        id: foods.map(food => food.id).join(':'),
        name: `${foods[0].name} + ${foods[1].name}`,
        foods,
        quantities,
        nutrition,
        why: whyParts.join(' '),
        score,
      })
    }
  }

  return candidates
    .sort((left, right) => right.score - left.score)
    .slice(0, input.limit ?? 4)
    .map(({ score: _score, ...recommendation }) => recommendation)
}

export function replaceFood(input: {
  unavailable: CatalogFood
  foods: CatalogFood[]
  kitchenItems: RecommendationKitchenItem[]
  profile: RecommendationProfile
  limit?: number
}): { food: CatalogFood; why: string }[] {
  const alternatives = filterEligibleFoods(
    availableCatalogFoods(input.kitchenItems, input.foods).filter(food => food.id !== input.unavailable.id),
    input.profile.diet_type,
    input.profile.allergies,
  )
  const unavailableNutrition = input.unavailable.nutrition
  if (!unavailableNutrition) return []

  type MacroKey = 'protein_g' | 'carbs_g' | 'fat_g' | 'fiber_g'
  const macroKeys: MacroKey[] = ['protein_g', 'carbs_g', 'fat_g', 'fiber_g']
  const roleKey = macroKeys.reduce((highest, key) => (
    (unavailableNutrition[key] ?? 0) > (unavailableNutrition[highest] ?? 0) ? key : highest
  ), macroKeys[0])
  const roleAmount = unavailableNutrition[roleKey] ?? 0

  return alternatives
    .map(food => {
      const amount = food.nutrition?.[roleKey] ?? 0
      const relativeDifference = Math.abs(amount - roleAmount) / Math.max(roleAmount, 1)
      return { food, difference: relativeDifference, amount }
    })
    .sort((left, right) => left.difference - right.difference)
    .slice(0, input.limit ?? 3)
    .map(({ food, amount }) => ({
      food,
      why: `${food.name} is available in My Kitchen and provides ${amount} g of ${roleKey.replace('_g', '')}, the largest listed macro contribution in ${input.unavailable.name}. It passes the selected diet and allergen filters.`,
    }))
}