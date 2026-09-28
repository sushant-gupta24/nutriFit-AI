import type { CatalogFood } from './foodService'

export type FoodRecognitionCandidate = {
  id: string
  foodId: string | null
  foodName: string
  confidence: number | null
  quantity: number
  unit: string
  nutritionId: string
}

const allowedImageTypes = ['image/jpeg', 'image/png', 'image/webp']
const maximumImageBytes = 4 * 1024 * 1024

export function validateFoodImage(file: { type: string; size: number } | null | undefined): string | null {
  if (!file) return 'Choose an image first.'
  if (!allowedImageTypes.includes(file.type)) return 'Use a JPEG, PNG, or WebP image.'
  if (!Number.isFinite(file.size) || file.size <= 0 || file.size > maximumImageBytes) return 'Image must be 4 MB or smaller.'
  return null
}

export function mapRecognitionCandidates(
  items: unknown,
  foods: CatalogFood[],
): FoodRecognitionCandidate[] {
  if (!Array.isArray(items)) return []
  return items.flatMap((item, index) => {
    if (!item || typeof item !== 'object') return []
    const candidate = item as Record<string, unknown>
    const suppliedId = typeof candidate.food_id === 'string' ? candidate.food_id : null
    const suppliedName = typeof candidate.name === 'string' ? candidate.name.trim() : ''
    const food = foods.find(entry => entry.id === suppliedId)
      ?? foods.find(entry => entry.name.toLocaleLowerCase() === suppliedName.toLocaleLowerCase())
    const quantity = Number(candidate.quantity)
    const confidence = Number(candidate.confidence)
    const nutrition = food?.nutrition
    return [{
      id: `scan-${Date.now()}-${index}`,
      foodId: food?.id ?? null,
      foodName: food?.name ?? suppliedName,
      confidence: Number.isFinite(confidence) ? Math.max(0, Math.min(confidence, 1)) : null,
      quantity: Number.isFinite(quantity) && quantity > 0 ? Math.min(quantity, 100) : 1,
      unit: typeof candidate.unit === 'string' ? candidate.unit.slice(0, 40) : 'servings',
      nutritionId: nutrition?.id ?? '',
    }]
  })
}

export function updateRecognitionCandidate(
  candidates: FoodRecognitionCandidate[],
  id: string,
  update: Partial<FoodRecognitionCandidate>,
) {
  return candidates.map(candidate => candidate.id === id ? { ...candidate, ...update } : candidate)
}

export function validateRecognitionConfirmation(candidates: FoodRecognitionCandidate[]): string | null {
  if (candidates.length === 0) return 'Add or recognize at least one food.'
  if (candidates.some(candidate => !candidate.foodId || !candidate.nutritionId)) return 'Choose a catalog food and serving for every detected item.'
  if (candidates.some(candidate => !Number.isFinite(candidate.quantity) || candidate.quantity <= 0 || candidate.quantity > 100)) {
    return 'Each quantity must be greater than 0 and no more than 100 servings.'
  }
  return null
}