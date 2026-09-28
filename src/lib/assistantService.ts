export type AssistantNutritionContext = {
  caloriesConsumed: number
  caloriesTarget: number | null
  proteinConsumed: number
  proteinTarget: number | null
  kitchenItems: string[]
  mealIdeas?: { name: string; why: string }[]
  replacements?: Record<string, { name: string; why: string }[]>
}

export type AssistantReply = {
  answer: string
  source: 'structured-data' | 'unavailable'
}

export function buildLocalAssistantReply(question: string, context: AssistantNutritionContext): AssistantReply {
  const normalized = question.toLocaleLowerCase()

  if (/replace|substitut/.test(normalized)) {
    const matchedFood = Object.keys(context.replacements ?? {}).find(name => normalized.includes(name.toLocaleLowerCase()))
    const options = matchedFood ? context.replacements?.[matchedFood] ?? [] : []
    return options.length
      ? { answer: `Available alternatives for ${matchedFood}: ${options.map(option => `${option.name} (${option.why})`).join(' ')}`, source: 'structured-data' }
      : { answer: 'I could not find a verified, available catalog replacement for that food. Check My Kitchen and the food catalog; I will not invent a substitute or its nutrition.', source: 'structured-data' }
  }

  if (/why.*recommend/.test(normalized) && context.mealIdeas?.length) {
    return { answer: context.mealIdeas[0].why, source: 'structured-data' }
  }

  if (/cook|dinner|meal|what should i eat|what can i make/.test(normalized) && context.mealIdeas?.length) {
    return { answer: `A rule-based idea from your available, eligible foods: ${context.mealIdeas.slice(0, 3).map(idea => `${idea.name}. ${idea.why}`).join(' ')}`, source: 'structured-data' }
  }

  if (/protein|calorie|intake|consumed|eaten/.test(normalized)) {
    const calories = context.caloriesTarget == null
      ? `${Math.round(context.caloriesConsumed)} kcal recorded today; no nutrition target is saved.`
      : `${Math.round(context.caloriesConsumed)} of ${context.caloriesTarget} kcal recorded today.`
    const protein = context.proteinTarget == null
      ? `${Math.round(context.proteinConsumed)} g protein recorded; no protein target is saved.`
      : `${Math.round(context.proteinConsumed)} of ${context.proteinTarget} g protein recorded today.`
    return { answer: `${calories} ${protein} These totals use available catalog records only.`, source: 'structured-data' }
  }

  if (/kitchen|cook|dinner|meal|available/.test(normalized)) {
    if (context.kitchenItems.length === 0) {
      return { answer: 'Your kitchen list is empty, so I cannot suggest a meal from available ingredients yet. Add current ingredients in My Kitchen.', source: 'structured-data' }
    }
    return { answer: `Your kitchen currently lists: ${context.kitchenItems.join(', ')}. Open What Can I Cook? to generate nutrition-aware combinations from foods with verified catalog values.`, source: 'structured-data' }
  }

  return {
    answer: 'The AI assistant is not configured yet. Set up the nutrifit-assistant Supabase Edge Function and its server-side model key. No API key belongs in browser settings.',
    source: 'unavailable',
  }
}