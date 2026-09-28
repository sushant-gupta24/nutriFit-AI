# Database Design

The schema is maintained in `supabase/schema.sql`. Existing tables are extended additively; no parallel copies are created.

## Reference catalogs

- `foods`: name, brand/source, category, diet tags, allergens and allergen completeness, plus optional season and local-region tags.
- `food_nutrition`: one or more verified serving records per food, calories/macros/fibre, optional micronutrients, and optional default serving.
- `exercises`: category, difficulty, target areas, goals, program details, safety tags/notes, and explicit pregnancy compatibility.
- `exercise_videos`: optional HTTPS video references; demo entries are not fabricated.

## Private user data

- `profiles`: account-owned nutrition, food, and exercise preferences.
- `user_preferences`: keyed saved target values and profile snapshots.
- `food_logs`: owner, food, selected `nutrition_id`, servings, meal, and timestamp.
- `water_logs`: owner, amount in ml, and timestamp.
- `kitchen_items`: owner, optional catalog link, quantity/unit, and expiry.
- `grocery_items`: owner, name, optional quantity, purchased state.
- `meals`, `recommendations`: existing owner-scoped records.

RLS uses `auth.uid()` on private rows. Food/exercise reference catalogs are read-only to browser roles. `nutrition_id` preserves the exact selected serving; historical records with ambiguous servings are treated as incomplete rather than guessed.
