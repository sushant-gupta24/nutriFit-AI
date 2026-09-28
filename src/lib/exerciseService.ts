import type { ActivityLevel, Exercise, FitnessGoal } from '../types/database'

export const exerciseCategories = ['Strength', 'Cardio', 'Yoga', 'Mobility', 'Stretching'] as const
export type ExerciseCategory = typeof exerciseCategories[number]

export type ExerciseProfile = {
  age: number | null
  fitness_goal: FitnessGoal | null
  activity_level: ActivityLevel | null
  pregnancy_profile: boolean
  exercise_restrictions: string[]
}

export type ExerciseRecommendation = {
  exercise: Exercise
  why: string
}

function normalizeToken(value: string) {
  return value.trim().toLocaleLowerCase().replace(/[^a-z0-9]/g, '').replace(/s$/, '')
}

export function filterExercises(
  exercises: Exercise[],
  filters: { search?: string; category?: string; difficulty?: string },
): Exercise[] {
  const query = filters.search?.trim().toLocaleLowerCase() ?? ''
  return exercises.filter(exercise => {
    if (filters.category && exercise.category !== filters.category) return false
    if (filters.difficulty && exercise.difficulty !== filters.difficulty) return false
    if (!query) return true
    return `${exercise.name} ${exercise.description ?? ''} ${exercise.target_areas.join(' ')}`.toLocaleLowerCase().includes(query)
  })
}

function recommendationDifficulty(activity: ActivityLevel | null) {
  if (activity === 'very_active' || activity === 'extremely_active') return 'advanced'
  if (activity === 'moderately_active') return 'intermediate'
  return 'beginner'
}

function restrictionTokens(restrictions: string[]) {
  return restrictions.flatMap(restriction => {
    const tokens = restriction.toLocaleLowerCase().match(/[a-z]+/g) ?? []
    return tokens.filter(token => !['injury', 'injuries', 'pain', 'avoid', 'avoidance', 'movement'].includes(token)).map(normalizeToken)
  }).filter(Boolean)
}

export function recommendExercises(input: {
  exercises: Exercise[]
  profile: ExerciseProfile
  availableMinutes: number
  preferredCategory?: string
}): ExerciseRecommendation[] {
  if (!Number.isFinite(input.availableMinutes) || input.availableMinutes < 1 || input.availableMinutes > 240) return []
  const restrictions = restrictionTokens(input.profile.exercise_restrictions)
  const catalogSafetyTags = new Set(input.exercises.flatMap(exercise => exercise.safety_tags.map(normalizeToken)))
  if (restrictions.some(restriction => !catalogSafetyTags.has(restriction))) return []

  const level = recommendationDifficulty(input.profile.activity_level)
  const ranked = input.exercises.flatMap(exercise => {
    if (!exercise.duration_minutes || exercise.duration_minutes > input.availableMinutes) return []
    if (exercise.fitness_goals.length && input.profile.fitness_goal && !exercise.fitness_goals.includes(input.profile.fitness_goal)) return []
    if (input.preferredCategory && exercise.category !== input.preferredCategory) return []
    if (input.profile.age != null && input.profile.age < 18 && exercise.difficulty !== 'beginner') return []
    if (input.profile.pregnancy_profile && (!exercise.pregnancy_safe || ['Cardio'].includes(exercise.category ?? ''))) return []
    if (restrictions.length && (!exercise.safety_data_complete || exercise.safety_tags.some(tag => restrictions.includes(normalizeToken(tag))))) return []

    const difficultyRank = exercise.difficulty === 'beginner' ? 0 : exercise.difficulty === 'intermediate' ? 1 : 2
    const targetRank = level === 'beginner' ? difficultyRank : Math.abs(difficultyRank - (level === 'advanced' ? 2 : 1))
    const whyParts = [`It matches your ${input.profile.fitness_goal?.replaceAll('_', ' ') ?? 'general fitness'} goal.`]
    whyParts.push(`Its ${exercise.difficulty ?? 'unspecified'} difficulty is appropriate for your profile activity level.`)
    whyParts.push(`It fits your ${input.availableMinutes}-minute time window.`)
    if (restrictions.length) whyParts.push('Its catalog safety tags do not conflict with the restrictions you provided.')
    if (input.profile.pregnancy_profile) whyParts.push('It is explicitly marked pregnancy-compatible in the exercise catalog; confirm suitability with your qualified clinician.')

    return [{ exercise, why: whyParts.join(' '), rank: targetRank }]
  })

  return ranked.sort((left, right) => left.rank - right.rank || (left.exercise.duration_minutes ?? 240) - (right.exercise.duration_minutes ?? 240))
    .slice(0, 5)
    .map(({ exercise, why }) => ({ exercise, why }))
}

export function getSafeVideoUrl(value: string | null | undefined): string | null {
  if (!value) return null
  try {
    const parsed = new URL(value)
    return parsed.protocol === 'https:' ? parsed.toString() : null
  } catch {
    return null
  }
}

export function isDirectVideoFile(value: string) {
  try {
    return /\.(mp4|webm|ogg)$/i.test(new URL(value).pathname)
  } catch {
    return false
  }
}