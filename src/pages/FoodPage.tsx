import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Check, Mic, Pencil, Plus, Search, Sparkles, Trash2, Utensils } from 'lucide-react'
import { useAuth } from '../auth/useAuth'
import { FoodScanPanel } from '../components/FoodScanPanel'
import { calculateFoodNutrition, createFoodLogPayload, draftFoodCandidates, searchCatalogFoods, usableFoodNutrition, validateFoodLogInput, type CatalogFood, type FoodTextCandidate } from '../lib/foodService'
import { supabase } from '../lib/supabase'
import { getSpeechRecognitionConstructor, type SpeechRecognitionLike } from '../lib/voiceInput'
import type { Food, FoodNutrition, MealType } from '../types/database'

type FoodLogWithCatalog = {
  id: string
  food_id: string | null
  meal_type: MealType | 'other' | null
  servings: number
  logged_at: string
  notes: string | null
  nutrition_id: string | null
  food: CatalogFood | null
}

const mealOptions: { value: MealType; label: string }[] = [
  { value: 'breakfast', label: 'Breakfast' },
  { value: 'lunch', label: 'Lunch' },
  { value: 'snack', label: 'Snack' },
  { value: 'dinner', label: 'Dinner' },
]

export function FoodPage() {
  const { user } = useAuth()
  const [foods, setFoods] = useState<CatalogFood[]>([])
  const [logs, setLogs] = useState<FoodLogWithCatalog[]>([])
  const [query, setQuery] = useState('')
  const [selectedFood, setSelectedFood] = useState<CatalogFood | null>(null)
  const [selectedNutritionId, setSelectedNutritionId] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [meal, setMeal] = useState<MealType>('breakfast')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [naturalText, setNaturalText] = useState('')
  const [candidates, setCandidates] = useState<FoodTextCandidate[]>([])
  const [parserMessage, setParserMessage] = useState('')
  const [parsing, setParsing] = useState(false)
  const [voiceError, setVoiceError] = useState('')
  const [voiceListening, setVoiceListening] = useState(false)
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const [loading, setLoading] = useState(Boolean(supabase))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(supabase ? '' : 'Connect Supabase to search the food catalog and manage food logs.')
  const [notice, setNotice] = useState('')

  const loadData = useCallback(async () => {
    if (!supabase || !user) {
      return
    }

    setLoading(true)
    setError('')
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const tomorrow = new Date(today)
    tomorrow.setDate(tomorrow.getDate() + 1)
    const [foodsResult, nutritionResult, logsResult] = await Promise.all([
      supabase.from('foods').select('*').order('name'),
      supabase.from('food_nutrition').select('*'),
      supabase.from('food_logs').select('id, food_id, nutrition_id, meal_type, servings, logged_at, notes').gte('logged_at', today.toISOString()).lt('logged_at', tomorrow.toISOString()).order('logged_at', { ascending: false }),
    ])

    if (foodsResult.error || nutritionResult.error || logsResult.error) {
      setError('Food data could not be loaded. Check your Supabase schema, catalog access, and connection.')
      setLoading(false)
      return
    }

    const foodRows = (foodsResult.data ?? []) as Food[]
    const nutritionRows = (nutritionResult.data ?? []) as FoodNutrition[]
    const catalog = foodRows.map(food => {
      const options = food.source === 'ai_estimate' ? [] : nutritionRows.filter(row => row.food_id === food.id)
      return { ...food, nutrition: usableFoodNutrition(food, options), nutritionOptions: options }
    })
    const foodById = new Map(catalog.map(food => [food.id, food]))
    const logRows = (logsResult.data ?? []) as Omit<FoodLogWithCatalog, 'food'>[]

    setFoods(catalog)
    setLogs(logRows.map(log => {
      const catalogFood = log.food_id ? foodById.get(log.food_id) : undefined
      const options = catalogFood?.nutritionOptions ?? []
      const nutrition = log.nutrition_id
        ? options.find(option => option.id === log.nutrition_id) ?? null
        : options.length === 1 ? options[0] : null
      return { ...log, food: catalogFood ? { ...catalogFood, nutrition } : null }
    }))
    setLoading(false)
  }, [user])

  useEffect(() => {
    if (!supabase || !user) return
    const timer = window.setTimeout(() => { void loadData() }, 0)
    return () => window.clearTimeout(timer)
  }, [loadData, user])

  const results = useMemo(() => searchCatalogFoods(foods, query), [foods, query])
  const parsedQuantity = Number(quantity)
  const selectedNutrition = selectedFood?.nutritionOptions?.find(option => option.id === selectedNutritionId) ?? null
  const preview = selectedNutrition && Number.isFinite(parsedQuantity) && parsedQuantity > 0 && parsedQuantity <= 100
    ? calculateFoodNutrition(selectedNutrition, parsedQuantity)
    : null
  const speechRecognitionAvailable = typeof window !== 'undefined' && Boolean(getSpeechRecognitionConstructor(window))

  useEffect(() => () => recognitionRef.current?.stop(), [])

  function toggleVoiceInput() {
    if (voiceListening) {
      recognitionRef.current?.stop()
      return
    }
    const Recognition = getSpeechRecognitionConstructor(typeof window === 'undefined' ? null : window)
    if (!Recognition) {
      setVoiceError('Voice input is not supported in this browser. Type your meal description instead.')
      return
    }
    const recognition = new Recognition()
    recognition.lang = 'en-US'
    recognition.interimResults = false
    recognition.maxAlternatives = 1
    recognition.onresult = event => {
      const transcript = event.results[0]?.[0]?.transcript?.trim()
      if (transcript) setNaturalText(current => [current.trim(), transcript].filter(Boolean).join(' '))
      setVoiceError('')
    }
    recognition.onerror = event => setVoiceError(event.error === 'not-allowed'
      ? 'Microphone permission was denied. You can type your meal description instead.'
      : 'Speech could not be recognized. Try again or type your meal description.')
    recognition.onend = () => {
      setVoiceListening(false)
      recognitionRef.current = null
    }
    recognitionRef.current = recognition
    setVoiceError('')
    setVoiceListening(true)
    try {
      recognition.start()
    } catch {
      setVoiceListening(false)
      recognitionRef.current = null
      setVoiceError('Microphone could not start. Check browser permissions or type your meal description.')
    }
  }

  function chooseFood(food: CatalogFood) {
    setSelectedFood(food)
    setSelectedNutritionId(food.nutrition?.id ?? '')
    setQuery(food.name)
    setError('')
    setNotice('')
  }

  function startEdit(log: FoodLogWithCatalog) {
    setEditingId(log.id)
    setSelectedFood(log.food)
    setSelectedNutritionId(log.nutrition_id ?? log.food?.nutrition?.id ?? '')
    setQuery(log.food?.name ?? log.notes ?? '')
    setQuantity(String(log.servings))
    setMeal(log.meal_type && log.meal_type !== 'other' ? log.meal_type : 'breakfast')
  }

  function resetForm() {
    setEditingId(null)
    setSelectedFood(null)
    setSelectedNutritionId('')
    setQuery('')
    setQuantity('1')
    setMeal('breakfast')
  }

  async function saveFoodLog(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setNotice('')
    if (!supabase || !user) return setError('Connect Supabase before saving food logs.')
    if (!selectedFood) return setError('Choose a food from the catalog.')
    const parsed = Number(quantity)
    const validation = validateFoodLogInput(selectedFood?.id ?? '', meal, parsed)
    if (validation) return setError(validation)
    if (!selectedNutrition) return setError('Choose a catalog serving with verified nutrition values.')

    setSaving(true)
    const payload = createFoodLogPayload({ userId: user.id, foodId: selectedFood.id, nutritionId: selectedNutrition.id, meal, quantity: parsed })
    const result = editingId
      ? await supabase.from('food_logs').update(payload).eq('id', editingId)
      : await supabase.from('food_logs').insert({ ...payload, user_id: user.id })
    setSaving(false)

    if (result.error) return setError(result.error.message || 'Food log could not be saved.')
    setNotice(editingId ? 'Food log updated.' : 'Food added to today’s log.')
    resetForm()
    setLoading(true)
    await loadData()
  }

  async function deleteFoodLog(id: string) {
    if (!supabase) return
    const { error: deleteError } = await supabase.from('food_logs').delete().eq('id', id)
    if (deleteError) setError(deleteError.message || 'Food log could not be deleted.')
    else {
      setNotice('Food log removed.')
      setLogs(current => current.filter(log => log.id !== id))
      if (editingId === id) resetForm()
    }
  }

  async function parseNaturalText() {
    setError('')
    setParserMessage('')
    setCandidates([])
    if (!naturalText.trim()) return setError('Describe the food you ate first.')
    setParsing(true)
    try {
      if (supabase) {
        const { data, error: invokeError } = await supabase.functions.invoke('nutrifit-assistant', {
          body: { task: 'parse_food', text: naturalText },
        })
        const parsedItems = Array.isArray(data?.items) ? data.items as { food_id?: unknown; name?: unknown; quantity?: unknown; unit?: unknown; confidence?: unknown }[] : []
        if (!invokeError && parsedItems.length > 0) {
          const mapped = parsedItems.map(item => {
            const name = typeof item.name === 'string' ? item.name : ''
            const match = foods.find(food => food.id === item.food_id) ?? foods.find(food => food.name.toLocaleLowerCase() === name.toLocaleLowerCase())
            const amount = Number(item.quantity)
            return { foodId: match?.id ?? null, foodName: match?.name ?? name, quantity: Number.isFinite(amount) && amount > 0 ? Math.min(amount, 100) : 1, unit: typeof item.unit === 'string' ? item.unit : 'servings', confidence: typeof item.confidence === 'number' ? item.confidence : match ? 0.95 : 0 }
          })
          setCandidates(mapped)
          setParserMessage('AI identified possible items. Confirm each catalog match and serving before saving.')
          return
        }
      }
    } catch {
      setParserMessage('AI parsing could not connect. Using local catalog matching; review each item before logging.')
    } finally {
      setParsing(false)
    }

    setCandidates(draftFoodCandidates(naturalText, foods))
    setParserMessage(previous => previous || 'Using local catalog matching because the AI parsing function is not available. Review every item before logging.')
  }

  function confirmCandidate(candidate: FoodTextCandidate) {
    const match = foods.find(food => food.id === candidate.foodId)
    if (!match) {
      setError('This item is not in the verified catalog. Select a catalog food before logging it.')
      return
    }
    chooseFood(match)
    const catalogServing = match.nutritionOptions?.find(option => option.id === selectedNutritionId)?.serving_size ?? match.nutrition?.serving_size ?? 'serving'
    const unitMatchesServing = candidate.unit === 'servings' || catalogServing.toLocaleLowerCase().includes(candidate.unit.toLocaleLowerCase())
    setQuantity(String(unitMatchesServing ? candidate.quantity : 1))
    setNotice(unitMatchesServing
      ? `${match.name} is selected. Review its serving and meal, then save.`
      : `Detected ${candidate.quantity} ${candidate.unit}, but the catalog serving is ${catalogServing}. Review the quantity in catalog servings before saving.`)
    document.getElementById('food-log-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  return <div className="food-page">
    <header className="module-heading"><div><span className="eyebrow"><Utensils size={14} /> FOOD JOURNAL</span><h1>Log what you ate</h1><p>Nutrition comes from the verified catalog serving, scaled to your quantity.</p></div></header>
    {error && <div className="alert alert-error" role="alert">{error}</div>}
    {notice && <div className="alert alert-success" role="status">{notice}</div>}

    <section className="food-input-layout">
      <div className="food-panel">
        <div className="panel-heading"><span className="panel-icon"><Plus size={18} /></span><div><h2>{editingId ? 'Edit food log' : 'Add food'}</h2><p>Search the catalog and select a serving.</p></div></div>
        <form id="food-log-form" className="food-log-form" onSubmit={saveFoodLog}>
          <label className="field-label">Search foods<div className="food-search"><Search size={16} /><input value={query} onChange={event => { setQuery(event.target.value); setSelectedFood(null) }} placeholder="Search food name or category" autoComplete="off" /></div></label>
          {!selectedFood && <div className="food-results" role="listbox" aria-label="Food catalog results">
            {loading ? <p className="empty-state">Loading catalog…</p> : results.length ? results.slice(0, 8).map(food => <button type="button" className="food-result" key={food.id} onClick={() => chooseFood(food)}><span><strong>{food.name}</strong><small>{food.category || 'Uncategorized'} · {food.nutrition?.serving_size ?? 'serving not specified'}</small></span><span>{food.nutrition ? `${food.nutrition.calories} kcal` : 'Nutrition unavailable'}</span></button>) : <p className="empty-state">{foods.length ? 'No matching catalog foods.' : 'The food catalog is empty. Add trusted USDA or Open Food Facts records through your catalog import process.'}</p>}
          </div>}

          {selectedFood && <div className="selected-food"><div><strong>{selectedFood.name}</strong><small>{selectedFood.category ?? 'Category not set'} · {selectedFood.is_vegan === true ? 'Vegan' : selectedFood.is_vegetarian === true ? 'Vegetarian' : selectedFood.is_vegetarian === false ? 'Non-vegetarian' : 'Diet classification not set'}</small><small>{selectedFood.allergen_data_complete ? `Allergens: ${selectedFood.allergens.length ? selectedFood.allergens.join(', ') : 'none listed'}` : 'Allergen data not verified'}</small></div><button type="button" className="text-button" onClick={resetForm}>Change</button></div>}
          {selectedFood?.nutritionOptions && selectedFood.nutritionOptions.length > 0 && <label className="field-label">Serving size<select required value={selectedNutritionId} onChange={event => setSelectedNutritionId(event.target.value)}>{selectedFood.nutritionOptions.length > 1 && !selectedFood.nutritionOptions.some(option => option.is_default) && <option value="">Choose a serving</option>}{selectedFood.nutritionOptions.map(option => <option value={option.id} key={option.id}>{option.serving_size}{option.is_default ? ' · default' : ''}</option>)}</select></label>}
          <div className="food-form-row"><label className="field-label">Quantity<input type="number" min="0.1" max="100" step="0.1" value={quantity} onChange={event => setQuantity(event.target.value)} /></label><label className="field-label">Meal<select value={meal} onChange={event => setMeal(event.target.value as MealType)}>{mealOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label></div>

          {selectedFood && <div className="nutrition-preview"><div className="preview-title"><strong>Nutrition preview</strong><span>{selectedNutrition?.serving_size ?? 'No serving record'}</span></div>{preview ? <><div className="nutrition-preview-values"><span>{preview.calories} kcal</span><span>{preview.protein_g}g protein</span><span>{preview.carbs_g}g carbs</span><span>{preview.fat_g}g fat</span><span>{preview.fiber_g == null ? 'Fibre unavailable' : `${preview.fiber_g}g fibre`}</span></div>{Object.keys(preview.micronutrients).length > 0 && <div className="micronutrient-preview"><strong>Micronutrients</strong>{Object.entries(preview.micronutrients).map(([name, amount]) => <span key={name}>{name.replaceAll('_', ' ')}: {amount}</span>)}</div>}</> : <p className="empty-state">Nutrition is not available for this catalog item. It cannot be logged with calculated nutrients.</p>}</div>}

          <div className="food-form-actions">{editingId && <button type="button" className="button button-secondary" onClick={resetForm}>Cancel edit</button>}<button className="button button-primary" disabled={saving || !selectedNutrition} type="submit">{saving ? 'Saving…' : editingId ? <><Check size={15} /> Save changes</> : <><Plus size={15} /> Add to today</>}</button></div>
        </form>
      </div>

      <div className="food-panel text-entry-panel">
        <div className="panel-heading"><span className="panel-icon panel-icon-warm"><Sparkles size={18} /></span><div><h2>Describe a meal</h2><p>AI can identify candidates; the catalog supplies nutrition.</p></div></div>
        <div id="voice-input"><label className="field-label">What did you eat?<textarea rows={4} value={naturalText} onChange={event => setNaturalText(event.target.value)} placeholder="I ate 2 rotis, one bowl dal and one banana." /></label><button type="button" className="button button-secondary voice-button" disabled={!speechRecognitionAvailable} onClick={toggleVoiceInput}><Mic size={15}/>{voiceListening ? 'Stop listening' : 'Speak meal'}</button>{!speechRecognitionAvailable && <p className="parser-note">Speech recognition is not supported here. Type your meal description instead.</p>}{voiceError && <p className="parser-note voice-error" role="alert">{voiceError}</p>}</div>
        <button type="button" className="button button-secondary parse-button" disabled={parsing} onClick={() => void parseNaturalText()}><Sparkles size={15} /> {parsing ? 'Finding candidates…' : 'Find food candidates'}</button>
        {parserMessage && <p className="parser-note" role="status">{parserMessage}</p>}
        {candidates.length > 0 && <div className="candidate-list"><h3>Confirm detected items</h3>{candidates.map((candidate, index) => <div className="candidate-row" key={`${candidate.foodName}-${index}`}><div><strong>{candidate.foodName || 'Unrecognized phrase'}</strong><small>Quantity {candidate.quantity} {candidate.unit} · {candidate.foodId ? `catalog match (${Math.round(candidate.confidence * 100)}% match)` : 'no exact catalog match'}</small></div><button type="button" className="icon-button" aria-label={`Review ${candidate.foodName}`} disabled={!candidate.foodId} onClick={() => confirmCandidate(candidate)}><Check size={16} /></button></div>)}</div>}
      </div>
    </section>

    <FoodScanPanel foods={foods} onSaved={loadData}/>

    <section className="food-log-section"><div className="section-heading"><div><span className="eyebrow">TODAY</span><h2>Food log</h2></div><span className="log-count">{logs.length} item{logs.length === 1 ? '' : 's'}</span></div>
      {logs.length === 0 ? <div className="empty-log"><Utensils size={22} /><p>No foods logged today.</p></div> : <div className="food-log-list">{logs.map(log => {
        const amount = log.food?.nutrition ? calculateFoodNutrition(log.food.nutrition, Number(log.servings)) : null
        return <article className="food-log-row" key={log.id}><div className="food-log-info"><span className="food-log-mark"><Utensils size={16} /></span><div><strong>{log.food?.name ?? log.notes ?? 'Unlinked food'}</strong><small>{log.meal_type ?? 'Meal not set'} · {log.servings} × {log.food?.nutrition?.serving_size ?? 'serving'} · {new Date(log.logged_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</small></div></div><div className="food-log-nutrition">{amount ? <><strong>{amount.calories} kcal</strong><small>{amount.protein_g}g protein · {amount.carbs_g}g carbs · {amount.fat_g}g fat</small></> : <strong>Nutrition unavailable</strong>}</div><div className="food-log-actions"><button type="button" className="icon-button" aria-label={`Edit ${log.food?.name ?? 'food log'}`} onClick={() => startEdit(log)}><Pencil size={15} /></button><button type="button" className="icon-button danger-icon" aria-label={`Delete ${log.food?.name ?? 'food log'}`} onClick={() => void deleteFoodLog(log.id)}><Trash2 size={15} /></button></div></article>
      })}</div>}
    </section>
  </div>
}