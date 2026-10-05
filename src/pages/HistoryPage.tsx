import { useCallback, useEffect, useMemo, useState } from 'react'
import { Activity, CalendarDays, Pencil, Sparkles, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/useAuth'
import { buildWeeklyAnalysis, buildWeeklyInsights, getHistoryRange, type HistoryRangePreset, type HistoryRecord } from '../lib/analyticsService'
import { supabase } from '../lib/supabase'
import type { Food, FoodNutrition, MealType } from '../types/database'
import type { NutritionTargets } from '../lib/nutritionService'

type HistoryCatalogFood = Food & { servings: FoodNutrition[] }
type EditableLog = { food_id: string; nutrition_id: string; meal_type: MealType; servings: string; logged_at: string }

const meals: MealType[] = ['breakfast', 'lunch', 'snack', 'dinner']
const metricLabels = [
  { key: 'calories', label: 'Calories', unit: 'kcal' },
  { key: 'protein_g', label: 'Protein', unit: 'g' },
  { key: 'carbs_g', label: 'Carbohydrates', unit: 'g' },
  { key: 'fat_g', label: 'Fat', unit: 'g' },
  { key: 'fiber_g', label: 'Fibre', unit: 'g' },
] as const

function localDateTimeInput(value: string) {
  const date = new Date(value)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

function recordToHistory(log: { id: string; food_id: string | null; nutrition_id: string | null; label_nutrition: { calories: number; protein_g: number; carbs_g: number; fat_g: number; fiber_g: number | null } | null; meal_type: string | null; servings: number; logged_at: string; notes: string | null }, foodsById: Map<string, HistoryCatalogFood>, nutritionById: Map<string, FoodNutrition>, nutritionByFoodId: Map<string, FoodNutrition>): HistoryRecord {
  const food = log.food_id ? foodsById.get(log.food_id) : undefined
  const nutrition = food?.source === 'ai_estimate'
    ? undefined
    : log.nutrition_id ? nutritionById.get(log.nutrition_id) : log.food_id ? nutritionByFoodId.get(log.food_id) : undefined
  const values = log.label_nutrition ?? nutrition
  return {
    id: log.id,
    food_id: log.food_id,
    nutrition_id: log.nutrition_id,
    label_nutrition: log.label_nutrition,
    food_name: food?.name ?? log.notes ?? 'Unlinked food',
    meal_type: log.meal_type,
    servings: Number(log.servings),
    logged_at: log.logged_at,
    calories: values ? Number(values.calories) : null,
    protein_g: values ? Number(values.protein_g) : null,
    carbs_g: values ? Number(values.carbs_g) : null,
    fat_g: values ? Number(values.fat_g) : null,
    fiber_g: values?.fiber_g == null ? null : Number(values.fiber_g),
  }
}

export function HistoryPage() {
  const { user } = useAuth()
  const [preset, setPreset] = useState<HistoryRangePreset>('today')
  const [customStart, setCustomStart] = useState('')
  const [customEnd, setCustomEnd] = useState('')
  const [records, setRecords] = useState<HistoryRecord[]>([])
  const [weekRecords, setWeekRecords] = useState<HistoryRecord[]>([])
  const [catalog, setCatalog] = useState<HistoryCatalogFood[]>([])
  const [target, setTarget] = useState<NutritionTargets | null>(null)
  const [editId, setEditId] = useState('')
  const [editDraft, setEditDraft] = useState<EditableLog | null>(null)
  const [aiLoading, setAiLoading] = useState(false)
  const [aiError, setAiError] = useState('')
  const [loading, setLoading] = useState(Boolean(supabase))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(supabase ? '' : 'Connect Supabase to view your food history.')
  const [aiExplanation, setAiExplanation] = useState<{ key: string; text: string } | null>(null)
  const range = useMemo(() => getHistoryRange(preset, customStart, customEnd), [preset, customStart, customEnd])

  const loadData = useCallback(async () => {
    if (!supabase || !user) return
    if (!range) {
      setRecords([])
      setLoading(false)
      return
    }
    setLoading(true)
    setError('')
    const today = new Date()
    const weekStart = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6)
    const weekEnd = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1)
    const rangeStart = range.start < weekStart ? range.start : weekStart
    const rangeEnd = range.endExclusive > weekEnd ? range.endExclusive : weekEnd
    const [logsResult, profileResult, preferenceResult, foodResult, nutritionResult] = await Promise.all([
      supabase.from('food_logs').select('id, food_id, nutrition_id, label_nutrition, meal_type, servings, logged_at, notes').gte('logged_at', rangeStart.toISOString()).lt('logged_at', rangeEnd.toISOString()).order('logged_at', { ascending: false }).limit(3000),
      supabase.from('profiles').select('*').eq('id', user.id).maybeSingle(),
      supabase.from('user_preferences').select('preference_value').eq('user_id', user.id).eq('preference_key', 'nutrition_targets').maybeSingle(),
      supabase.from('foods').select('*').order('name'),
      supabase.from('food_nutrition').select('*'),
    ])
    if (logsResult.error || foodResult.error || nutritionResult.error) {
      setError('History could not be loaded. Check Supabase schema and access policies.')
      setLoading(false)
      return
    }
    const foods = (foodResult.data ?? []) as Food[]
    const nutritionRows = (nutritionResult.data ?? []) as FoodNutrition[]
    const nutritionByFood = new Map<string, FoodNutrition[]>()
    for (const item of nutritionRows) nutritionByFood.set(item.food_id, [...(nutritionByFood.get(item.food_id) ?? []), item])
    const foodsWithServings = foods.map(food => ({ ...food, servings: food.source === 'ai_estimate' ? [] : nutritionByFood.get(food.id) ?? [] }))
    const foodsById = new Map(foodsWithServings.map(food => [food.id, food]))
    const nutritionById = new Map(nutritionRows.map(item => [item.id, item]))
    const nutritionByFoodId = new Map([...nutritionByFood].flatMap(([foodId, options]) => options.length === 1 ? [[foodId, options[0]] as const] : []))
    const rows = (logsResult.data ?? []) as { id: string; food_id: string | null; nutrition_id: string | null; label_nutrition: { calories: number; protein_g: number; carbs_g: number; fat_g: number; fiber_g: number | null } | null; meal_type: string | null; servings: number; logged_at: string; notes: string | null }[]
    const mapped = rows.map(row => recordToHistory(row, foodsById, nutritionById, nutritionByFoodId))
    setRecords(mapped.filter(record => new Date(record.logged_at) >= range.start && new Date(record.logged_at) < range.endExclusive))
    setWeekRecords(mapped.filter(record => new Date(record.logged_at) >= weekStart && new Date(record.logged_at) < weekEnd))
    setCatalog(foodsWithServings)
    setTarget(preferenceResult.data?.preference_value as NutritionTargets | null)
    if (profileResult.error) setError('Your profile could not be loaded; weekly protein comparisons are unavailable.')
    setLoading(false)
  }, [user, range])

  useEffect(() => {
    if (!supabase || !user) return
    const timer = window.setTimeout(() => { void loadData() }, 0)
    return () => window.clearTimeout(timer)
  }, [loadData, user])

  const weekly = useMemo(() => buildWeeklyAnalysis(weekRecords, target?.protein_g ?? null), [weekRecords, target])
  const insights = useMemo(() => buildWeeklyInsights(weekly), [weekly])
  const insightKey = JSON.stringify(insights)

  async function requestAiExplanation() {
    if (!supabase || weekly.activeDays === 0) return
    setAiLoading(true)
    setAiError('')
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('nutrifit-assistant', { body: { task: 'explain_week', facts: insights } })
      if (invokeError || typeof data?.explanation !== 'string' || /\d/.test(data.explanation)) {
        setAiError(typeof data?.error === 'string' ? data.error : 'AI wording is unavailable. Your recorded-data insights remain available below.')
        return
      }
      setAiExplanation({ key: insightKey, text: data.explanation })
    } catch {
      setAiError('AI wording could not connect. Retry when the assistant service is available.')
    } finally {
      setAiLoading(false)
    }
  }

  const todayString = new Date().toISOString().slice(0, 10)
  const values = [
    { label: 'Today', value: 'today' },
    { label: 'Yesterday', value: 'yesterday' },
    { label: 'This week', value: 'this_week' },
    { label: 'Custom dates', value: 'custom' },
  ] as const

  function beginEdit(record: HistoryRecord) {
    if (record.label_nutrition) {
      setError('Package-label entries are kept as confirmed snapshots. Delete and re-add one to correct its label values.')
      return
    }
    const source = record.nutrition_id
    const food = catalog.find(item => item.id === record.food_id)
    setEditId(record.id)
    setEditDraft({
      food_id: record.food_id ?? '',
      nutrition_id: source ?? food?.servings.find(item => item.is_default)?.id ?? (food?.servings.length === 1 ? food.servings[0].id : ''),
      meal_type: meals.includes(record.meal_type as MealType) ? record.meal_type as MealType : 'lunch',
      servings: String(record.servings),
      logged_at: localDateTimeInput(record.logged_at),
    })
  }

  async function saveEdit() {
    if (!supabase || !editDraft || !editId) return
    const quantity = Number(editDraft.servings)
    if (!editDraft.food_id || !editDraft.nutrition_id || !Number.isFinite(quantity) || quantity <= 0 || quantity > 100) {
      setError('Choose a food, serving, and quantity greater than 0 and no more than 100.')
      return
    }
    const food = catalog.find(item => item.id === editDraft.food_id)
    if (!food?.servings.some(item => item.id === editDraft.nutrition_id)) {
      setError('The selected serving must belong to the selected food.')
      return
    }
    setSaving(true)
    const recordId = editId
    const { error: updateError } = await supabase.from('food_logs').update({
      food_id: editDraft.food_id,
      nutrition_id: editDraft.nutrition_id,
      meal_type: editDraft.meal_type,
      servings: quantity,
      logged_at: new Date(editDraft.logged_at).toISOString(),
    }).eq('id', recordId)
    setSaving(false)
    if (updateError) return setError(updateError.message || 'History record could not be updated.')
    setEditId('')
    setEditDraft(null)
    await loadData()
  }

  async function deleteRecord(id: string) {
    if (!supabase) return
    const { error: deleteError } = await supabase.from('food_logs').delete().eq('id', id)
    if (deleteError) setError(deleteError.message || 'History record could not be deleted.')
    else {
      setRecords(current => current.filter(record => record.id !== id))
      setWeekRecords(current => current.filter(record => record.id !== id))
      if (editId === id) { setEditId(''); setEditDraft(null) }
    }
  }

  const maxCalories = Math.max(0, ...weekly.days.map(day => day.totals.calories ?? 0))

  return <div className="history-page">
    <header className="module-heading"><div><span className="eyebrow"><CalendarDays size={14}/> FOOD HISTORY & ANALYTICS</span><h1>Your recorded patterns</h1><p>Every total below comes from saved food logs and verified catalog servings.</p></div><Link className="button button-secondary" to="/app/water">Water history <Activity size={15}/></Link></header>
    {error && <div className="alert alert-error" role="alert">{error}</div>}

    <section className="weekly-analytics">
      <div className="analytics-heading"><div><span className="eyebrow">LAST 7 DAYS</span><h2>Weekly analysis</h2></div><span className="analytics-coverage">{weekly.activeDays} active day{weekly.activeDays === 1 ? '' : 's'}</span></div>
      <div className="analytics-metric-grid">{metricLabels.map(metric => <article className="analytics-metric" key={metric.key}><span>{metric.label} average</span><strong>{weekly.averages[metric.key] == null ? '—' : `${weekly.averages[metric.key]!.toFixed(1)} ${metric.unit}`}</strong><small>{weekly.averageDays[metric.key]} complete day{weekly.averageDays[metric.key] === 1 ? '' : 's'}</small></article>)}<article className="analytics-metric"><span>Food variety</span><strong>{weekly.foodVariety}</strong><small>distinct foods logged</small></article><article className="analytics-metric"><span>Meal consistency</span><strong>{weekly.mealConsistencyPercent == null ? '—' : `${Math.round(weekly.mealConsistencyPercent)}%`}</strong><small>{weekly.activeDays ? `${weekly.consistentMealDays} of ${weekly.activeDays} active days had 3+ meals` : 'no recorded days'}</small></article></div>

      <div className="weekly-chart-section"><div className="weekly-chart-heading"><h3>Daily calories</h3><small>Only complete catalog-backed days are charted</small></div><div className="weekly-chart" role="img" aria-label="Daily calories for the last seven days">{weekly.days.map(day => { const calories = day.totals.calories; const height = calories != null && maxCalories > 0 ? Math.max(4, (calories / maxCalories) * 100) : 0; return <div className="weekly-chart-day" key={day.date}><span className="weekly-chart-value">{calories == null ? '—' : Math.round(calories)}</span><div className="weekly-chart-track"><span style={{ height: `${height}%` }} /></div><small>{new Date(`${day.date}T12:00:00`).toLocaleDateString([], { weekday: 'short' })}</small></div> })}</div></div>

      <div className="weekly-bottom-grid"><div className="top-foods"><h3>Most frequent foods</h3>{weekly.topFoods.length ? <ol>{weekly.topFoods.map(food => <li key={food.name}><span>{food.name}</span><strong>{food.count}</strong></li>)}</ol> : <p className="empty-state">No foods recorded this week.</p>}</div><div className="weekly-insights"><div className="weekly-insight-header"><h3><Sparkles size={14}/> Recorded-data insights</h3><button type="button" className="text-button" disabled={aiLoading || weekly.activeDays === 0} onClick={() => void requestAiExplanation()}>{aiLoading ? 'Rephrasing…' : aiExplanation?.key === insightKey ? 'Retry wording' : 'Rephrase with AI'}</button></div>{aiError && <p className="parser-note voice-error" role="alert">{aiError}</p>}{aiExplanation?.key === insightKey && <p className="ai-insight">AI wording: {aiExplanation.text}</p>}<ul>{insights.map(insight => <li key={insight}>{insight}</li>)}</ul><small>{aiExplanation?.key === insightKey ? 'AI only rephrases these verified facts.' : 'Rule-generated from complete recorded data. No estimates are added.'}</small></div></div>
    </section>

    <section className="history-records"><div className="analytics-heading"><div><span className="eyebrow">FOOD LOG</span><h2>History records</h2></div><span className="analytics-coverage">{records.length} record{records.length === 1 ? '' : 's'}</span></div>
      <div className="history-filter-bar"><div className="history-presets" role="group" aria-label="History date range">{values.map(item => <button key={item.value} type="button" className={preset === item.value ? 'selected' : ''} onClick={() => setPreset(item.value)}>{item.label}</button>)}</div>{preset === 'custom' && <div className="history-custom-dates"><label>From<input type="date" value={customStart} max={customEnd || todayString} onChange={event => setCustomStart(event.target.value)}/></label><label>To<input type="date" value={customEnd} min={customStart} max={todayString} onChange={event => setCustomEnd(event.target.value)}/></label></div>}</div>
      {!range && preset === 'custom' && <p className="history-empty">Choose a valid start and end date to view your records.</p>}
      {loading ? <div className="screen-state"><span className="spinner"/><p>Loading food history…</p></div> : records.length === 0 ? <p className="history-empty">No food records in this date range.</p> : <div className="history-table-wrap"><table className="history-table"><thead><tr><th>Date</th><th>Meal</th><th>Food</th><th>Quantity</th><th>Calories</th><th>Protein</th><th>Carbs</th><th>Fat</th><th>Fibre</th><th>Actions</th></tr></thead><tbody>{records.map(record => editId === record.id && editDraft ? <tr key={record.id}><td><input aria-label="Date and time" type="datetime-local" value={editDraft.logged_at} onChange={event => setEditDraft({ ...editDraft, logged_at: event.target.value })}/></td><td><select aria-label="Meal" value={editDraft.meal_type} onChange={event => setEditDraft({ ...editDraft, meal_type: event.target.value as MealType })}>{meals.map(meal => <option key={meal} value={meal}>{meal}</option>)}</select></td><td><select aria-label="Food" value={editDraft.food_id} onChange={event => { const food = catalog.find(item => item.id === event.target.value); const serving = food?.servings.find(item => item.is_default) ?? (food?.servings.length === 1 ? food.servings[0] : null); setEditDraft({ ...editDraft, food_id: event.target.value, nutrition_id: serving?.id ?? '' }) }}><option value="">Choose food</option>{catalog.filter(food => food.servings.length).map(food => <option key={food.id} value={food.id}>{food.name}</option>)}</select>{editDraft.food_id && <select aria-label="Serving" value={editDraft.nutrition_id} onChange={event => setEditDraft({ ...editDraft, nutrition_id: event.target.value })}><option value="">Choose serving</option>{(catalog.find(food => food.id === editDraft.food_id)?.servings ?? []).map(serving => <option key={serving.id} value={serving.id}>{serving.serving_size}</option>)}</select>}</td><td><input aria-label="Quantity" type="number" min="0.1" max="100" step="0.1" value={editDraft.servings} onChange={event => setEditDraft({ ...editDraft, servings: event.target.value })}/></td><td colSpan={5}>Values recalculate from the selected catalog serving.</td><td><button type="button" className="text-button" onClick={() => void saveEdit()} disabled={saving}>Save</button><button type="button" className="text-button" onClick={() => { setEditId(''); setEditDraft(null) }}>Cancel</button></td></tr> : <tr key={record.id}><td>{new Date(record.logged_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</td><td>{record.meal_type ?? '—'}</td><td>{record.food_name}</td><td>{record.servings}</td><td>{record.calories == null ? '—' : (record.calories * record.servings).toFixed(0)}</td><td>{record.protein_g == null ? '—' : (record.protein_g * record.servings).toFixed(1)}</td><td>{record.carbs_g == null ? '—' : (record.carbs_g * record.servings).toFixed(1)}</td><td>{record.fat_g == null ? '—' : (record.fat_g * record.servings).toFixed(1)}</td><td>{record.fiber_g == null ? '—' : (record.fiber_g * record.servings).toFixed(1)}</td><td><button type="button" className="icon-button" aria-label={`Edit ${record.food_name}`} onClick={() => beginEdit(record)}><Pencil size={14}/></button><button type="button" className="icon-button danger-icon" aria-label={`Delete ${record.food_name}`} onClick={() => void deleteRecord(record.id)}><Trash2 size={14}/></button></td></tr>)}</tbody></table></div>}
    </section>
  </div>
}