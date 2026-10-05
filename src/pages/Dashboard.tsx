import { useEffect, useState } from 'react'
import { Activity, ArrowRight, CalendarDays, ChefHat, Droplets, Dumbbell, Flame, HeartPulse, History, Mic, Plus, ScanText, ShoppingBasket, Sparkles, Target, Utensils } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/useAuth'
import { calculateDashboardIntake, calculateNutritionTargets, hasNutritionTargetsChanged, saveNutritionTargetsForProfile, type DashboardFoodLog, type DashboardIntake, type NutritionTargets } from '../lib/nutritionService'
import { supabase } from '../lib/supabase'
import { buildWeeklyAnalysis, buildWeeklyInsights, type HistoryRecord } from '../lib/analyticsService'
import { calculateWaterProgress } from '../lib/waterService'
import type { Profile } from '../types/database'

const mealLabels: Record<keyof DashboardIntake['meals'], string> = {
  breakfast: 'Breakfast',
  lunch: 'Lunch',
  snack: 'Snack',
  dinner: 'Dinner',
}

export function Dashboard() {
  const { user } = useAuth()
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [target, setTarget] = useState<NutritionTargets | null>(null)
  const [intake, setIntake] = useState<DashboardIntake>(() => calculateDashboardIntake([], []))
  const [weeklyRecords, setWeeklyRecords] = useState<HistoryRecord[]>([])

  useEffect(() => {
    let active = true

    async function load() {
      if (!supabase || !user) {
        if (active) setLoading(false)
        return
      }

      const { data: profileData, error: profileError } = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle()
      if (!active) return
      if (profileError) setError('We couldn’t load your profile right now. Please refresh and try again.')
      setProfile((profileData as Profile | null) ?? null)

      const { data: preferenceData, error: preferenceError } = await supabase
        .from('user_preferences')
        .select('*')
        .eq('user_id', user.id)
        .eq('preference_key', 'nutrition_targets')
        .maybeSingle()

      if (!active) return
      if (preferenceError) setError(prev => prev || 'We couldn’t load your nutrition targets.')

      const savedTarget = preferenceData ? (preferenceData.preference_value as NutritionTargets & { source_profile?: Record<string, unknown> }) : null
      const profileReady = Boolean(profileData?.age && profileData?.gender && profileData?.height_cm && profileData?.weight_kg && profileData?.activity_level && profileData?.fitness_goal)

      if (profileReady && profileData) {
        const shouldRefresh = !savedTarget || hasNutritionTargetsChanged(profileData, savedTarget)
        if (shouldRefresh) {
          const calculated = calculateNutritionTargets({
            age: Number(profileData.age),
            gender: profileData.gender ?? 'prefer_not_to_say',
            height_cm: Number(profileData.height_cm),
            weight_kg: Number(profileData.weight_kg),
            activity_level: profileData.activity_level ?? 'moderately_active',
            fitness_goal: profileData.fitness_goal ?? 'maintain_weight',
            diet_type: profileData.diet_type ?? null,
            allergies: profileData.allergies ?? [],
            dietary_restrictions: profileData.dietary_restrictions ?? [],
          })
          setTarget(calculated)
          await saveNutritionTargetsForProfile(supabase, user.id, profileData, calculated)
        } else {
          setTarget(savedTarget)
        }
      } else {
        setTarget(null)
      }

      const todayStart = new Date()
      todayStart.setHours(0, 0, 0, 0)
      const tomorrowStart = new Date(todayStart)
      tomorrowStart.setDate(tomorrowStart.getDate() + 1)
      const weekStart = new Date(todayStart)
      weekStart.setDate(weekStart.getDate() - 6)
      const [foodLogResult, waterLogResult] = await Promise.all([
        supabase.from('food_logs').select('id, food_id, nutrition_id, label_nutrition, meal_type, servings, logged_at, notes').gte('logged_at', weekStart.toISOString()).lt('logged_at', tomorrowStart.toISOString()),
        supabase.from('water_logs').select('amount_ml').gte('logged_at', todayStart.toISOString()).lt('logged_at', tomorrowStart.toISOString()),
      ])
      if (!active) return
      if (foodLogResult.error || waterLogResult.error) {
        setError(previous => previous || 'We couldn’t load today’s food and water logs.')
      } else {
        const foodLogs = (foodLogResult.data ?? []) as { id: string; food_id: string | null; nutrition_id: string | null; label_nutrition: { calories: number; protein_g: number; carbs_g: number; fat_g: number; fiber_g: number | null } | null; meal_type: string | null; servings: number; logged_at: string; notes: string | null }[]
        const foodIds = [...new Set(foodLogs.flatMap(log => log.food_id ? [log.food_id] : []))]
        let foods: { id: string; name: string; source: string }[] = []
        let nutritionRows: { id: string; food_id: string; calories: number; protein_g: number; carbs_g: number; fat_g: number; fiber_g: number | null }[] = []

        if (foodIds.length > 0) {
          const [foodsResult, nutritionResult] = await Promise.all([
            supabase.from('foods').select('id, name, source').in('id', foodIds),
            supabase.from('food_nutrition').select('id, food_id, calories, protein_g, carbs_g, fat_g, fiber_g').in('food_id', foodIds),
          ])
          if (!active) return
          if (foodsResult.error || nutritionResult.error) {
            setError(previous => previous || 'We couldn’t load the nutrition catalog for today’s food logs.')
          } else {
            foods = (foodsResult.data ?? []) as typeof foods
            nutritionRows = (nutritionResult.data ?? []) as typeof nutritionRows
          }
        }

        const namesById = new Map(foods.map(food => [food.id, food.name]))
        const sourcesByFoodId = new Map(foods.map(food => [food.id, food.source]))
        const nutritionByFoodId = new Map<string, (typeof nutritionRows)[number]>()
        const nutritionOptionsByFoodId = new Map<string, (typeof nutritionRows)>()
        for (const row of nutritionRows) {
          nutritionOptionsByFoodId.set(row.food_id, [...(nutritionOptionsByFoodId.get(row.food_id) ?? []), row])
        }
        for (const [foodId, options] of nutritionOptionsByFoodId) {
          if (options.length === 1) nutritionByFoodId.set(foodId, options[0])
        }
        const nutritionById = new Map(nutritionRows.map(row => [row.id, row]))
        const dashboardLogs: DashboardFoodLog[] = foodLogs.map(log => {
          const nutrition = log.food_id && sourcesByFoodId.get(log.food_id) === 'ai_estimate'
            ? undefined
            : log.nutrition_id ? nutritionById.get(log.nutrition_id) : log.food_id ? nutritionByFoodId.get(log.food_id) : undefined
          const values = log.label_nutrition ?? nutrition
          const asNumber = (value: number | null | undefined) => value == null ? null : Number(value)
          return {
            id: log.id,
            name: (log.food_id && namesById.get(log.food_id)) || log.notes || 'Food entry',
            meal_type: log.meal_type,
            servings: Number(log.servings),
            calories: asNumber(values?.calories),
            protein_g: asNumber(values?.protein_g),
            carbs_g: asNumber(values?.carbs_g),
            fat_g: asNumber(values?.fat_g),
            fiber_g: asNumber(values?.fiber_g),
          }
        })
        const todayIds = new Set(foodLogs.filter(log => new Date(log.logged_at) >= todayStart && new Date(log.logged_at) < tomorrowStart).map(log => log.id))
        const todayLogs = dashboardLogs.filter(log => todayIds.has(log.id))
        setIntake(calculateDashboardIntake(todayLogs, (waterLogResult.data ?? []) as { amount_ml: number }[]))
        setWeeklyRecords(dashboardLogs.map(log => {
          const raw = foodLogs.find(entry => entry.id === log.id)
          return {
          id: log.id,
          food_id: raw?.food_id ?? null,
          nutrition_id: raw?.nutrition_id ?? null,
          label_nutrition: raw?.label_nutrition ?? null,
          food_name: log.name,
          meal_type: log.meal_type,
          servings: log.servings,
          logged_at: raw?.logged_at ?? '',
          calories: log.calories,
          protein_g: log.protein_g,
          carbs_g: log.carbs_g,
          fat_g: log.fat_g,
          fiber_g: log.fiber_g,
        }}))
      }

      setLoading(false)
    }

    void load()
    return () => { active = false }
  }, [user])

  const name = profile?.full_name || user?.user_metadata?.full_name?.split(' ')[0] || 'there'
  const metrics = [
    { label: 'Calories', unit: 'kcal', key: 'calories', current: intake.consumed.calories, incomplete: intake.incomplete.calories, target: target?.calories ?? 0, color: 'mint' },
    { label: 'Protein', unit: 'g', key: 'protein_g', current: intake.consumed.protein_g, incomplete: intake.incomplete.protein_g, target: target?.protein_g ?? 0, color: 'lilac' },
    { label: 'Carbohydrates', unit: 'g', key: 'carbs_g', current: intake.consumed.carbs_g, incomplete: intake.incomplete.carbs_g, target: target?.carbs_g ?? 0, color: 'peach' },
    { label: 'Fat', unit: 'g', key: 'fat_g', current: intake.consumed.fat_g, incomplete: intake.incomplete.fat_g, target: target?.fat_g ?? 0, color: 'blue' },
    { label: 'Fibre', unit: 'g', key: 'fiber_g', current: intake.consumed.fiber_g, incomplete: intake.incomplete.fiber_g, target: target?.fiber_g ?? 0, color: 'green' },
    { label: 'Water', unit: 'ml', key: 'water_ml', current: intake.water_ml, incomplete: false, target: target?.water_ml ?? 0, color: 'cyan' },
  ] as const
  const mealGroups = Object.entries(intake.meals).map(([meal, data]) => ({ meal, label: mealLabels[meal as keyof typeof mealLabels], ...data }))
  const weekly = buildWeeklyAnalysis(weeklyRecords, target?.protein_g ?? null)
  const waterTarget = target?.water_ml ?? null
  const waterProgress = calculateWaterProgress([{ amount_ml: intake.water_ml }], waterTarget)
  const weeklyInsights = buildWeeklyInsights(weekly)

  return <div className="dashboard-page"><div className="welcome-row"><div><span className="eyebrow"><CalendarDays size={14} /> YOUR WELLNESS OVERVIEW</span><h1>Good to see you, {name}<span className="wave"> ✦</span></h1><p>A healthier routine starts with small, consistent choices.</p></div><Link to="/app/profile" className="button button-secondary">Update profile <ArrowRight size={16} /></Link></div>
    {error && <div className="alert alert-error" role="alert">{error}</div>}
    {loading ? <div className="screen-state"><span className="spinner" /><p>Loading your dashboard…</p></div> : <>
      <section className="welcome-banner"><div className="welcome-copy"><span className="banner-kicker"><Sparkles size={14} /> YOUR PERSONAL STARTING POINT</span><h2>Build a routine that feels<br className="desktop-break" /> good for <em>you.</em></h2><p>{target ? `Estimated daily targets are ready for your ${profile?.fitness_goal?.replaceAll('_', ' ') ?? 'current'} focus.` : 'Complete your profile and nutrition test to unlock your personalized targets.'}</p><Link to={target ? '/app/nutrition-test' : '/app/profile'} className="button button-dark">{target ? 'Review nutrition plan' : 'Complete your profile'} <ArrowRight size={16} /></Link></div><div className="banner-art" aria-hidden="true"><div className="art-ring ring-one"/><div className="art-ring ring-two"/><div className="art-leaf"><Utensils size={45} strokeWidth={1.25}/></div><span className="art-chip chip-top">A little better, daily</span><span className="art-chip chip-bottom">Made for your goals</span><div className="art-spark spark-one">✳</div><div className="art-spark spark-two">✦</div></div></section>

      <section className="section-heading"><div><span className="eyebrow">YOUR JOURNEY</span><h2>Daily nutrition overview</h2></div><Link to="/app/nutrition-test" className="text-link">Refresh plan <ArrowRight size={15}/></Link></section>

      <div className="stat-grid dashboard-metric-grid">
        {metrics.map(metric => {
          const percent = metric.target > 0 ? Math.min((metric.current / metric.target) * 100, 100) : 0
          return <article key={metric.label} className="stat-card metric-card"><span className={`stat-icon ${metric.color}`}>
            {metric.label === 'Calories' ? <Flame size={19} /> : metric.label === 'Protein' ? <Target size={19} /> : metric.label === 'Carbohydrates' ? <HeartPulse size={19} /> : metric.label === 'Fat' ? <Activity size={19} /> : metric.label === 'Fibre' ? <LeafIcon /> : <Droplets size={19} />}
          </span><span className="stat-label">{metric.label.toUpperCase()}</span><strong>{metric.incomplete ? '≥' : ''}{Math.round(metric.current)} / {metric.target} {metric.unit}</strong><div className="metric-progress"><span style={{ width: `${percent}%` }} /></div><p>{metric.incomplete ? 'Partial catalog data' : metric.target > 0 ? `${Math.round(percent)}% of target` : 'Set a target to begin'}</p></article>
        })}
      </div>

      <section className="quick-actions-panel"><div className="section-heading"><div><span className="eyebrow">QUICK ACTIONS</span><h2>Today’s flow</h2></div></div><div className="quick-actions-grid">
        <Link className="action-button" to="/app/food"><Plus size={16} /> Add Food</Link>
        <Link className="action-button" to="/app/food#scan-food"><ScanText size={16} /> Scan Food</Link>
        <Link className="action-button" to="/app/food#voice-input"><Mic size={16} /> Voice Input</Link>
        <Link className="action-button" to="/app/kitchen"><ChefHat size={16} /> My Kitchen</Link>
        <Link className="action-button" to="/app/assistant"><Utensils size={16} /> What Can I Cook?</Link>
        <Link className="action-button" to="/app/exercise"><Dumbbell size={16} /> Exercise</Link>
        <Link className="action-button" to="/app/exercise?category=Yoga"><HeartPulse size={16} /> Yoga</Link>
        <Link className="action-button" to="/app/water"><Droplets size={16} /> Water</Link>
        <Link className="action-button" to="/app/history"><History size={16} /> History</Link>
        <Link className="action-button" to="/app/grocery"><ShoppingBasket size={16} /> Grocery</Link>
      </div></section>

      <section className="dashboard-tracking-row"><article className="dashboard-water-card"><div><span className="eyebrow"><Droplets size={13}/> WATER TODAY</span><strong>{waterProgress.consumedMl} / {waterProgress.targetMl ?? '—'} ml</strong><small>{waterProgress.targetMl == null ? 'Complete your nutrition test for a target.' : `${Math.round(waterProgress.progressPercent ?? 0)}% of estimated target`}</small></div><div className="metric-progress"><span style={{ width: `${waterProgress.progressPercent ?? 0}%` }}/></div><Link className="text-link" to="/app/water">Log water <ArrowRight size={14}/></Link></article><article className="dashboard-week-card"><div><span className="eyebrow">WEEKLY SUMMARY</span><strong>{weekly.activeDays ? `${weekly.activeDays} active days · ${weekly.foodVariety} foods` : 'No weekly food history yet'}</strong><small>{weekly.averages.calories == null ? 'Complete catalog-backed averages are not available yet.' : `${weekly.averages.calories.toFixed(0)} kcal and ${weekly.averages.protein_g?.toFixed(1) ?? '—'} g protein average per complete day`}</small></div><p>{weeklyInsights[0]}</p><Link className="text-link" to="/app/history">View analytics <ArrowRight size={14}/></Link></article><article className="dashboard-recommendation-link"><span className="eyebrow"><ChefHat size={13}/> PERSONALIZED MEALS</span><p>Use your profile, kitchen, and food history for current meal ideas.</p><Link className="button button-secondary" to="/app/kitchen">Open meal ideas <ArrowRight size={14}/></Link></article></section>

      <section className="meals-panel"><div className="section-heading"><div><span className="eyebrow">TODAY'S MEALS</span><h2>Logged intake</h2></div></div><div className="meal-grid">{mealGroups.map(group => <article key={group.meal} className="meal-card"><div className="meal-header"><h3>{group.label}</h3><span>{group.entries.length} item{group.entries.length === 1 ? '' : 's'}</span></div>{group.entries.length === 0 ? <p className="empty-state">No foods logged yet.</p> : <ul className="meal-list">{group.entries.map(entry => <li key={entry.id}><div><strong>{entry.name}</strong><small>{entry.calories == null || entry.protein_g == null ? 'Nutrition data unavailable' : `${Math.round(entry.calories * entry.servings)} kcal · ${Math.round(entry.protein_g * entry.servings)}g protein`}</small></div><span>{group.label}</span></li>)}</ul>}<div className="meal-totals"><span>{group.incomplete.calories ? '≥' : ''}{Math.round(group.totals.calories)} kcal</span><span>{group.incomplete.protein_g ? '≥' : ''}{Math.round(group.totals.protein_g)}g P</span><span>{group.incomplete.carbs_g ? '≥' : ''}{Math.round(group.totals.carbs_g)}g C</span><span>{group.incomplete.fat_g ? '≥' : ''}{Math.round(group.totals.fat_g)}g F</span><span>{group.incomplete.fiber_g ? '≥' : ''}{Math.round(group.totals.fiber_g)}g fibre</span></div>{Object.values(group.incomplete).some(Boolean) && <small className="meal-data-note">Partial totals: some logged foods have no catalog nutrition data.</small>}</article>)}</div></section>

      <section className="next-step-card"><div className="next-step-icon"><Activity size={20}/></div><div><strong>One step at a time</strong><p>Keep your meals, water, and movement aligned with your target and review your plan regularly.</p></div><Link to="/app/nutrition-test" className="button button-plain">Take nutrition test <ArrowRight size={15}/></Link></section>
    </>}
  </div>
}

function LeafIcon() {
  return <span className="leaf-inline" aria-hidden="true">◌</span>
}
