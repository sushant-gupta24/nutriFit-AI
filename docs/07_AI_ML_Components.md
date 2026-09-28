# AI and ML Components

## Deterministic algorithms

`nutritionService.ts` calculates estimated energy/macronutrient targets from profile fields using Mifflin-St Jeor, activity multipliers, and documented goal adjustments. `foodService.ts` scales catalog nutrient records by serving quantity. Dashboard/history aggregates are derived from persisted logs. Missing catalog values remain missing.

## AI language and vision

The optional `nutrifit-assistant` Supabase Edge Function supports:

- Parsing meal text into candidate food IDs/names, quantities, and confidence.
- Recognizing food names and quantity guesses from a bounded uploaded image.
- Rephrasing already computed weekly insights without adding statistics.
- Natural-language answers using RLS-loaded user data.

Text/image candidates require user review before a separate food-log insert. Nutrition always comes from `food_nutrition`. AI/provider secrets are server-side. Without the function/provider, local text parsing or structured-data answers remain available where implemented.

## Rule-based recommendations

Pantry meal combinations and exercise suggestions use explicit TypeScript rules, profile fields, targets/history, diet/allergy/safety tags, available time, and pantry state. The UI can explain the rule inputs. These rules are not ML.

## Future ML

No model was trained or deployed. A future model could implement the recommendation service boundary after evaluation for quality, safety, fairness, consent, and monitoring. It must not replace verified nutrition data or safety constraints.
