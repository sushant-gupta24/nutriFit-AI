export type HistoryRangePreset = 'today' | 'yesterday' | 'this_week' | 'custom'
export type HistoryRange = { start: Date; endExclusive: Date }

export type HistoryRecord = {
  id: string
  food_id: string | null
  nutrition_id?: string | null
  label_nutrition?: { calories: number; protein_g: number; carbs_g: number; fat_g: number; fiber_g: number | null } | null
  food_name: string
  meal_type: string | null
  servings: number
  logged_at: string
  calories: number | null
  protein_g: number | null
  carbs_g: number | null
  fat_g: number | null
  fiber_g: number | null
}

export type WeeklyMetric = 'calories' | 'protein_g' | 'carbs_g' | 'fat_g' | 'fiber_g'

export type WeeklyAnalysis = {
  days: {
    date: string
    totals: Record<WeeklyMetric, number | null>
    mealCount: number
    entryCount: number
  }[]
  averages: Record<WeeklyMetric, number | null>
  averageDays: Record<WeeklyMetric, number>
  activeDays: number
  foodVariety: number
  topFoods: { name: string; count: number }[]
  consistentMealDays: number
  mealConsistencyPercent: number | null
  daysBelowProteinTarget: number | null
  proteinTargetDays: number
}

const metricKeys: WeeklyMetric[] = ['calories', 'protein_g', 'carbs_g', 'fat_g', 'fiber_g']

function localDate(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

function dateKey(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function getHistoryRange(
  preset: HistoryRangePreset,
  customStart: string,
  customEnd: string,
  now = new Date(),
): HistoryRange | null {
  const today = localDate(now)
  if (preset === 'today') return { start: today, endExclusive: new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1) }
  if (preset === 'yesterday') {
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1)
    return { start, endExclusive: today }
  }
  if (preset === 'this_week') {
    const weekdayOffset = (today.getDay() + 6) % 7
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - weekdayOffset)
    return { start, endExclusive: new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1) }
  }
  if (!customStart || !customEnd) return null
  if (!/^\d{4}-\d{2}-\d{2}$/.test(customStart) || !/^\d{4}-\d{2}-\d{2}$/.test(customEnd)) return null
  const startParts = customStart.split('-').map(Number)
  const endParts = customEnd.split('-').map(Number)
  if (startParts.length !== 3 || endParts.length !== 3 || [...startParts, ...endParts].some(value => !Number.isInteger(value))) return null
  const start = new Date(startParts[0], startParts[1] - 1, startParts[2])
  const end = new Date(endParts[0], endParts[1] - 1, endParts[2])
  if (startParts[1] < 1 || startParts[1] > 12 || endParts[1] < 1 || endParts[1] > 12
    || start.getFullYear() !== startParts[0] || start.getMonth() !== startParts[1] - 1 || start.getDate() !== startParts[2]
    || end.getFullYear() !== endParts[0] || end.getMonth() !== endParts[1] - 1 || end.getDate() !== endParts[2]
    || start > end) return null
  return { start, endExclusive: new Date(end.getFullYear(), end.getMonth(), end.getDate() + 1) }
}

export function buildWeeklyAnalysis(records: HistoryRecord[], proteinTarget: number | null, now = new Date()): WeeklyAnalysis {
  const today = localDate(now)
  const firstDay = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6)
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(firstDay.getFullYear(), firstDay.getMonth(), firstDay.getDate() + index)
    const key = dateKey(date)
    const entries = records.filter(record => dateKey(new Date(record.logged_at)) === key)
    const totals = Object.fromEntries(metricKeys.map(metric => {
      const complete = entries.length > 0 && entries.every(entry => typeof entry[metric] === 'number' && Number.isFinite(entry[metric]))
      return [metric, complete ? entries.reduce((sum, entry) => sum + (entry[metric] as number) * entry.servings, 0) : null]
    })) as Record<WeeklyMetric, number | null>
    return { date: key, totals, mealCount: new Set(entries.map(entry => entry.meal_type).filter(Boolean)).size, entryCount: entries.length }
  })

  const averages = {} as Record<WeeklyMetric, number | null>
  const averageDays = {} as Record<WeeklyMetric, number>
  for (const metric of metricKeys) {
    const completeDays = days.flatMap(day => day.totals[metric] == null ? [] : [day.totals[metric] as number])
    averageDays[metric] = completeDays.length
    averages[metric] = completeDays.length ? completeDays.reduce((sum, value) => sum + value, 0) / completeDays.length : null
  }

  const activeDays = days.filter(day => day.entryCount > 0).length
  const uniqueFoods = new Set(records.map(record => record.food_id ?? record.food_name.toLocaleLowerCase()).filter(Boolean))
  const foodCounts = new Map<string, { name: string; count: number }>()
  for (const record of records) {
    const key = record.food_id ?? record.food_name.toLocaleLowerCase()
    const current = foodCounts.get(key) ?? { name: record.food_name, count: 0 }
    current.count += 1
    foodCounts.set(key, current)
  }
  const activeDayRows = days.filter(day => day.entryCount > 0)
  const consistentMealDays = activeDayRows.filter(day => day.mealCount >= 3).length
  const targetDays = proteinTarget == null ? null : days.filter(day => day.totals.protein_g != null).length
  const belowTargetDays = proteinTarget == null ? null : days.filter(day => day.totals.protein_g != null && (day.totals.protein_g as number) < proteinTarget).length

  return {
    days,
    averages,
    averageDays,
    activeDays,
    foodVariety: uniqueFoods.size,
    topFoods: [...foodCounts.values()].sort((left, right) => right.count - left.count || left.name.localeCompare(right.name)).slice(0, 5),
    consistentMealDays,
    mealConsistencyPercent: activeDays ? (consistentMealDays / activeDays) * 100 : null,
    daysBelowProteinTarget: belowTargetDays,
    proteinTargetDays: targetDays ?? 0,
  }
}

export function buildWeeklyInsights(analysis: WeeklyAnalysis): string[] {
  if (analysis.activeDays === 0) return ['No food history is recorded for this week yet. Log meals to build a weekly analysis.']
  const insights: string[] = []
  if (analysis.averages.protein_g == null) {
    insights.push('Protein averages are unavailable because there are no complete catalog-backed days.')
  } else if (analysis.daysBelowProteinTarget != null && analysis.proteinTargetDays > 0) {
    insights.push(analysis.daysBelowProteinTarget > 0
      ? `Protein was below your saved target on ${analysis.daysBelowProteinTarget} of ${analysis.proteinTargetDays} complete days.`
      : `Protein met or exceeded your saved target on all ${analysis.proteinTargetDays} complete days.`)
  }
  insights.push(`You logged ${analysis.foodVariety} distinct foods across ${analysis.activeDays} active days.`)
  if (analysis.mealConsistencyPercent != null) insights.push(`Three or more meal types were logged on ${analysis.consistentMealDays} of ${analysis.activeDays} active days.`)
  return insights
}