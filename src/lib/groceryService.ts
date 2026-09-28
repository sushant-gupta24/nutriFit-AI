export type GroceryDraft = { name: string; quantity: string; selected: boolean; available: boolean }

export function validateGroceryItem(name: string, quantity: string) {
  if (!name.trim() || name.trim().length > 200) return 'Item name must contain 1 to 200 characters.'
  if (quantity.length > 100) return 'Quantity must be 100 characters or fewer.'
  return null
}

export function buildGroceryReview(
  ingredients: { name: string; quantity: string }[],
  pantryNames: string[],
): GroceryDraft[] {
  const normalizedPantry = new Set(pantryNames.map(name => name.trim().toLocaleLowerCase()))
  return ingredients.map(item => {
    const available = normalizedPantry.has(item.name.trim().toLocaleLowerCase())
    return { ...item, selected: !available, available }
  })
}

export function selectGroceryDrafts(drafts: GroceryDraft[]) {
  return drafts.filter(draft => draft.selected && !draft.available)
    .map(({ name, quantity }) => ({ name: name.trim(), quantity: quantity.trim() || null }))
}