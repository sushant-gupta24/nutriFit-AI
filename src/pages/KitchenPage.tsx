import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { ChefHat, Plus, Search, Trash2, WandSparkles } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/useAuth'
import { supabase } from '../lib/supabase'
import { searchCatalogFoods, usableFoodNutrition, type CatalogFood } from '../lib/foodService'
import { createKitchenItemPayload } from '../lib/kitchenService'
import { recommendKitchenMeals, replaceFood, type MealRecommendation, type RecommendationKitchenItem, type RecommendationTargets } from '../lib/recommendationService'
import type { DietType, Food, FoodNutrition, FitnessGoal, Profile } from '../types/database'
import { calculateNutritionTargets, hasNutritionTargetsChanged, saveNutritionTargetsForProfile, type NutritionTargets } from '../lib/nutritionService'

type KitchenRecord = RecommendationKitchenItem & {
  id: string
  unit: string
  expires_on: string | null
}

type ProfileForRecommendations = {
  diet_type: DietType | null
  fitness_goal: FitnessGoal | null
  allergies: string[]
}

export function KitchenPage() {
  const { user } = useAuth()
  const [foods, setFoods] = useState<CatalogFood[]>([])
  const [items, setItems] = useState<KitchenRecord[]>([])
  const [profile, setProfile] = useState<ProfileForRecommendations>({ diet_type: null, fitness_goal: null, allergies: [] })
  const [targets, setTargets] = useState<NutritionTargets | null>(null)
  const [intake, setIntake] = useState({ calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0 })
  const [recentFoodIds, setRecentFoodIds] = useState<string[]>([])
  const [search, setSearch] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [unit, setUnit] = useState('servings')
  const [editing, setEditing] = useState<KitchenRecord | null>(null)
  const [selectedCatalogId, setSelectedCatalogId] = useState<string | null>(null)
  const [recommendations, setRecommendations] = useState<MealRecommendation[]>([])
  const [replacements, setReplacements] = useState<Record<string, { food: CatalogFood; why: string }[]>>({})
  const [expandedWhy, setExpandedWhy] = useState<string | null>(null)
  const [loading, setLoading] = useState(Boolean(supabase))
  const [error, setError] = useState(supabase ? '' : 'Connect Supabase to manage your kitchen and generate meal ideas.')
  const [notice, setNotice] = useState('')

  const loadData = useCallback(async () => {
    if (!supabase || !user) {
      return
    }
    setLoading(true)
    setError('')
    const [foodResult, nutritionResult, kitchenResult, profileResult, preferenceResult, historyResult] = await Promise.all([
      supabase.from('foods').select('*').order('name'),
      supabase.from('food_nutrition').select('*'),
      supabase.from('kitchen_items').select('*').order('name'),
      supabase.from('profiles').select('*').eq('id', user.id).maybeSingle(),
      supabase.from('user_preferences').select('preference_value').eq('user_id', user.id).eq('preference_key', 'nutrition_targets').maybeSingle(),
      supabase.from('food_logs').select('food_id, servings, logged_at').gte('logged_at', new Date(Date.now() - 30 * 86400000).toISOString()).order('logged_at', { ascending: false }).limit(100),
    ])
    if (foodResult.error || nutritionResult.error || kitchenResult.error) {
      setError('Kitchen data could not be loaded. Check Supabase schema and access policies.')
      setLoading(false)
      return
    }
    const foodRows = (foodResult.data ?? []) as Food[]
    const nutritionRows = (nutritionResult.data ?? []) as FoodNutrition[]
    const catalog = foodRows.map(food => {
      const options = food.source === 'ai_estimate' ? [] : nutritionRows.filter(row => row.food_id === food.id)
      return { ...food, nutrition: usableFoodNutrition(food, options), nutritionOptions: options }
    })
    const kitchen = (kitchenResult.data ?? []) as KitchenRecord[]
    const currentProfile = (profileResult.data as Profile | null)
    const savedTarget = preferenceResult.data?.preference_value as (NutritionTargets & { source_profile?: Record<string, unknown> }) | null
    let preference: NutritionTargets | null = savedTarget
    const profileReady = Boolean(currentProfile?.age && currentProfile.gender && currentProfile.height_cm && currentProfile.weight_kg && currentProfile.activity_level && currentProfile.fitness_goal)
    if (profileReady && currentProfile && (!savedTarget || hasNutritionTargetsChanged(currentProfile, savedTarget))) {
      try {
        preference = calculateNutritionTargets({
          age: Number(currentProfile.age),
          gender: currentProfile.gender ?? 'prefer_not_to_say',
          height_cm: Number(currentProfile.height_cm),
          weight_kg: Number(currentProfile.weight_kg),
          activity_level: currentProfile.activity_level ?? 'moderately_active',
          fitness_goal: currentProfile.fitness_goal ?? 'maintain_weight',
          diet_type: currentProfile.diet_type,
          allergies: currentProfile.allergies,
          dietary_restrictions: currentProfile.dietary_restrictions,
        })
        await saveNutritionTargetsForProfile(supabase, user.id, currentProfile, preference)
      } catch {
        setError('Your changed profile could not be synced to nutrition targets yet. Recommendations may use the previously saved target.')
      }
    }
    setFoods(catalog)
    setItems(kitchen)
    setTargets(preference)
    setProfile({
      diet_type: currentProfile?.diet_type ?? null,
      fitness_goal: currentProfile?.fitness_goal ?? null,
      allergies: currentProfile?.allergies ?? [],
    })
    setRecentFoodIds(((historyResult.data ?? []) as { food_id: string | null }[]).flatMap(log => log.food_id ? [log.food_id] : []))
    setLoading(false)
  }, [user])

  useEffect(() => {
    if (!supabase || !user) return
    const timer = window.setTimeout(() => { void loadData() }, 0)
    return () => window.clearTimeout(timer)
  }, [loadData, user])

  const matches = useMemo(() => searchCatalogFoods(foods, search).slice(0, 8), [foods, search])
  const selectedFood = foods.find(food => food.id === (selectedCatalogId ?? editing?.food_id ?? ''))

  async function saveKitchenItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (!supabase || !user) return
    const amount = Number(quantity)
    const food = foods.find(candidate => candidate.id === (selectedCatalogId ?? editing?.food_id ?? ''))
    const name = food?.name ?? search.trim()
    let payload: ReturnType<typeof createKitchenItemPayload>
    try {
      payload = createKitchenItemPayload({ userId: user.id, foodId: food?.id ?? null, name, quantity: amount, unit })
    } catch (caughtError) {
      return setError(caughtError instanceof Error ? caughtError.message : 'Kitchen item details are invalid.')
    }
    const result = editing
      ? await supabase.from('kitchen_items').update(payload).eq('id', editing.id)
      : await supabase.from('kitchen_items').insert(payload)
    if (result.error) return setError(result.error.message || 'Kitchen item could not be saved.')
    setNotice(editing ? 'Kitchen item updated.' : 'Added to My Kitchen.')
    setEditing(null)
    setSelectedCatalogId(null)
    setSearch('')
    setQuantity('1')
    setUnit('servings')
    setLoading(true)
    await loadData()
  }

  function editItem(item: KitchenRecord) {
    setEditing(item)
    setSelectedCatalogId(item.food_id)
    setSearch(item.name)
    setQuantity(String(item.quantity ?? 0))
    setUnit(item.unit)
  }

  async function removeItem(id: string) {
    if (!supabase) return
    const { error: deleteError } = await supabase.from('kitchen_items').delete().eq('id', id)
    if (deleteError) setError(deleteError.message || 'Kitchen item could not be removed.')
    else {
      setItems(current => current.filter(item => item.id !== id))
      setNotice('Removed from My Kitchen.')
    }
  }

  async function generateRecommendations() {
    if (!supabase || !user) return
    setError('')
    const start = new Date()
    start.setHours(0, 0, 0, 0)
    const end = new Date(start)
    end.setDate(end.getDate() + 1)
    const logsResult = await supabase.from('food_logs').select('food_id, nutrition_id, servings').gte('logged_at', start.toISOString()).lt('logged_at', end.toISOString()).not('food_id', 'is', null)
    if (logsResult.error) {
      setError('Today’s intake could not be loaded, so recommendations cannot use current progress.')
      return
    }

    let current = { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0 }
    const trustedFoodIds = new Set(foods.filter(food => food.source !== 'ai_estimate').map(food => food.id))
    const ids = [...new Set(((logsResult.data ?? []) as { food_id: string | null }[]).flatMap(log => log.food_id && trustedFoodIds.has(log.food_id) ? [log.food_id] : []))]
    if (ids.length) {
      const nutritionResult = await supabase.from('food_nutrition').select('id, food_id, calories, protein_g, carbs_g, fat_g, fiber_g').in('food_id', ids)
      if (nutritionResult.error) return setError('Today’s nutrition could not be calculated from the catalog.')
      const nutritionRows = (nutritionResult.data ?? []) as { id: string; food_id: string; calories: number; protein_g: number; carbs_g: number; fat_g: number; fiber_g: number | null }[]
      const nutritionById = new Map(nutritionRows.map(row => [row.id, row]))
      const nutritionOptionsByFoodId = new Map<string, (typeof nutritionRows)>()
      for (const row of nutritionRows) {
        nutritionOptionsByFoodId.set(row.food_id, [...(nutritionOptionsByFoodId.get(row.food_id) ?? []), row])
      }
      const nutritionByFoodId = new Map([...nutritionOptionsByFoodId].flatMap(([foodId, options]) => options.length === 1 ? [[foodId, options[0]] as const] : []))
      current = ((logsResult.data ?? []) as { food_id: string | null; nutrition_id: string | null; servings: number }[]).reduce((total, log) => {
        const values = log.nutrition_id ? nutritionById.get(log.nutrition_id) : log.food_id ? nutritionByFoodId.get(log.food_id) : null
        if (!values || !log.food_id || !trustedFoodIds.has(log.food_id)) return total
        total.calories += Number(values.calories) * Number(log.servings)
        total.protein_g += Number(values.protein_g) * Number(log.servings)
        total.carbs_g += Number(values.carbs_g) * Number(log.servings)
        total.fat_g += Number(values.fat_g) * Number(log.servings)
        total.fiber_g += Number(values.fiber_g ?? 0) * Number(log.servings)
        return total
      }, current)
    }
    setIntake(current)
    const targetValues: RecommendationTargets | null = targets ? {
      calories: targets.calories,
      protein_g: targets.protein_g,
      carbs_g: targets.carbs_g,
      fat_g: targets.fat_g,
      fiber_g: targets.fiber_g,
    } : null
    const suggestions = recommendKitchenMeals({ foods, kitchenItems: items, profile, targets: targetValues, intake: current, recentFoodIds })
    setRecommendations(suggestions)
    setReplacements({})
    if (!suggestions.length) setNotice('No eligible combination found. Check catalog data, kitchen availability, diet tags, and allergen completeness.')
  }

  function showReplacements(recommendation: MealRecommendation) {
    const next = { ...replacements }
    for (const food of recommendation.foods) {
      next[`${recommendation.id}-${food.id}`] = replaceFood({ unavailable: food, foods, kitchenItems: items, profile })
    }
    setReplacements(next)
  }

  return <div className="kitchen-page">
    <header className="module-heading"><div><span className="eyebrow"><ChefHat size={14} /> MY KITCHEN</span><h1>What’s on hand?</h1><p>Keep your available ingredients current for practical meal ideas.</p></div></header>
    {error && <div className="alert alert-error" role="alert">{error}</div>}
    {notice && <div className="alert alert-success" role="status">{notice}</div>}
    <section className="kitchen-layout">
      <div className="kitchen-panel">
        <div className="panel-heading"><span className="panel-icon"><Plus size={18} /></span><div><h2>{editing ? 'Edit ingredient' : 'Add an ingredient'}</h2><p>Catalog-linked entries can be used in nutrition-aware ideas.</p></div></div>
        <form className="kitchen-form" onSubmit={saveKitchenItem}>
          <label className="field-label">Search catalog or type an ingredient<div className="food-search"><Search size={16} /><input value={search} onChange={event => { setSearch(event.target.value); setSelectedCatalogId('') }} placeholder="e.g. rice, lentils, paneer" /></div></label>
          {!editing && search.trim() && !selectedCatalogId && <div className="food-results">{matches.map(food => <button className="food-result" type="button" key={food.id} onClick={() => { setSelectedCatalogId(food.id); setSearch(food.name) }}><span><strong>{food.name}</strong><small>{food.category ?? 'Catalog food'}</small></span><span>{food.nutrition ? `${food.nutrition.calories} kcal` : 'No nutrition'}</span></button>)}{matches.length === 0 && <p className="empty-state">No catalog matches. You can still add a name, but it won’t be used in nutrition calculations.</p>}</div>}
          {(editing?.food_id || selectedCatalogId) && <p className="selected-food-hint">Selected catalog food: {selectedFood?.name ?? editing?.name}</p>}
          <div className="food-form-row"><label className="field-label">Available quantity<input type="number" min="0" max="10000" step="0.1" value={quantity} onChange={event => setQuantity(event.target.value)} /></label><label className="field-label">Unit<input value={unit} maxLength={40} onChange={event => setUnit(event.target.value)} placeholder="servings, g, cups" /></label></div>
          <div className="food-form-actions"><button type="submit" className="button button-primary">{editing?.id ? 'Save changes' : 'Add to kitchen'}</button>{editing?.id && <button type="button" className="button button-secondary" onClick={() => { setEditing(null); setSearch('') }}>Cancel</button>}</div>
        </form>
        <div className="kitchen-items"><h3>Available ingredients <span>{items.length}</span></h3>{loading ? <p className="empty-state">Loading your kitchen…</p> : items.length === 0 ? <p className="empty-state">Your kitchen is empty. Add foods you currently have.</p> : items.map(item => <div className="kitchen-item-row" key={item.id}><div><strong>{item.name}</strong><small>{item.quantity ?? 'Quantity not set'} {item.unit}{item.food_id && !foods.find(food => food.id === item.food_id)?.nutrition ? ' · nutrition unavailable' : ''}</small></div><div className="kitchen-item-actions"><button type="button" className="icon-button" aria-label={`Edit ${item.name}`} onClick={() => editItem(item)}>Edit</button><button type="button" className="icon-button danger-icon" aria-label={`Remove ${item.name}`} onClick={() => void removeItem(item.id)}><Trash2 size={15} /></button></div></div>)}</div>
      </div>

      <div className="kitchen-panel meal-ideas-panel">
        <div className="panel-heading"><span className="panel-icon panel-icon-warm"><WandSparkles size={18} /></span><div><h2>What can I cook?</h2><p>Rule-based ideas using verified catalog foods in your kitchen.</p></div></div>
        {(!targets || !profile.fitness_goal) && <div className="alert alert-warning">Complete your nutrition test and profile goals for target-aware meal ranking. Allergy and diet filters still apply.</div>}
        <button type="button" className="button button-primary" onClick={() => void generateRecommendations()} disabled={loading}><WandSparkles size={15} /> Generate meal ideas</button>
        {recommendations.length === 0 && <div className="recommendation-empty"><ChefHat size={22} /><p>Meal ideas appear here after generation.</p><small>Foods without nutrition records are excluded from calculated recommendations.</small></div>}
        <div className="recommendation-list">{recommendations.map(recommendation => <article className="recommendation-card" key={recommendation.id}><div className="recommendation-title"><h3>{recommendation.name}</h3><span>Rule-based</span></div><div className="recommendation-ingredients">{recommendation.foods.map((food, index) => <span key={food.id}>{food.name} · {recommendation.quantities[index]} × {food.nutrition?.serving_size}</span>)}</div><div className="recommendation-macros"><span>{recommendation.nutrition.calories.toFixed(0)} kcal</span><span>{recommendation.nutrition.protein_g.toFixed(1)}g protein</span><span>{recommendation.nutrition.carbs_g.toFixed(1)}g carbs</span><span>{recommendation.nutrition.fat_g.toFixed(1)}g fat</span><span>{recommendation.nutrition.fiber_g.toFixed(1)}g fibre</span></div><div className="recommendation-actions"><button type="button" className="text-button" onClick={() => setExpandedWhy(expandedWhy === recommendation.id ? null : recommendation.id)}>{expandedWhy === recommendation.id ? 'Hide why' : 'Why?'}</button><button type="button" className="text-button" onClick={() => showReplacements(recommendation)}>Replace it</button><Link className="text-button" to="/app/grocery" state={{ mealName: recommendation.name, ingredients: recommendation.foods.map((food, index) => ({ name: food.name, quantity: `${recommendation.quantities[index]} × ${food.nutrition?.serving_size ?? 'serving'}` })) }}>Review groceries</Link></div>{expandedWhy === recommendation.id && <p className="recommendation-why">{recommendation.why} Values are calculated only from catalog serving data, scaled to the suggested quantities.</p>}{recommendation.foods.map(food => <div className="replacement-list" key={`${recommendation.id}-${food.id}`}>{(replacements[`${recommendation.id}-${food.id}`] ?? []).map(replacement => <div key={replacement.food.id}><strong>Instead of {food.name}: {replacement.food.name}</strong><small>{replacement.why}</small></div>)}</div>)}</article>)}</div>
        {recommendations.length > 0 && <p className="personalization-note">Ranking considers today’s remaining targets and recent food IDs; recent repeats are down-ranked. Today: {intake.calories.toFixed(0)} kcal and {intake.protein_g.toFixed(1)} g protein logged.</p>}
      </div>
    </section>
  </div>
}