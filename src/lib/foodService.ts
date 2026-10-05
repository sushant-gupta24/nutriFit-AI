import type { Food, FoodNutrition, FoodType, MealType, Recipe, RecipeIngredient } from '../types/database'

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
  nutritionId: string | null
  labelNutrition?: FoodNutritionAmount | null
  meal: MealType
  quantity: number
  loggedAt?: string
}) {
  const validation = validateFoodLogInput(input.foodId, input.meal, input.quantity)
  if (validation) throw new Error(validation)
  if (!input.userId || (!input.nutritionId && !input.labelNutrition)) throw new Error('A signed-in user and verified catalog serving or confirmed label values are required.')
  if (input.labelNutrition && [input.labelNutrition.calories, input.labelNutrition.protein_g, input.labelNutrition.carbs_g, input.labelNutrition.fat_g, input.labelNutrition.fiber_g]
    .some(value => value != null && (!Number.isFinite(value) || value < 0))) throw new Error('Label nutrition values must be finite and non-negative.')
  return {
    user_id: input.userId,
    food_id: input.foodId,
    nutrition_id: input.nutritionId,
    label_nutrition: input.labelNutrition ?? null,
    meal_type: input.meal,
    servings: input.quantity,
    logged_at: input.loggedAt ?? new Date().toISOString(),
  }
}

export type FoodTextCandidate = {
  id: string
  foodId: string | null
  foodName: string
  quantity: number
  unit: string
  confidence: number | null
  nutritionId: string
}

function normalizeFoodName(value: string) {
  return value.toLocaleLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ')
}

export function matchCatalogFoodName(name: string, foods: CatalogFood[]): CatalogFood | null {
  const normalizedName = normalizeFoodName(name)
  if (!normalizedName) return null
  const nameWords = normalizedName.split(' ')
  const ranked = foods.flatMap(food => {
    if (food.source === 'ai_estimate') return []
    const normalizedFood = normalizeFoodName(food.name)
    const foodWords = normalizedFood.split(' ')
    const score = normalizedFood === normalizedName
      ? 100
      : nameWords.every(word => foodWords.includes(word))
        ? 80 - (foodWords.length - nameWords.length)
        : foodWords.every(word => nameWords.includes(word))
          ? 70 - (nameWords.length - foodWords.length)
          : 0
    return score > 0 ? [{ food, score }] : []
  }).sort((left, right) => right.score - left.score)
  if (!ranked.length || ranked[0].score === ranked[1]?.score) return null
  return ranked[0].food
}

export function draftFoodCandidates(text: string, foods: CatalogFood[]): FoodTextCandidate[] {
  const amountWords: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5 }
  const segments = text.split(/[,;\n]|\b(?:and|plus)\b/i).map(segment => segment.trim()).filter(Boolean)

  return segments.map((segment, index) => {
    const quantityMatch = segment.match(/\b(\d+(?:\.\d+)?)\b|\b(a|an|one|two|three|four|five)\b/i)
    const unitMatch = segment.match(/\b(bowls?|cups?|pieces?|slices?|servings?|plates?)\b/i)
    const quantity = quantityMatch
      ? Number(quantityMatch[1] ?? amountWords[quantityMatch[2].toLowerCase()])
      : 1
    const foodName = segment
      .replace(quantityMatch?.[0] ?? '', '')
      .replace(unitMatch?.[0] ?? '', '')
      .replace(/^(?:(?:i|we)\s+(?:have|ate|had|want|found)\s+|some\s+)/i, '')
      .trim()
    const match = matchCatalogFoodName(foodName, foods)

    return {
      id: `text-${Date.now()}-${index}`,
      foodId: match?.id ?? null,
      foodName: match?.name ?? foodName,
      quantity: Number.isFinite(quantity) && quantity > 0 ? Math.min(quantity, 100) : 1,
      unit: unitMatch?.[1] ?? 'servings',
      confidence: match ? 0.75 : 0,
      nutritionId: match?.nutrition?.id ?? '',
    }
  })
}

export type FoodProcessingResult =
  | { action: 'calculate_nutrition'; food: CatalogFood; nutrition: FoodNutrition; amount: FoodNutritionAmount }
  | { action: 'choose_serving'; food: CatalogFood; nutritionOptions: FoodNutrition[] }
  | { action: 'find_recipes'; food: CatalogFood }
  | { action: 'scan_nutrition_label'; food: CatalogFood }
  | { action: 'nutrition_unavailable'; food: CatalogFood }
  | { action: 'classification_required'; food: CatalogFood }

export function processMatchedFood(food: CatalogFood, quantity: number, nutritionId?: string): FoodProcessingResult {
  const foodType: FoodType | null = food.food_type
  if (!foodType) return { action: 'classification_required', food }
  if (foodType === 'raw_ingredient') return { action: 'find_recipes', food }

  const nutritionOptions = food.source === 'ai_estimate' ? [] : food.nutritionOptions ?? (food.nutrition ? [food.nutrition] : [])
  const nutrition = nutritionId
    ? nutritionOptions.find(option => option.id === nutritionId) ?? null
    : usableFoodNutrition(food, nutritionOptions)
  if (!nutrition) {
    if (nutritionOptions.length > 1) return { action: 'choose_serving', food, nutritionOptions }
    return foodType === 'packaged'
      ? { action: 'scan_nutrition_label', food }
      : { action: 'nutrition_unavailable', food }
  }

  return {
    action: 'calculate_nutrition',
    food,
    nutrition,
    amount: calculateFoodNutrition(nutrition, quantity),
  }
}

export type RecipeMatch = {
  recipe: Recipe
  matchingIngredients: number
  ingredientCount: number
}

export function matchRecipes(
  recipes: Recipe[],
  ingredients: RecipeIngredient[],
  availableFoodIds: string[],
): RecipeMatch[] {
  const available = new Set(availableFoodIds)
  return recipes.flatMap(recipe => {
    const recipeIngredients = ingredients.filter(ingredient => ingredient.recipe_id === recipe.id)
    const matchingIngredients = recipeIngredients.filter(ingredient => available.has(ingredient.food_id)).length
    return matchingIngredients > 0 ? [{ recipe, matchingIngredients, ingredientCount: recipeIngredients.length }] : []
  }).sort((left, right) => right.matchingIngredients - left.matchingIngredients
    || left.recipe.name.localeCompare(right.recipe.name))
}

export type RecipeNutritionResult =
  | { available: true; total: FoodNutritionAmount; perServing: FoodNutritionAmount }
  | { available: false; reason: string }

function servingSizeInGrams(servingSize: string): number | null {
  const matches = [...servingSize.matchAll(/(\d+(?:\.\d+)?)\s*(kg|g|mg)\b/gi)]
  const match = matches.at(-1)
  if (!match) return null
  const amount = Number(match[1])
  const unit = match[2].toLocaleLowerCase()
  const grams = unit === 'kg' ? amount * 1000 : unit === 'mg' ? amount / 1000 : amount
  return Number.isFinite(grams) && grams > 0 ? grams : null
}

export function calculateRecipeNutrition(
  recipe: Recipe,
  ingredients: RecipeIngredient[],
  foods: CatalogFood[],
): RecipeNutritionResult {
  if (!Number.isInteger(recipe.servings) || recipe.servings <= 0) {
    return { available: false, reason: 'Recipe serving count is unavailable.' }
  }
  const recipeIngredients = ingredients.filter(ingredient => ingredient.recipe_id === recipe.id)
  if (!recipeIngredients.length) return { available: false, reason: 'Recipe ingredients are unavailable.' }

  const total: FoodNutritionAmount = {
    calories: 0,
    protein_g: 0,
    carbs_g: 0,
    fat_g: 0,
    fiber_g: 0,
    micronutrients: {},
  }
  for (const ingredient of recipeIngredients) {
    const food = foods.find(item => item.id === ingredient.food_id)
    const nutrition = food?.nutrition
    const servingGrams = nutrition ? servingSizeInGrams(nutrition.serving_size) : null
    if (!nutrition || !servingGrams) {
      return { available: false, reason: `${food?.name ?? 'An ingredient'} does not have verified nutrition with a gram-based serving.` }
    }
    let amount: FoodNutritionAmount
    try {
      amount = calculateFoodNutrition(nutrition, Number(ingredient.quantity_g) / servingGrams)
    } catch {
      return { available: false, reason: `${food.name} quantity is outside the supported nutrition range.` }
    }
    total.calories += amount.calories
    total.protein_g += amount.protein_g
    total.carbs_g += amount.carbs_g
    total.fat_g += amount.fat_g
    total.fiber_g = total.fiber_g == null || amount.fiber_g == null ? null : total.fiber_g + amount.fiber_g
    for (const [key, value] of Object.entries(amount.micronutrients)) {
      total.micronutrients[key] = (total.micronutrients[key] ?? 0) + value
    }
  }

  const totalNutrition: FoodNutrition = {
    id: `recipe-${recipe.id}`,
    food_id: '',
    calories: total.calories,
    protein_g: total.protein_g,
    carbs_g: total.carbs_g,
    fat_g: total.fat_g,
    fiber_g: total.fiber_g,
    serving_size: 'whole recipe',
    is_default: true,
    micronutrients: total.micronutrients,
    created_at: recipe.created_at,
  }
  return { available: true, total, perServing: calculateFoodNutrition(totalNutrition, 1 / recipe.servings) }
}