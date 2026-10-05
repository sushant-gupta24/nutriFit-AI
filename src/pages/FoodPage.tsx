import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Check, Mic, Pencil, Plus, Search, Sparkles, Trash2, Utensils } from 'lucide-react'
import { useAuth } from '../auth/useAuth'
import { FoodScanPanel } from '../components/FoodScanPanel'
import { calculateFoodNutrition, calculateRecipeNutrition, createFoodLogPayload, draftFoodCandidates, matchCatalogFoodName, matchRecipes, processMatchedFood, searchCatalogFoods, usableFoodNutrition, validateFoodLogInput, type CatalogFood, type FoodNutritionAmount, type FoodProcessingResult, type FoodTextCandidate, type RecipeMatch, type RecipeNutritionResult } from '../lib/foodService'
import { supabase } from '../lib/supabase'
import { validateFoodImage } from '../lib/foodRecognitionService'
import { getSpeechRecognitionConstructor, type SpeechRecognitionLike } from '../lib/voiceInput'
import type { Food, FoodNutrition, MealType, Recipe, RecipeIngredient } from '../types/database'

type FoodLogWithCatalog = {
  id: string
  food_id: string | null
  meal_type: MealType | 'other' | null
  servings: number
  logged_at: string
  notes: string | null
  nutrition_id: string | null
  label_nutrition: (FoodNutritionAmount & { serving_size?: string }) | null
  food: CatalogFood | null
}

type LabelDraft = { serving_size: string; calories: string; protein_g: string; carbs_g: string; fat_g: string; fiber_g: string }

function readImage(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Image could not be read.'))
    reader.onerror = () => reject(new Error('Image could not be read.'))
    reader.readAsDataURL(file)
  })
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
  const [recipes, setRecipes] = useState<Recipe[]>([])
  const [recipeIngredients, setRecipeIngredients] = useState<RecipeIngredient[]>([])
  const [recipeCatalogError, setRecipeCatalogError] = useState('')
  const [logs, setLogs] = useState<FoodLogWithCatalog[]>([])
  const [query, setQuery] = useState('')
  const [selectedFood, setSelectedFood] = useState<CatalogFood | null>(null)
  const [selectedNutritionId, setSelectedNutritionId] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [meal, setMeal] = useState<MealType>('breakfast')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [naturalText, setNaturalText] = useState('')
  const [candidates, setCandidates] = useState<FoodTextCandidate[]>([])
  const [foodActions, setFoodActions] = useState<Record<string, FoodProcessingResult>>({})
  const [recipeMatchesByCandidate, setRecipeMatchesByCandidate] = useState<Record<string, (RecipeMatch & { nutrition: RecipeNutritionResult })[]>>({})
  const [selectedRecipeByCandidate, setSelectedRecipeByCandidate] = useState<Record<string, string>>({})
  const [labelDrafts, setLabelDrafts] = useState<Record<string, LabelDraft>>({})
  const [labelResults, setLabelResults] = useState<Record<string, FoodNutritionAmount & { serving_size?: string }>>({})
  const [labelPreviews, setLabelPreviews] = useState<Record<string, FoodNutritionAmount>>({})
  const [labelScanning, setLabelScanning] = useState<Record<string, boolean>>({})
  const [labelMessages, setLabelMessages] = useState<Record<string, string>>({})
  const [selectedLabelNutrition, setSelectedLabelNutrition] = useState<(FoodNutritionAmount & { serving_size?: string }) | null>(null)
  const [parserMessage, setParserMessage] = useState('')
  const [parsing, setParsing] = useState(false)
  const [voiceError, setVoiceError] = useState('')
  const [voiceListening, setVoiceListening] = useState(false)
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const candidateSequenceRef = useRef(0)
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
    const [foodsResult, nutritionResult, logsResult, recipesResult, recipeIngredientsResult] = await Promise.all([
      supabase.from('foods').select('*').order('name'),
      supabase.from('food_nutrition').select('*'),
      supabase.from('food_logs').select('id, food_id, nutrition_id, label_nutrition, meal_type, servings, logged_at, notes').gte('logged_at', today.toISOString()).lt('logged_at', tomorrow.toISOString()).order('logged_at', { ascending: false }),
      supabase.from('recipes').select('*').order('name'),
      supabase.from('recipe_ingredients').select('*'),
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
    setRecipeCatalogError(recipesResult.error || recipeIngredientsResult.error ? 'Recipe catalog is unavailable. Apply the food-type and recipe migration, then add trusted recipe records.' : '')
    setRecipes(recipesResult.error ? [] : (recipesResult.data ?? []) as Recipe[])
    setRecipeIngredients(recipeIngredientsResult.error ? [] : (recipeIngredientsResult.data ?? []) as RecipeIngredient[])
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
  const labelNutritionRecord: FoodNutrition | null = selectedLabelNutrition && selectedFood ? {
    id: 'confirmed-package-label',
    food_id: selectedFood.id,
    calories: selectedLabelNutrition.calories,
    protein_g: selectedLabelNutrition.protein_g,
    carbs_g: selectedLabelNutrition.carbs_g,
    fat_g: selectedLabelNutrition.fat_g,
    fiber_g: selectedLabelNutrition.fiber_g,
    serving_size: selectedLabelNutrition.serving_size ?? 'package label serving',
    is_default: true,
    micronutrients: selectedLabelNutrition.micronutrients,
    created_at: '',
  } : null
  const previewNutrition = selectedNutrition ?? labelNutritionRecord
  const preview = previewNutrition && Number.isFinite(parsedQuantity) && parsedQuantity > 0 && parsedQuantity <= 100
    ? calculateFoodNutrition(previewNutrition, parsedQuantity)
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
    setSelectedLabelNutrition(null)
    setQuery(food.name)
    setError('')
    setNotice('')
  }

  function startEdit(log: FoodLogWithCatalog) {
    if (log.label_nutrition) {
      setError('Package-label entries are kept as confirmed snapshots. Delete and re-add one to correct its label values.')
      return
    }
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
    setSelectedLabelNutrition(null)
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
    if (!selectedNutrition && !selectedLabelNutrition) return setError('Choose verified catalog nutrition or confirm values from the package label.')

    setSaving(true)
    const payload = createFoodLogPayload({ userId: user.id, foodId: selectedFood.id, nutritionId: selectedNutrition?.id ?? null, labelNutrition: selectedLabelNutrition, meal, quantity: parsed })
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

  async function scanNutritionLabel(candidateId: string, file: File | undefined) {
    if (!file) return
    const validation = validateFoodImage(file)
    if (validation) {
      setLabelMessages(current => ({ ...current, [candidateId]: validation }))
      return
    }
    if (!supabase) {
      setLabelMessages(current => ({ ...current, [candidateId]: 'Connect Supabase and deploy the authenticated function to read nutrition labels.' }))
      return
    }
    setLabelScanning(current => ({ ...current, [candidateId]: true }))
    setLabelMessages(current => ({ ...current, [candidateId]: '' }))
    try {
      const imageDataUrl = await readImage(file)
      const { data, error: invokeError } = await supabase.functions.invoke('nutrifit-assistant', {
        body: { task: 'read_nutrition_label', image_data_url: imageDataUrl },
      })
      if (invokeError || data?.error) throw new Error(typeof data?.error === 'string' ? data.error : 'The label could not be read. Enter the printed values manually.')
      const values = data?.nutrition as Record<string, unknown> | undefined
      const draft: LabelDraft = {
        serving_size: typeof values?.serving_size === 'string' ? values.serving_size : '',
        calories: typeof values?.calories === 'number' ? String(values.calories) : '',
        protein_g: typeof values?.protein_g === 'number' ? String(values.protein_g) : '',
        carbs_g: typeof values?.carbs_g === 'number' ? String(values.carbs_g) : '',
        fat_g: typeof values?.fat_g === 'number' ? String(values.fat_g) : '',
        fiber_g: typeof values?.fiber_g === 'number' ? String(values.fiber_g) : '',
      }
      setLabelDrafts(current => ({ ...current, [candidateId]: draft }))
      setLabelMessages(current => ({ ...current, [candidateId]: 'Check every extracted amount against the package. Missing values remain blank; correct them before calculating.' }))
    } catch (caughtError) {
      setLabelMessages(current => ({ ...current, [candidateId]: caughtError instanceof Error ? caughtError.message : 'The label could not be read.' }))
    } finally {
      setLabelScanning(current => ({ ...current, [candidateId]: false }))
    }
  }

  function updateLabelDraft(candidateId: string, update: Partial<LabelDraft>) {
    setLabelDrafts(current => ({ ...current, [candidateId]: { ...current[candidateId], ...update } }))
    setLabelResults(current => { const next = { ...current }; delete next[candidateId]; return next })
    setLabelPreviews(current => { const next = { ...current }; delete next[candidateId]; return next })
  }

  function calculateLabelPreview(candidateId: string, candidate: FoodTextCandidate) {
    const draft = labelDrafts[candidateId]
    const requiredValues = [draft?.calories, draft?.protein_g, draft?.carbs_g, draft?.fat_g]
    const parsed = requiredValues.map(Number)
    if (!draft || requiredValues.some(value => value.trim() === '') || parsed.some(value => !Number.isFinite(value) || value < 0 || value > 100000)) {
      setLabelMessages(current => ({ ...current, [candidateId]: 'Enter non-negative calories, protein, carbohydrates, and fat exactly as printed on the label.' }))
      return
    }
    const fiber = draft.fiber_g.trim() === '' ? null : Number(draft.fiber_g)
    if (fiber != null && (!Number.isFinite(fiber) || fiber < 0 || fiber > 100000)) {
      setLabelMessages(current => ({ ...current, [candidateId]: 'Fibre must be blank or a non-negative value from the label.' }))
      return
    }
    const nutrition: FoodNutritionAmount & { serving_size: string } = {
      calories: parsed[0], protein_g: parsed[1], carbs_g: parsed[2], fat_g: parsed[3], fiber_g: fiber,
      micronutrients: {}, serving_size: draft.serving_size.trim() || 'package label serving',
    }
    const temporaryRecord: FoodNutrition = {
      id: `label-${candidateId}`, food_id: '', calories: nutrition.calories, protein_g: nutrition.protein_g,
      carbs_g: nutrition.carbs_g, fat_g: nutrition.fat_g, fiber_g: nutrition.fiber_g,
      serving_size: nutrition.serving_size, is_default: true, micronutrients: {}, created_at: '',
    }
    setLabelResults(current => ({ ...current, [candidateId]: nutrition }))
    setLabelPreviews(current => ({ ...current, [candidateId]: calculateFoodNutrition(temporaryRecord, candidate.quantity) }))
    setLabelMessages(current => ({ ...current, [candidateId]: 'Label values confirmed for this log only. They are not added to the shared food catalog.' }))
  }

  function selectLabelNutritionForJournal(candidate: FoodTextCandidate, food: CatalogFood) {
    const labelNutrition = labelResults[candidate.id]
    if (!labelNutrition) return
    chooseFood(food)
    setSelectedNutritionId('')
    setSelectedLabelNutrition(labelNutrition)
    setQuantity(String(candidate.unit === 'servings' ? candidate.quantity : 1))
    setNotice('Confirmed package-label nutrition is ready in the journal form. Review the quantity and meal, then save.')
    document.getElementById('food-log-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  async function parseNaturalText() {
    setError('')
    setParserMessage('')
    if (!naturalText.trim()) return setError('Describe the food you ate first.')
    const localCandidates = draftFoodCandidates(naturalText, foods)
    setParsing(true)
    try {
      if (supabase) {
        const { data, error: invokeError } = await supabase.functions.invoke('nutrifit-assistant', {
          body: { task: 'parse_food', text: naturalText },
        })
        const parsedItems = Array.isArray(data?.items) ? data.items as { food_id?: unknown; name?: unknown; quantity?: unknown; unit?: unknown; confidence?: unknown }[] : []
        if (!invokeError && parsedItems.length > 0) {
          const mapped = parsedItems.flatMap((item, index) => {
            const name = typeof item.name === 'string' ? item.name.trim() : ''
            if (!name) return []
            const match = foods.find(food => food.id === item.food_id && food.source !== 'ai_estimate') ?? matchCatalogFoodName(name, foods)
            const amount = Number(item.quantity)
            return [{
              id: `text-ai-${Date.now()}-${index}`,
              foodId: match?.id ?? null,
              foodName: match?.name ?? name,
              quantity: Number.isFinite(amount) && amount > 0 ? Math.min(amount, 100) : 1,
              unit: typeof item.unit === 'string' ? item.unit : 'servings',
              confidence: typeof item.confidence === 'number' ? Math.max(0, Math.min(1, item.confidence)) : match ? 0.75 : null,
              nutritionId: match?.nutrition?.id ?? '',
            }]
          })
          const completeCandidates = [...mapped]
          for (const candidate of localCandidates) {
            if (!completeCandidates.some(item => (candidate.foodId && item.foodId === candidate.foodId)
              || item.foodName.toLocaleLowerCase() === candidate.foodName.toLocaleLowerCase())) completeCandidates.push(candidate)
          }
          appendCandidates(completeCandidates)
          setParserMessage('Review every identified phrase, including unmatched names. Edit or remove candidates before processing.')
          return
        }
      }
    } catch {
      setParserMessage('AI parsing could not connect. Using local catalog matching; review each item before logging.')
    } finally {
      setParsing(false)
    }

    appendCandidates(localCandidates)
    setParserMessage(previous => previous || 'Using local catalog matching. Review every identified phrase, including unmatched names, before processing.')
  }

  function appendCandidates(incoming: FoodTextCandidate[]) {
    setCandidates(current => [...current, ...incoming])
  }

  function updateCandidate(id: string, update: Partial<FoodTextCandidate>) {
    setCandidates(current => current.map(candidate => candidate.id === id ? { ...candidate, ...update } : candidate))
    setFoodActions(current => { const next = { ...current }; delete next[id]; return next })
    setRecipeMatchesByCandidate(current => { const next = { ...current }; delete next[id]; return next })
  }

  function addCandidate() {
    const id = `manual-${candidateSequenceRef.current++}`
    appendCandidates([{ id, foodId: null, foodName: '', quantity: 1, unit: 'servings', confidence: null, nutritionId: '' }])
  }

  function removeCandidate(id: string) {
    setCandidates(current => current.filter(candidate => candidate.id !== id))
    setFoodActions(current => { const next = { ...current }; delete next[id]; return next })
    setRecipeMatchesByCandidate(current => { const next = { ...current }; delete next[id]; return next })
    setSelectedRecipeByCandidate(current => { const next = { ...current }; delete next[id]; return next })
  }

  function processCandidate(candidate: FoodTextCandidate, extraAvailableFoodIds: string[] = []) {
    setError('')
    if (!Number.isFinite(candidate.quantity) || candidate.quantity <= 0 || candidate.quantity > 100) {
      setError('Candidate quantity must be greater than 0 and no more than 100.')
      return
    }
    const match = foods.find(food => food.id === candidate.foodId) ?? matchCatalogFoodName(candidate.foodName, foods)
    if (!match) {
      setError(`“${candidate.foodName || 'Unrecognized food'}” is not matched. Edit its name or choose a catalog food before continuing.`)
      return
    }
    const resolved = { ...match, nutrition: usableFoodNutrition(match, match.nutritionOptions ?? (match.nutrition ? [match.nutrition] : [])) }
    const result = processMatchedFood(resolved, candidate.quantity, candidate.nutritionId)
    setFoodActions(current => ({ ...current, [candidate.id]: result }))
    if (result.action === 'find_recipes') {
      const availableFoodIds = [...new Set([...extraAvailableFoodIds, ...candidates.map(item => foods.find(food => food.id === item.foodId)?.id ?? matchCatalogFoodName(item.foodName, foods)?.id).filter((id): id is string => Boolean(id))])]
      const matches = matchRecipes(recipes, recipeIngredients, availableFoodIds)
        .map(item => ({ ...item, nutrition: calculateRecipeNutrition(item.recipe, recipeIngredients, foods) }))
      setRecipeMatchesByCandidate(current => ({ ...current, [candidate.id]: matches }))
      if (recipeCatalogError) setParserMessage(recipeCatalogError)
      else if (!recipes.length) setParserMessage('No saved recipes are available yet. Add trusted recipe records and ingredients to the recipe catalog.')
    }
  }

  function processCatalogSelection(food: CatalogFood) {
    const candidate: FoodTextCandidate = {
      id: `catalog-${candidateSequenceRef.current++}`, foodId: food.id, foodName: food.name, quantity: 1,
      unit: 'servings', confidence: null, nutritionId: food.nutrition?.id ?? '',
    }
    appendCandidates([candidate])
    processCandidate(candidate, [food.id])
  }

  function selectFoodForJournal(candidate: FoodTextCandidate, result: Extract<FoodProcessingResult, { action: 'calculate_nutrition' }>) {
    chooseFood(result.food)
    const selectedServing = result.nutrition.serving_size.toLocaleLowerCase()
    const requestedUnit = candidate.unit.toLocaleLowerCase().replace(/s$/, '')
    const matchesServing = candidate.unit === 'servings' || selectedServing.includes(requestedUnit)
    setQuantity(String(matchesServing ? candidate.quantity : 1))
    setNotice(matchesServing
      ? `${result.food.name} is ready in the journal form. Review the serving and meal, then save.`
      : `The detected ${candidate.quantity} ${candidate.unit} does not match the catalog serving (${result.nutrition.serving_size}); the form is set to one catalog serving for review.`)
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
            {loading ? <p className="empty-state">Loading catalog…</p> : results.length ? results.slice(0, 8).map(food => <button type="button" className="food-result" key={food.id} onClick={() => processCatalogSelection(food)}><span><strong>{food.name}</strong><small>{food.category || 'Uncategorized'} · {food.nutrition?.serving_size ?? 'serving not specified'}</small></span><span>{food.nutrition ? `${food.nutrition.calories} kcal` : 'Nutrition unavailable'}</span></button>) : <p className="empty-state">{foods.length ? 'No matching catalog foods.' : 'The food catalog is empty. Add trusted USDA or Open Food Facts records through your catalog import process.'}</p>}
          </div>}

          {selectedFood && <div className="selected-food"><div><strong>{selectedFood.name}</strong><small>{selectedFood.category ?? 'Category not set'} · {selectedFood.is_vegan === true ? 'Vegan' : selectedFood.is_vegetarian === true ? 'Vegetarian' : selectedFood.is_vegetarian === false ? 'Non-vegetarian' : 'Diet classification not set'}</small><small>{selectedFood.allergen_data_complete ? `Allergens: ${selectedFood.allergens.length ? selectedFood.allergens.join(', ') : 'none listed'}` : 'Allergen data not verified'}</small></div><button type="button" className="text-button" onClick={resetForm}>Change</button></div>}
          {selectedFood?.nutritionOptions && selectedFood.nutritionOptions.length > 0 && <label className="field-label">Serving size<select required value={selectedNutritionId} onChange={event => setSelectedNutritionId(event.target.value)}>{selectedFood.nutritionOptions.length > 1 && !selectedFood.nutritionOptions.some(option => option.is_default) && <option value="">Choose a serving</option>}{selectedFood.nutritionOptions.map(option => <option value={option.id} key={option.id}>{option.serving_size}{option.is_default ? ' · default' : ''}</option>)}</select></label>}
          <div className="food-form-row"><label className="field-label">Quantity<input type="number" min="0.1" max="100" step="0.1" value={quantity} onChange={event => setQuantity(event.target.value)} /></label><label className="field-label">Meal<select value={meal} onChange={event => setMeal(event.target.value as MealType)}>{mealOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label></div>

          {selectedFood && <div className="nutrition-preview"><div className="preview-title"><strong>Nutrition preview</strong><span>{selectedLabelNutrition ? `${selectedLabelNutrition.serving_size} · user-confirmed label` : selectedNutrition?.serving_size ?? 'No serving record'}</span></div>{preview ? <><div className="nutrition-preview-values"><span>{preview.calories} kcal</span><span>{preview.protein_g}g protein</span><span>{preview.carbs_g}g carbs</span><span>{preview.fat_g}g fat</span><span>{preview.fiber_g == null ? 'Fibre unavailable' : `${preview.fiber_g}g fibre`}</span></div>{Object.keys(preview.micronutrients).length > 0 && <div className="micronutrient-preview"><strong>Micronutrients</strong>{Object.entries(preview.micronutrients).map(([name, amount]) => <span key={name}>{name.replaceAll('_', ' ')}: {amount}</span>)}</div>}</> : <p className="empty-state">Nutrition is not available for this catalog item. It cannot be logged with calculated nutrients.</p>}</div>}

          <div className="food-form-actions">{editingId && <button type="button" className="button button-secondary" onClick={resetForm}>Cancel edit</button>}<button className="button button-primary" disabled={saving || (!selectedNutrition && !selectedLabelNutrition)} type="submit">{saving ? 'Saving…' : editingId ? <><Check size={15} /> Save changes</> : <><Plus size={15} /> Add to today</>}</button></div>
        </form>
      </div>

      <div className="food-panel text-entry-panel">
        <div className="panel-heading"><span className="panel-icon panel-icon-warm"><Sparkles size={18} /></span><div><h2>Describe a meal</h2><p>AI can identify candidates; the catalog supplies nutrition.</p></div></div>
        <div id="voice-input"><label className="field-label">What did you eat?<textarea rows={4} value={naturalText} onChange={event => setNaturalText(event.target.value)} placeholder="I ate 2 rotis, one bowl dal and one banana." /></label><button type="button" className="button button-secondary voice-button" disabled={!speechRecognitionAvailable} onClick={toggleVoiceInput}><Mic size={15}/>{voiceListening ? 'Stop listening' : 'Speak meal'}</button>{!speechRecognitionAvailable && <p className="parser-note">Speech recognition is not supported here. Type your meal description instead.</p>}{voiceError && <p className="parser-note voice-error" role="alert">{voiceError}</p>}</div>
        <button type="button" className="button button-secondary parse-button" disabled={parsing} onClick={() => void parseNaturalText()}><Sparkles size={15} /> {parsing ? 'Finding candidates…' : 'Find food candidates'}</button>
        {parserMessage && <p className="parser-note" role="status">{parserMessage}</p>}
        {candidates.length > 0 && <div className="candidate-list"><h3>Review detected foods <button type="button" className="text-button" onClick={addCandidate}><Plus size={13}/> Add another</button></h3>{candidates.map(candidate => {
          const action = foodActions[candidate.id]
          const labelDraft = labelDrafts[candidate.id] ?? { serving_size: '', calories: '', protein_g: '', carbs_g: '', fat_g: '', fiber_g: '' }
          const candidateRecipes = recipeMatchesByCandidate[candidate.id] ?? []
          const selectedRecipe = candidateRecipes.find(item => item.recipe.id === selectedRecipeByCandidate[candidate.id])
          return <article className="input-candidate" key={candidate.id}>
            <div className="input-candidate-fields">
              <label className="field-label">Detected name<input value={candidate.foodName} onChange={event => updateCandidate(candidate.id, { foodName: event.target.value, foodId: null, nutritionId: '' })} /></label>
              <label className="field-label">Catalog match<select value={candidate.foodId ?? ''} onChange={event => {
                const food = foods.find(item => item.id === event.target.value)
                updateCandidate(candidate.id, { foodId: food?.id ?? null, foodName: food?.name ?? candidate.foodName, nutritionId: food?.nutrition?.id ?? '' })
              }}><option value="">Choose or leave unmatched</option>{foods.filter(food => food.source !== 'ai_estimate').map(food => <option value={food.id} key={food.id}>{food.name}</option>)}</select></label>
              <label className="field-label">Quantity<input type="number" min="0.1" max="100" step="0.1" value={candidate.quantity} onChange={event => updateCandidate(candidate.id, { quantity: Number(event.target.value) })} /></label>
              <label className="field-label">Unit<input value={candidate.unit} onChange={event => updateCandidate(candidate.id, { unit: event.target.value })} /></label>
              <span className="candidate-confidence">{candidate.confidence == null ? 'Recognition confidence unavailable' : `${Math.round(candidate.confidence * 100)}% recognition confidence; verify the match`}</span>
              <div className="input-candidate-actions"><button type="button" className="button button-secondary" onClick={() => processCandidate(candidate)}><Check size={14}/> Confirm &amp; process</button><button type="button" className="icon-button danger-icon" aria-label={`Remove ${candidate.foodName || 'food candidate'}`} onClick={() => removeCandidate(candidate.id)}><Trash2 size={15}/></button></div>
            </div>
            {action && <div className="candidate-action-result" role="status">
              {action.action === 'calculate_nutrition' && <><strong>{action.food.food_type === 'packaged' ? 'Packaged food: verified catalog nutrition' : 'Nutrition from catalog'}</strong><span>{action.amount.calories} kcal · {action.amount.protein_g}g protein · {action.amount.carbs_g}g carbs · {action.amount.fat_g}g fat · {action.amount.fiber_g == null ? 'fibre unavailable' : `${action.amount.fiber_g}g fibre`}</span><button type="button" className="text-button" onClick={() => selectFoodForJournal(candidate, action)}>Use this food in the journal</button></>}
              {action.action === 'choose_serving' && <><strong>Select a verified catalog serving</strong><label className="field-label">Serving<select value={candidate.nutritionId} onChange={event => updateCandidate(candidate.id, { nutritionId: event.target.value })}><option value="">Choose a serving</option>{action.nutritionOptions.map(option => <option key={option.id} value={option.id}>{option.serving_size}</option>)}</select></label><span>The catalog has multiple servings and no declared default. Choose one, then confirm and process again.</span></>}
              {action.action === 'find_recipes' && <><strong>Possible dishes for {action.food.name}</strong>{candidateRecipes.length ? candidateRecipes.map(item => <div className="recipe-match-row" key={item.recipe.id}><div><strong>{item.recipe.name}</strong><small>{item.matchingIngredients} of your available ingredients · {item.ingredientCount} recipe ingredients</small>{item.nutrition.available && <small>Per serving: {item.nutrition.perServing.calories} kcal · {item.nutrition.perServing.protein_g}g protein</small>}</div><button type="button" className="text-button" onClick={() => setSelectedRecipeByCandidate(current => ({ ...current, [candidate.id]: item.recipe.id }))}>{selectedRecipeByCandidate[candidate.id] === item.recipe.id ? 'Selected' : 'Select recipe'}</button></div>) : <p className="empty-state">No saved recipes match the available ingredients.</p>}{selectedRecipe && <div className="selected-recipe-detail"><strong>{selectedRecipe.recipe.name}</strong><p>{selectedRecipe.recipe.description || selectedRecipe.recipe.instructions}</p>{selectedRecipe.nutrition.available ? <><div className="nutrition-preview-values"><span>Whole recipe: {selectedRecipe.nutrition.total.calories} kcal</span><span>{selectedRecipe.nutrition.total.protein_g}g protein</span><span>{selectedRecipe.nutrition.total.carbs_g}g carbs</span><span>{selectedRecipe.nutrition.total.fat_g}g fat</span><span>Per serving: {selectedRecipe.nutrition.perServing.calories} kcal</span><span>{selectedRecipe.nutrition.perServing.protein_g}g protein</span><span>{selectedRecipe.nutrition.perServing.carbs_g}g carbs</span><span>{selectedRecipe.nutrition.perServing.fat_g}g fat</span><span>{selectedRecipe.nutrition.perServing.fiber_g == null ? 'Fibre unavailable' : `${selectedRecipe.nutrition.perServing.fiber_g}g fibre`}</span></div><small>Recipe makes {selectedRecipe.recipe.servings} servings.</small></> : <p className="parser-note">Recipe nutrition unavailable: {selectedRecipe.nutrition.reason}</p>}</div>}</>}
              {action.action === 'scan_nutrition_label' && <><strong>Nutrition label required</strong><p>No verified nutrition record exists for this packaged food. Scan its label or enter the printed values; check all extracted values before calculating.</p><label className="field-label label-image-input">Nutrition label image<input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={event => void scanNutritionLabel(candidate.id, event.target.files?.[0])}/></label>{labelScanning[candidate.id] && <p className="parser-note" role="status">Reading package label…</p>}{labelMessages[candidate.id] && <p className="parser-note" role="status">{labelMessages[candidate.id]}</p>}<div className="label-nutrition-fields"><label className="field-label">Serving size<input value={labelDraft.serving_size} onChange={event => updateLabelDraft(candidate.id, { serving_size: event.target.value })} /></label>{(['calories', 'protein_g', 'carbs_g', 'fat_g', 'fiber_g'] as const).map(field => <label className="field-label" key={field}>{field === 'protein_g' ? 'Protein (g)' : field === 'carbs_g' ? 'Carbohydrates (g)' : field === 'fat_g' ? 'Fat (g)' : field === 'fiber_g' ? 'Fibre (g)' : 'Calories'}<input type="number" min="0" max="100000" step="0.1" value={labelDraft[field]} onChange={event => updateLabelDraft(candidate.id, { [field]: event.target.value })} /></label>)}</div><button type="button" className="button button-secondary" onClick={() => calculateLabelPreview(candidate.id, candidate)}>Calculate confirmed label values</button>{labelPreviews[candidate.id] && <><div className="nutrition-preview-values"><span>{labelPreviews[candidate.id].calories} kcal</span><span>{labelPreviews[candidate.id].protein_g}g protein</span><span>{labelPreviews[candidate.id].carbs_g}g carbs</span><span>{labelPreviews[candidate.id].fat_g}g fat</span><span>{labelPreviews[candidate.id].fiber_g == null ? 'Fibre unavailable' : `${labelPreviews[candidate.id].fiber_g}g fibre`}</span></div><button type="button" className="text-button" onClick={() => selectLabelNutritionForJournal(candidate, action.food)}>Use label values in the journal</button></>}</>}
              {action.action === 'nutrition_unavailable' && <><strong>Nutrition unavailable</strong><p>This food has no usable verified catalog nutrition. No value was estimated.</p></>}
              {action.action === 'classification_required' && <><strong>Food type needs classification</strong><p>This catalog item has no verified food type. It cannot be routed until its catalog classification is set.</p></>}
            </div>}
          </article>
        })}</div>}
      </div>
    </section>

    <FoodScanPanel foods={foods} onCandidates={appendCandidates}/>

    <section className="food-log-section"><div className="section-heading"><div><span className="eyebrow">TODAY</span><h2>Food log</h2></div><span className="log-count">{logs.length} item{logs.length === 1 ? '' : 's'}</span></div>
      {logs.length === 0 ? <div className="empty-log"><Utensils size={22} /><p>No foods logged today.</p></div> : <div className="food-log-list">{logs.map(log => {
        const nutrition = log.food?.nutrition ?? (log.label_nutrition ? {
          id: 'confirmed-label', food_id: log.food_id ?? '', calories: log.label_nutrition.calories,
          protein_g: log.label_nutrition.protein_g, carbs_g: log.label_nutrition.carbs_g, fat_g: log.label_nutrition.fat_g,
          fiber_g: log.label_nutrition.fiber_g, serving_size: log.label_nutrition.serving_size ?? 'package label serving',
          is_default: true, micronutrients: log.label_nutrition.micronutrients ?? {}, created_at: '',
        } satisfies FoodNutrition : null)
        const amount = nutrition ? calculateFoodNutrition(nutrition, Number(log.servings)) : null
        return <article className="food-log-row" key={log.id}><div className="food-log-info"><span className="food-log-mark"><Utensils size={16} /></span><div><strong>{log.food?.name ?? log.notes ?? 'Unlinked food'}</strong><small>{log.meal_type ?? 'Meal not set'} · {log.servings} × {nutrition?.serving_size ?? 'serving'}{log.label_nutrition ? ' · user-confirmed label' : ''} · {new Date(log.logged_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</small></div></div><div className="food-log-nutrition">{amount ? <><strong>{amount.calories} kcal</strong><small>{amount.protein_g}g protein · {amount.carbs_g}g carbs · {amount.fat_g}g fat</small></> : <strong>Nutrition unavailable</strong>}</div><div className="food-log-actions"><button type="button" className="icon-button" aria-label={`Edit ${log.food?.name ?? 'food log'}`} onClick={() => startEdit(log)}><Pencil size={15} /></button><button type="button" className="icon-button danger-icon" aria-label={`Delete ${log.food?.name ?? 'food log'}`} onClick={() => void deleteFoodLog(log.id)}><Trash2 size={15} /></button></div></article>
      })}</div>}
    </section>
  </div>
}