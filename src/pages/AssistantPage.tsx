import { useEffect, useState, type FormEvent } from 'react'
import { ArrowUp, Bot, UserRound } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/useAuth'
import { usableFoodNutrition, type CatalogFood } from '../lib/foodService'
import { buildLocalAssistantReply, type AssistantNutritionContext } from '../lib/assistantService'
import { recommendKitchenMeals, replaceFood } from '../lib/recommendationService'
import { supabase } from '../lib/supabase'
import type { DietType, Food, FoodNutrition, FitnessGoal, Profile } from '../types/database'
import { calculateNutritionTargets, hasNutritionTargetsChanged, saveNutritionTargetsForProfile, type NutritionTargets } from '../lib/nutritionService'

type Message = { role: 'assistant' | 'user'; content: string; source?: string }

const prompts = [
  'What should I eat for dinner?',
  'I have dal and rice. What can I make?',
  'How much protein have I consumed?',
  'What can replace paneer?',
]

export function AssistantPage() {
  const { user } = useAuth()
  const [context, setContext] = useState<AssistantNutritionContext>({ caloriesConsumed: 0, caloriesTarget: null, proteinConsumed: 0, proteinTarget: null, kitchenItems: [] })
  const [messages, setMessages] = useState<Message[]>([{ role: 'assistant', content: 'Ask about your food log, kitchen, or nutrition plan. I use your saved data when available and distinguish structured data from AI-generated explanations.' }])
  const [question, setQuestion] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    let active = true
    async function loadContext() {
      if (!supabase || !user) return
      const start = new Date()
      start.setHours(0, 0, 0, 0)
      const end = new Date(start)
      end.setDate(end.getDate() + 1)
      const [logsResult, kitchensResult, targetResult, profileResult, foodResult, nutritionResult] = await Promise.all([
        supabase.from('food_logs').select('food_id, nutrition_id, label_nutrition, servings').gte('logged_at', start.toISOString()).lt('logged_at', end.toISOString()),
        supabase.from('kitchen_items').select('name, quantity, unit, food_id').order('name'),
        supabase.from('user_preferences').select('preference_value').eq('user_id', user.id).eq('preference_key', 'nutrition_targets').maybeSingle(),
        supabase.from('profiles').select('*').eq('id', user.id).maybeSingle(),
        supabase.from('foods').select('*').order('name'),
        supabase.from('food_nutrition').select('*'),
      ])
      if (!active) return
      const foodLogs = (logsResult.data ?? []) as { food_id: string | null; nutrition_id: string | null; label_nutrition: { calories: number; protein_g: number; carbs_g: number; fat_g: number; fiber_g: number | null } | null; servings: number }[]
      const foodRows = (foodResult.data ?? []) as Food[]
      const nutritionRows = (nutritionResult.data ?? []) as FoodNutrition[]
      const nutritionOptionsByFood = new Map<string, FoodNutrition[]>()
      for (const row of nutritionRows) nutritionOptionsByFood.set(row.food_id, [...(nutritionOptionsByFood.get(row.food_id) ?? []), row])
      const nutritionById = new Map(nutritionRows.map(row => [row.id, row]))
      const foods: CatalogFood[] = foodRows.map(food => {
        const options = nutritionOptionsByFood.get(food.id) ?? []
        return { ...food, nutrition: usableFoodNutrition(food, options), nutritionOptions: options }
      })
      const foodsById = new Map(foods.map(food => [food.id, food]))
      let caloriesConsumed = 0
      let proteinConsumed = 0
      const intake = { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0 }
      for (const log of foodLogs) {
        if (log.label_nutrition) {
          const servings = Number(log.servings)
          caloriesConsumed += log.label_nutrition.calories * servings
          proteinConsumed += log.label_nutrition.protein_g * servings
          for (const nutrient of ['calories', 'protein_g', 'carbs_g', 'fat_g'] as const) intake[nutrient] += log.label_nutrition[nutrient] * servings
          intake.fiber_g += (log.label_nutrition.fiber_g ?? 0) * servings
          continue
        }
        const food = log.food_id ? foodsById.get(log.food_id) : undefined
        if (!food || food.source === 'ai_estimate') continue
        const legacyOptions = food.nutritionOptions ?? []
        const nutrition = log.nutrition_id
          ? nutritionById.get(log.nutrition_id)
          : legacyOptions.length === 1 ? legacyOptions[0] : undefined
        if (!nutrition || nutrition.food_id !== food.id) continue
        const servings = Number(log.servings)
        caloriesConsumed += Number(nutrition.calories) * servings
        proteinConsumed += Number(nutrition.protein_g) * servings
        intake.calories += Number(nutrition.calories) * servings
        intake.protein_g += Number(nutrition.protein_g) * servings
        intake.carbs_g += Number(nutrition.carbs_g) * servings
        intake.fat_g += Number(nutrition.fat_g) * servings
        intake.fiber_g += Number(nutrition.fiber_g ?? 0) * servings
      }
      const userProfile = profileResult.data as Profile | null
      const savedTargets = targetResult.data?.preference_value as (NutritionTargets & { source_profile?: Record<string, unknown> }) | null
      let currentTargets: NutritionTargets | null = savedTargets
      const profileReady = Boolean(userProfile?.age && userProfile.gender && userProfile.height_cm && userProfile.weight_kg && userProfile.activity_level && userProfile.fitness_goal)
      if (profileReady && userProfile && (!savedTargets || hasNutritionTargetsChanged(userProfile, savedTargets))) {
        currentTargets = calculateNutritionTargets({
          age: Number(userProfile.age),
          gender: userProfile.gender ?? 'prefer_not_to_say',
          height_cm: Number(userProfile.height_cm),
          weight_kg: Number(userProfile.weight_kg),
          activity_level: userProfile.activity_level ?? 'moderately_active',
          fitness_goal: userProfile.fitness_goal ?? 'maintain_weight',
          diet_type: userProfile.diet_type,
          allergies: userProfile.allergies,
          dietary_restrictions: userProfile.dietary_restrictions,
        })
        await saveNutritionTargetsForProfile(supabase, user.id, userProfile, currentTargets)
      }
      const dietProfile = {
        diet_type: (userProfile?.diet_type ?? null) as DietType | null,
        fitness_goal: (userProfile?.fitness_goal ?? null) as FitnessGoal | null,
        allergies: userProfile?.allergies ?? [],
      }
      const kitchenItems = (kitchensResult.data ?? []) as { name: string; quantity: number | null; unit: string; food_id: string | null }[]
      const recommendationTargets = currentTargets ? {
        calories: currentTargets.calories,
        protein_g: currentTargets.protein_g,
        carbs_g: currentTargets.carbs_g,
        fat_g: currentTargets.fat_g,
        fiber_g: currentTargets.fiber_g,
      } : null
      const recommendations = recommendKitchenMeals({
        foods,
        kitchenItems,
        profile: dietProfile,
        targets: recommendationTargets,
        intake,
      })
      const replacements = Object.fromEntries(foods.map(food => [food.name.toLocaleLowerCase(), replaceFood({
        unavailable: food,
        foods,
        kitchenItems,
        profile: dietProfile,
        limit: 3,
      }).map(item => ({ name: item.food.name, why: item.why }))]))
      setContext({
        caloriesConsumed,
        caloriesTarget: typeof currentTargets?.calories === 'number' ? currentTargets.calories : null,
        proteinConsumed,
        proteinTarget: typeof currentTargets?.protein_g === 'number' ? currentTargets.protein_g : null,
        kitchenItems: kitchenItems.filter(item => item.quantity == null || item.quantity > 0).map(item => item.name),
        mealIdeas: recommendations.map(item => ({ name: item.name, why: item.why })),
        replacements,
      })
    }
    void loadContext()
    return () => { active = false }
  }, [user])

  async function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const text = question.trim()
    if (!text || loading) return
    setQuestion('')
    setMessages(current => [...current, { role: 'user', content: text }])
    setLoading(true)

    let answer: Message
    const usesRuleEngine = /replace|substitut|cook|dinner|meal|what should i eat|what can i make|why.*recommend/i.test(text)
    if (usesRuleEngine) {
      const local = buildLocalAssistantReply(text, context)
      answer = { role: 'assistant', content: local.answer, source: 'Rule-based · structured profile, kitchen, and catalog data' }
    } else if (supabase) {
      const { data, error } = await supabase.functions.invoke('nutrifit-assistant', { body: { task: 'answer', question: text } })
      if (!error && typeof data?.answer === 'string') {
        answer = { role: 'assistant', content: data.answer, source: 'AI-assisted · structured Supabase context' }
      } else {
        const local = buildLocalAssistantReply(text, context)
        answer = { role: 'assistant', content: local.answer, source: local.source === 'structured-data' ? 'Structured data · local rule' : 'AI unavailable' }
      }
    } else {
      const local = buildLocalAssistantReply(text, context)
      answer = { role: 'assistant', content: local.answer, source: local.source === 'structured-data' ? 'Structured data · local rule' : 'AI unavailable' }
    }

    setMessages(current => [...current, answer])
    setLoading(false)
  }

  return <div className="assistant-page">
    <header className="module-heading"><div><span className="eyebrow"><Bot size={14} /> NUTRITION ASSISTANT</span><h1>Ask about your day</h1><p>Nutrition facts come from your catalog-backed records. AI is used only for language and explanations.</p></div></header>
    <div className="assistant-layout">
      <section className="assistant-chat">
        <div className="assistant-messages" aria-live="polite">{messages.map((message, index) => <article className={`assistant-message ${message.role}`} key={`${message.role}-${index}`}><span className="message-icon">{message.role === 'assistant' ? <Bot size={16} /> : <UserRound size={16} />}</span><div><p>{message.content}</p>{message.source && <small>{message.source}</small>}</div></article>)}{loading && <div className="assistant-message assistant"><span className="message-icon"><Bot size={16} /></span><div><p>Checking your saved data…</p></div></div>}</div>
        <form className="assistant-input" onSubmit={ask}><label className="sr-only" htmlFor="assistant-question">Ask a question</label><input id="assistant-question" value={question} onChange={event => setQuestion(event.target.value)} placeholder="Ask a question about food or your plan" maxLength={1000} /><button className="button button-primary" type="submit" aria-label="Send question" disabled={loading || !question.trim()}><ArrowUp size={17} /></button></form>
      </section>
      <aside className="assistant-side"><span className="eyebrow">TRY ASKING</span>{prompts.map(prompt => <button className="assistant-prompt" key={prompt} type="button" onClick={() => setQuestion(prompt)}>{prompt}</button>)}<div className="assistant-data-note"><strong>Current data</strong><p>{Math.round(context.caloriesConsumed)} kcal and {Math.round(context.proteinConsumed)} g protein logged today.</p><p>{context.kitchenItems.length} kitchen item{context.kitchenItems.length === 1 ? '' : 's'} currently available.</p><Link to="/app/kitchen">Open My Kitchen</Link></div></aside>
    </div>
  </div>
}