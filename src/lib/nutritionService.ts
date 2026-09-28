import type { ActivityLevel, DietType, FitnessGoal, Gender, Profile } from '../types/database'

export type NutritionInput = {
  age: number
  gender: Gender | 'prefer_not_to_say'
  height_cm: number
  weight_kg: number
  activity_level: ActivityLevel
  fitness_goal: FitnessGoal
  diet_type?: DietType | null
  allergies?: string[]
  dietary_restrictions?: string[]
}

export type NutritionTargets = {
  calories: number
  protein_g: number
  carbs_g: number
  fat_g: number
  fiber_g: number
  water_ml: number
  micronutrients: {
    iron_mg: number
    calcium_mg: number
    vitamin_d_iu: number
    vitamin_b12_mcg: number
  }
  estimate_note: string
}

export type NutritionValidationResult = {
  valid: boolean
  errors: string[]
  normalized: NutritionInput | null
}

export type DashboardMealType = 'breakfast' | 'lunch' | 'snack' | 'dinner'

export type DashboardFoodLog = {
  id: string
  name: string
  meal_type: string | null
  servings: number
  calories: number | null
  protein_g: number | null
  carbs_g: number | null
  fat_g: number | null
  fiber_g: number | null
}

export type DashboardIntake = {
  consumed: Omit<NutritionTargets, 'micronutrients' | 'estimate_note' | 'water_ml'>
  water_ml: number
  incomplete: Record<'calories' | 'protein_g' | 'carbs_g' | 'fat_g' | 'fiber_g', boolean>
  meals: Record<DashboardMealType, {
    entries: DashboardFoodLog[]
    totals: Omit<NutritionTargets, 'micronutrients' | 'estimate_note' | 'water_ml'>
    incomplete: Record<'calories' | 'protein_g' | 'carbs_g' | 'fat_g' | 'fiber_g', boolean>
  }>
}

const dashboardMealTypes: DashboardMealType[] = ['breakfast', 'lunch', 'snack', 'dinner']
const dashboardNutrients = ['calories', 'protein_g', 'carbs_g', 'fat_g', 'fiber_g'] as const

function emptyNutritionTotals() {
  return { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0 }
}

function emptyIncompleteFlags() {
  return { calories: false, protein_g: false, carbs_g: false, fat_g: false, fiber_g: false }
}

export function calculateDashboardIntake(foodLogs: DashboardFoodLog[], waterLogs: { amount_ml: number }[]): DashboardIntake {
  const consumed = emptyNutritionTotals()
  const incomplete = emptyIncompleteFlags()
  const meals: DashboardIntake['meals'] = {
    breakfast: { entries: [], totals: emptyNutritionTotals(), incomplete: emptyIncompleteFlags() },
    lunch: { entries: [], totals: emptyNutritionTotals(), incomplete: emptyIncompleteFlags() },
    snack: { entries: [], totals: emptyNutritionTotals(), incomplete: emptyIncompleteFlags() },
    dinner: { entries: [], totals: emptyNutritionTotals(), incomplete: emptyIncompleteFlags() },
  }

  for (const log of foodLogs) {
    const meal = dashboardMealTypes.includes(log.meal_type as DashboardMealType)
      ? log.meal_type as DashboardMealType
      : null
    const validServings = Number.isFinite(log.servings) && log.servings > 0
    if (meal) meals[meal].entries.push(log)

    for (const nutrient of dashboardNutrients) {
      const value = log[nutrient]
      const known = validServings && typeof value === 'number' && Number.isFinite(value) && value >= 0
      if (!known) {
        incomplete[nutrient] = true
        if (meal) meals[meal].incomplete[nutrient] = true
        continue
      }

      const amount = value * log.servings
      consumed[nutrient] += amount
      if (meal) meals[meal].totals[nutrient] += amount
    }
  }

  const water_ml = waterLogs.reduce((total, log) => (
    Number.isFinite(log.amount_ml) && log.amount_ml > 0 ? total + log.amount_ml : total
  ), 0)

  return { consumed, water_ml, incomplete, meals }
}

const activityMultipliers: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  lightly_active: 1.375,
  moderately_active: 1.55,
  very_active: 1.725,
  extremely_active: 1.9,
}

const goalAdjustment: Record<FitnessGoal, number> = {
  weight_loss: 0.82,
  weight_gain: 1.1,
  muscle_gain: 1.15,
  maintain_weight: 1,
  general_fitness: 0.96,
}

function roundTo(value: number, digits = 0) {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

export function validateNutritionFormData(input: Partial<NutritionInput>): NutritionValidationResult {
  const errors: string[] = []
  const age = Number(input.age)
  const height = Number(input.height_cm)
  const weight = Number(input.weight_kg)

  if (!Number.isFinite(age) || age < 13 || age > 120) {
    errors.push('Age must be between 13 and 120 years.')
  }

  if (!['female', 'male', 'non_binary', 'prefer_not_to_say'].includes(input.gender ?? '')) {
    errors.push('Please select a gender value.')
  }

  if (!Number.isFinite(height) || height < 90 || height > 250) {
    errors.push('Height must be between 90 and 250 cm.')
  }

  if (!Number.isFinite(weight) || weight < 25 || weight > 350) {
    errors.push('Weight must be between 25 and 350 kg.')
  }

  if (!input.activity_level || !activityMultipliers[input.activity_level]) {
    errors.push('Please choose an activity level.')
  }

  if (!input.fitness_goal || !goalAdjustment[input.fitness_goal]) {
    errors.push('Please choose a fitness goal.')
  }

  if (input.diet_type && !['vegetarian', 'non_vegetarian', 'vegan', 'other'].includes(input.diet_type)) {
    errors.push('Please choose a valid diet type.')
  }

  if (Array.isArray(input.allergies) && input.allergies.some(item => typeof item !== 'string' || item.trim().length === 0)) {
    errors.push('Allergies must be provided as text entries only.')
  }

  if (Array.isArray(input.dietary_restrictions) && input.dietary_restrictions.some(item => typeof item !== 'string' || item.trim().length === 0)) {
    errors.push('Dietary restrictions must be provided as text entries only.')
  }

  const normalized: NutritionInput | null = errors.length === 0
    ? {
        age: Number(age),
        gender: input.gender as Gender,
        height_cm: Number(height),
        weight_kg: Number(weight),
        activity_level: input.activity_level as ActivityLevel,
        fitness_goal: input.fitness_goal as FitnessGoal,
        diet_type: input.diet_type ?? null,
        allergies: Array.isArray(input.allergies) ? input.allergies.map(item => item.trim()).filter(Boolean) : [],
        dietary_restrictions: Array.isArray(input.dietary_restrictions) ? input.dietary_restrictions.map(item => item.trim()).filter(Boolean) : [],
      }
    : null

  return { valid: errors.length === 0, errors, normalized }
}

export function calculateNutritionTargets(input: NutritionInput): NutritionTargets {
  const validation = validateNutritionFormData(input)
  if (!validation.valid || !validation.normalized) {
    throw new Error(`Invalid nutrition input: ${validation.errors.join(' ')}`)
  }

  const { age, gender, height_cm, weight_kg, activity_level, fitness_goal } = validation.normalized

  const bmr = gender === 'male'
    ? 10 * weight_kg + 6.25 * height_cm - 5 * age + 5
    : gender === 'female'
      ? 10 * weight_kg + 6.25 * height_cm - 5 * age - 161
      : 10 * weight_kg + 6.25 * height_cm - 5 * age - 78

  const maintenanceCalories = roundTo(bmr * activityMultipliers[activity_level], 0)
  const calories = Math.round(maintenanceCalories * goalAdjustment[fitness_goal])

  const proteinBase = fitness_goal === 'weight_loss' ? 1.9 : fitness_goal === 'muscle_gain' ? 2.1 : 1.7
  const protein_g = Math.round(weight_kg * proteinBase)

  const carbs_g = Math.max(150, Math.round((calories * 0.45) / 4))
  const fat_g = Math.max(35, Math.round((calories * 0.25) / 9))
  const fiber_g = Math.max(20, Math.round(weight_kg * 0.3))
  const water_ml = Math.round(weight_kg * 35)

  const micronutrients = {
    iron_mg: gender === 'female' ? 18 : 8,
    calcium_mg: 1000,
    vitamin_d_iu: 600,
    vitamin_b12_mcg: 2.4,
  }

  return {
    calories,
    protein_g,
    carbs_g,
    fat_g,
    fiber_g,
    water_ml,
    micronutrients,
    estimate_note: 'Estimated using a Mifflin-St Jeor BMR calculation, an activity factor, and a goal adjustment. These targets are estimates and not medical advice.',
  }
}

export async function saveNutritionTargetsForProfile(
  supabaseClient: { from: (table: string) => any },
  userId: string,
  profile: Partial<Profile>,
  target: NutritionTargets,
) {
  if (!supabaseClient || !userId) {
    throw new Error('Supabase is not configured. Connect it before saving nutrition targets.')
  }

  const sourceProfile = {
    age: profile.age ?? null,
    gender: profile.gender ?? null,
    height_cm: profile.height_cm ?? null,
    weight_kg: profile.weight_kg ?? null,
    activity_level: profile.activity_level ?? null,
    fitness_goal: profile.fitness_goal ?? null,
  }

  const payload = {
    user_id: userId,
    preference_key: 'nutrition_targets',
    preference_value: {
      ...target,
      source_profile: sourceProfile,
      updated_at: new Date().toISOString(),
    },
    updated_at: new Date().toISOString(),
  }

  const { error } = await supabaseClient.from('user_preferences').upsert(payload, { onConflict: 'user_id, preference_key' })

  if (error) {
    throw new Error(error.message || 'We could not save your nutrition targets.')
  }
}

export function buildNutritionProfileSnapshot(profile: Profile | null | undefined) {
  if (!profile) return null
  return {
    age: profile.age,
    gender: profile.gender,
    height_cm: profile.height_cm,
    weight_kg: profile.weight_kg,
    activity_level: profile.activity_level,
    fitness_goal: profile.fitness_goal,
  }
}

export function hasNutritionTargetsChanged(
  currentProfile: Profile | null | undefined,
  savedTarget: { source_profile?: Record<string, unknown>; updated_at?: string } | null | undefined,
) {
  if (!currentProfile) return false
  const snapshot = buildNutritionProfileSnapshot(currentProfile)
  if (!snapshot) return false
  const source = savedTarget?.source_profile ?? null
  if (!source) return true

  return JSON.stringify(source) !== JSON.stringify(snapshot)
}
