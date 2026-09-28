import type { Food, FoodNutrition, MealType } from '../types/database'

export type CatalogFood = Food & { nutrition: FoodNutrition | null; nutritionOptions?: FoodNutrition[] }

export function preferredFoodNutrition(options: FoodNutrition[]): FoodNutrition | null {
  return options.find(option => option.is_default) ?? (options.length === 1 ? options[0] : null)
}

export function usableFoodNutrition(food: Food, options: FoodNutrition[]): FoodNutrition | null {
  if (food.source === 'ai_estimate') return null
  return preferredFoodNutrition(options)
}

export type FoodNutritionAmount = {
  calories: number
  protein_g: number
  carbs_g: number
  fat_g: number
  fiber_g: number | null
  micronutrients: Record<string, number>
}

export function searchCatalogFoods(foods: CatalogFood[], query: string): CatalogFood[] {
  const normalizedQuery = query.trim().toLocaleLowerCase()
  if (!normalizedQuery) return foods
  const terms = normalizedQuery.split(/\s+/)

  return foods.filter(food => {
    const searchable = `${food.name} ${food.brand ?? ''} ${food.category ?? ''}`.toLocaleLowerCase()
    return terms.every(term => searchable.includes(term))
  })
}

export function calculateFoodNutrition(nutrition: FoodNutrition, quantity: number): FoodNutritionAmount {
  if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 100) {
    throw new Error('Quantity must be greater than 0 and no more than 100 servings.')
  }

  const scale = (value: number) => Math.round(value * quantity * 10) / 10
  return {
    calories: scale(nutrition.calories),
    protein_g: scale(nutrition.protein_g),
    carbs_g: scale(nutrition.carbs_g),
    fat_g: scale(nutrition.fat_g),
    fiber_g: nutrition.fiber_g == null ? null : scale(nutrition.fiber_g),
    micronutrients: Object.fromEntries(Object.entries(nutrition.micronutrients ?? {}).map(([key, value]) => [key, scale(value)])),
  }
}

export function validateFoodLogInput(foodId: string, meal: MealType, quantity: number): string | null {
  if (!foodId) return 'Choose a food from the catalog.'
  if (!['breakfast', 'lunch', 'snack', 'dinner'].includes(meal)) return 'Choose a meal.'
  if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 100) {
    return 'Quantity must be greater than 0 and no more than 100 servings.'
  }
  return null
}

export function createFoodLogPayload(input: {
  userId: string
  foodId: string
  nutritionId: string
  meal: MealType
  quantity: number
  loggedAt?: string
}) {
  const validation = validateFoodLogInput(input.foodId, input.meal, input.quantity)
  if (validation) throw new Error(validation)
  if (!input.userId || !input.nutritionId) throw new Error('A signed-in user and catalog serving are required.')
  return {
    user_id: input.userId,
    food_id: input.foodId,
    nutrition_id: input.nutritionId,
    meal_type: input.meal,
    servings: input.quantity,
    logged_at: input.loggedAt ?? new Date().toISOString(),
  }
}

export type FoodTextCandidate = {
  foodId: string | null
  foodName: string
  quantity: number
  unit: string
  confidence: number
}

export function draftFoodCandidates(text: string, foods: CatalogFood[]): FoodTextCandidate[] {
  const amountWords: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5 }
  const segments = text.split(/,|\band\b/i).map(segment => segment.trim()).filter(Boolean)

  return segments.map(segment => {
    const quantityMatch = segment.match(/\b(\d+(?:\.\d+)?)\b|\b(a|an|one|two|three|four|five)\b/i)
    const unitMatch = segment.match(/\b(bowls?|cups?|pieces?|slices?|servings?|plates?)\b/i)
    const quantity = quantityMatch
      ? Number(quantityMatch[1] ?? amountWords[quantityMatch[2].toLowerCase()])
      : 1
    const words = segment.toLocaleLowerCase().match(/[a-z0-9]+/g) ?? []
    const candidates = foods.filter(food => {
      const foodWords = food.name.toLocaleLowerCase().match(/[a-z0-9]+/g) ?? []
      return foodWords.length > 0 && foodWords.every(foodWord => words.some(word => (
        word === foodWord || (word.endsWith('s') && word.slice(0, -1) === foodWord)
      )))
    }).sort((left, right) => right.name.length - left.name.length)
    const match = candidates[0]

    return {
      foodId: match?.id ?? null,
      foodName: match?.name ?? segment.replace(quantityMatch?.[0] ?? '', '').trim(),
      quantity: Number.isFinite(quantity) && quantity > 0 ? Math.min(quantity, 100) : 1,
      unit: unitMatch?.[1] ?? 'servings',
      confidence: match ? 0.7 : 0,
    }
  })
}