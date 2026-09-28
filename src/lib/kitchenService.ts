export type KitchenItemInput = {
  userId: string
  foodId: string | null
  name: string
  quantity: number
  unit: string
}

export function createKitchenItemPayload(input: KitchenItemInput) {
  const name = input.name.trim()
  const unit = input.unit.trim()
  if (!input.userId) throw new Error('A signed-in user is required to save kitchen items.')
  if (!name || name.length > 200) throw new Error('Ingredient name must contain 1 to 200 characters.')
  if (!Number.isFinite(input.quantity) || input.quantity < 0 || input.quantity > 10000) {
    throw new Error('Quantity must be from 0 to 10,000.')
  }
  if (unit.length > 40) throw new Error('Unit must be 40 characters or fewer.')

  return {
    user_id: input.userId,
    food_id: input.foodId,
    name,
    quantity: input.quantity,
    unit: unit || 'servings',
    updated_at: new Date().toISOString(),
  }
}