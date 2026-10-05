export type Gender = 'female' | 'male' | 'non_binary' | 'prefer_not_to_say'
export type FitnessGoal = 'weight_loss' | 'weight_gain' | 'muscle_gain' | 'maintain_weight' | 'general_fitness'
export type DietType = 'vegetarian' | 'non_vegetarian' | 'vegan' | 'other'
export type ActivityLevel = 'sedentary' | 'lightly_active' | 'moderately_active' | 'very_active' | 'extremely_active'
export type MealType = 'breakfast' | 'lunch' | 'snack' | 'dinner'
export type FoodType = 'direct' | 'raw_ingredient' | 'prepared_dish' | 'packaged'

export type Food = {
  id: string
  name: string
  brand: string | null
  source: string
  food_type: FoodType | null
  category: string | null
  seasonal_seasons: string[]
  local_regions: string[]
  is_vegetarian: boolean | null
  is_vegan: boolean | null
  allergens: string[]
  allergen_data_complete: boolean
  created_at: string
}

export type FoodNutrition = {
  id: string
  food_id: string
  calories: number
  protein_g: number
  carbs_g: number
  fat_g: number
  fiber_g: number | null
  serving_size: string
  is_default: boolean
  micronutrients: Record<string, number>
  created_at: string
}

export type Recipe = {
  id: string
  name: string
  description: string | null
  instructions: string
  servings: number
  created_at: string
}

export type RecipeIngredient = {
  id: string
  recipe_id: string
  food_id: string
  quantity_g: number
}

export type Exercise = {
  id: string
  name: string
  description: string | null
  category: 'Strength' | 'Cardio' | 'Yoga' | 'Mobility' | 'Stretching' | string | null
  difficulty: 'beginner' | 'intermediate' | 'advanced' | null
  target_areas: string[]
  fitness_goals: FitnessGoal[]
  sets: number | null
  repetitions: string | null
  duration_minutes: number | null
  rest_seconds: number | null
  safety_notes: string | null
  safety_tags: string[]
  safety_data_complete: boolean
  pregnancy_safe: boolean
  created_at: string
}

export type ExerciseVideo = {
  id: string
  exercise_id: string
  title: string
  video_url: string
  created_at: string
}

export type Profile = {
  id: string
  full_name: string
  age: number | null
  gender: Gender | null
  height_cm: number | null
  weight_kg: number | null
  activity_level: ActivityLevel | null
  fitness_goal: FitnessGoal | null
  diet_type: DietType | null
  allergies: string[]
  dietary_restrictions: string[]
  exercise_restrictions: string[]
  pregnancy_profile: boolean
  created_at: string
  updated_at: string
}

type Table<Row, Insert = Partial<Row>, Update = Partial<Row>> = {
  Row: Row
  Insert: Insert
  Update: Update
  Relationships: []
}

export interface Database {
  public: {
    Tables: {
      profiles: Table<Profile>
      user_preferences: Table<{ id: string; user_id: string; preference_key: string; preference_value: unknown; created_at: string; updated_at: string }>
      foods: Table<Food>
      food_nutrition: Table<FoodNutrition>
      recipes: Table<Recipe>
      recipe_ingredients: Table<RecipeIngredient>
      food_logs: Table<{ id: string; user_id: string; food_id: string | null; nutrition_id: string | null; label_nutrition: { calories: number; protein_g: number; carbs_g: number; fat_g: number; fiber_g: number | null; micronutrients: Record<string, number> } | null; logged_at: string; meal_type: MealType | 'other' | null; servings: number; notes: string | null; created_at: string }>
      meals: Table<{ id: string; user_id: string; name: string; description: string | null; meal_date: string | null; created_at: string }>
      recommendations: Table<{ id: string; user_id: string; category: string; title: string; details: string; created_at: string }>
      exercises: Table<Exercise>
      exercise_videos: Table<ExerciseVideo>
      water_logs: Table<{ id: string; user_id: string; amount_ml: number; logged_at: string; created_at: string }>
      kitchen_items: Table<{ id: string; user_id: string; food_id: string | null; name: string; quantity: number | null; unit: string; expires_on: string | null; updated_at: string; created_at: string }>
      grocery_items: Table<{ id: string; user_id: string; name: string; quantity: string | null; is_purchased: boolean; created_at: string }>
    }
    Views: Record<string, never>
    Functions: Record<string, never>
    Enums: Record<string, never>
    CompositeTypes: Record<string, never>
  }
}
