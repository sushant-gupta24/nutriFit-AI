# NutriFit AI

NutriFit AI is a responsive, full-stack wellness application with Supabase email authentication, protected application routes, nutrition assessment, catalog-backed food logging, kitchen management, and explainable meal recommendations.
The experience is designed to support wellness decisions, not replace advice from a qualified clinician. AI-generated or nutrition estimates added later should be clearly labeled and reviewed before being presented as health guidance.

## Project objective

Provide one secure place for a person to record meals and water, review history, manage kitchen/grocery items, and explore nutrition and movement suggestions based on their profile and actual saved data.

## Problem statement

Food, hydration, meal planning, and movement are often tracked in separate tools. NutriFit AI connects those workflows while keeping nutrition values sourced, estimates transparent, and uncertain AI detections under user confirmation.

## Feature summary

- Supabase email/password auth, recovery, profile, and nutrition assessment.
- Deterministic nutrition estimates and catalog-backed food logging, image/text candidate confirmation, and optional browser voice input.
- Daily dashboard, food history, weekly analysis, water logs, pantry, grocery list, seasonal catalog tags, and nearby Places results.
- Searchable exercise/yoga library with safety-aware rule-based suggestions and optional licensed video links.

Presentation documents: [project overview](docs/01_Project_Overview.md), [problem statement](docs/02_Problem_Statement.md), [objectives](docs/03_Objectives.md), [technology stack](docs/04_Technology_Stack.md), [system architecture](docs/05_System_Architecture.md), [database design](docs/06_Database_Design.md), [AI/ML components](docs/07_AI_ML_Components.md), [features](docs/08_Features.md), [testing](docs/09_Testing.md), and [future scope](docs/10_Future_Scope.md).

## Technology
- React 19, TypeScript, Vite
- Tailwind CSS 4, with accessible responsive product styling
- React Router for public and protected routes
- Supabase Auth and PostgreSQL, with Row Level Security
- Lucide icons

## Run locally
1. Install Node.js 20.19+ or 22.12+ and npm.
2. Install project dependencies with `npm install`.
3. Copy `.env.example` to `.env.local` and fill in your Supabase project values.
4. Apply the SQL in `supabase/schema.sql` to the Supabase project (instructions below).
5. In the Supabase dashboard, configure the Auth URL allow list as described below.
6. Start the Vite development server with `npm run dev` and open the local URL printed in the terminal.
Useful scripts:

- `npm run dev` — Vite development server.
- `npm run typecheck` — TypeScript project checks.
- `npm run lint` — Oxlint.
- `npm test` — all Node.js unit tests.
- `npm run build` — TypeScript checks and production build.
- `npm run preview` — serve the built app locally for a production smoke test.

## Environment variables
| Variable | Purpose |
| --- | --- |
| `VITE_SUPABASE_URL` | Supabase project URL from **Project Settings → API**. |
| `VITE_SUPABASE_ANON_KEY` | Supabase publishable/anon key from **Project Settings → API**. |

Both browser variables must be real, syntactically valid Supabase values. Empty, malformed, or obvious placeholder values are treated as unconfigured. Optional provider secrets (`OPENAI_API_KEY`, `OPENAI_MODEL`, `GOOGLE_MAPS_API_KEY`, `APP_ORIGIN`) belong only in Supabase Edge Function secrets, never in `VITE_` variables.

Only the public Supabase URL and publishable/anon key belong in the browser. **Never** put a Supabase service-role key, database password, model API key, or other secret in a `VITE_` variable or commit it to source control. Server-side AI integrations should be implemented later behind a trusted server or Supabase Edge Function. `.env*` files are git-ignored except `.env.example`.
Without configured Supabase variables, the public landing page remains usable, and the sign-up/login forms explain that authentication must be configured. Authentication and private profile storage do not work until Supabase is connected.

## Supabase setup
1. Create a Supabase project and copy its Project URL and publishable/anon key into `.env.local`.
2. Open the project’s **SQL Editor**, paste and run [`supabase/schema.sql`](supabase/schema.sql) for a new project. This creates the profile trigger, reference catalogs, private user tables, indexes, checks, and RLS policies. For an existing project, apply the forward migrations described below in timestamp order; review all migrations deliberately after production data exists.
3. Under **Authentication → URL Configuration**, set the local development URL (for example, `http://localhost:5173`) as the Site URL and add the following Redirect URLs:
  - `http://localhost:5173/**`
  - `http://localhost:4173/**` (optional preview server)
  - Your deployed app origin and its redirect paths when deploying.
4. Under **Authentication → Providers → Email**, enable Email. Choose whether to require email confirmation. With confirmation enabled, users confirm via the emailed link and then log in to finish their profile. Password recovery redirects to `/reset-password`.
5. Restart Vite after changing `.env.local`.

On signup, a database trigger creates a profile row from the authenticated user's name metadata. The protected profile form collects the remaining fields and saves them against `auth.users.id`. Returning users without a completed profile go to onboarding after login.
## Database and access control

The schema includes `profiles`, `user_preferences`, `foods`, `food_nutrition`, `food_logs`, `meals`, `recommendations`, `exercises`, `exercise_videos`, `water_logs`, `kitchen_items`, and `grocery_items`. Food and exercise catalogs are read-only to browser clients; private user-owned tables use RLS ownership checks against `auth.uid()`. Row ownership is also enforced by foreign keys and profile numeric constraints. The browser client uses only the Supabase anon/publishable key—RLS is the security boundary, not client-side filtering.
For a two-user RLS smoke test, create two separate confirmed test accounts, save a profile and at least one row in a private table for each, and authenticate as each user independently. Queries for `profiles`, `food_logs`, `meals`, `recommendations`, `water_logs`, `kitchen_items`, and `grocery_items` must return only the active account’s rows. Attempting to insert/update a row using the other account’s UUID must be rejected. Also inspect **Database → Policies** in Supabase and keep these tests in the deployment checklist.

## Included application routes
- `/` — product landing page and feature overview.
- `/signup`, `/login`, `/forgot-password`, `/reset-password` — Supabase email/password and recovery flows.
- `/app/dashboard` — protected wellness overview.
- `/app/profile` — validated create/read/update profile, protected by Supabase session and RLS.
- `/app/nutrition-test` — validated nutrition profile assessment and estimate persistence.
- `/app/food` — verified catalog search, selected serving, food logging/edit/delete, and confirm-before-save text candidates.
- `/app/kitchen` — owner-scoped ingredient availability and rule-based meal suggestions/replacements.
- `/app/exercise`, `/app/exercise/:exerciseId` — searchable exercise catalog, detail pages, safety-aware recommendations, and optional licensed demo videos.
- `/app/assistant` — structured-data answers and optional server-side AI language assistance.
- `/app/history` — local-date food history, editable/deletable log rows, weekly analysis, food variety, and meal consistency.
- `/app/water` — daily target progress and editable/deletable 30-day water history.
- `/app/grocery` — owner-scoped list with quantity/purchase editing and review-before-add meal ingredients.
- `/app/seasonal` — food catalog entries tagged by season and region, without claims of current availability.
- `/app/shops` — nearby Places results and a proxied map image when Maps credentials and location permission are available.

## Nutrition calculation logic
The dashboard and nutrition test use a deterministic nutrition service located in `src/lib/nutritionService.ts`.

Calculation flow:
1. Convert the profile into a validated nutrition input, rejecting unrealistic values such as age outside 13–120, height outside 90–250 cm, or weight outside 25–350 kg.
2. Calculate a resting energy estimate with the Mifflin-St Jeor equation:
   - Men: $BMR = 10 \times W + 6.25 \times H - 5 \times A + 5$
   - Women: $BMR = 10 \times W + 6.25 \times H - 5 \times A - 161$
   - Non-binary/unspecified: a conservative midpoint adjustment using $-78$ as the constant.
3. Multiply BMR by the selected activity factor:
   - Sedentary: 1.2
   - Lightly active: 1.375
   - Moderately active: 1.55
   - Very active: 1.725
   - Extremely active: 1.9
4. Adjust for the selected goal:
   - Weight loss: 0.82
   - Weight gain: 1.10
   - Muscle gain: 1.15
   - Maintain weight: 1.00
   - General fitness: 0.96
5. Estimate macros from the calorie target:
   - Protein: typically $1.7\text{–}2.1 \times W$ depending on the goal.
   - Carbohydrates: roughly 45% of calories divided by 4.
   - Fat: roughly 25% of calories divided by 9.
   - Fibre: at least 20 g, or $0.3 \times W$ rounded up.
   - Water: about $35 \times W$ mL.
6. Include micronutrient targets as baseline estimates where the profile is sufficiently complete, using standard reference values such as 18 mg iron for women, 8 mg for men, 1000 mg calcium, 600 IU vitamin D, and 2.4 mcg B12.

These targets are explicit estimates for planning and feedback, not medical advice. The logic stays in the separate service so it can be replaced or tested independently later.

The dashboard reads the signed-in user's `food_logs` and `water_logs` for the current local day, then resolves logged food against the existing `foods` and `food_nutrition` reference tables. It multiplies catalog values by logged servings and groups entries into breakfast, lunch, snack, and dinner. Missing catalog nutrition is shown as unavailable and makes totals visibly partial; the dashboard never fills gaps with generated nutrition values. Targets are stored once in the existing `user_preferences` row under `nutrition_targets`, together with the profile inputs used to calculate them. On dashboard load, the service compares only calculation-relevant profile fields (age, gender, height, weight, activity, and goal) and recalculates the saved target when one of those inputs changes.

Run the focused calculation and dashboard aggregation tests with `node --test tests/nutritionService.test.mjs`. They cover activity factors, goal adjustments, body measurements, invalid input, profile target invalidation, and servings-based dashboard totals including incomplete catalog records.

## Food catalog and logging

The public `foods` catalog stores name, category, food type (`direct`, `raw_ingredient`, `prepared_dish`, or `packaged`), vegetarian/vegan classification, allergen declarations, and whether allergen data is complete. The migration leaves existing `food_type` values null rather than assuming how legacy foods should be classified; classify those records from verified source information before routing them. `recipes` and `recipe_ingredients` form a public, read-only recipe catalog linked to existing foods. Catalog data remains writable only by a trusted administrative process. `food_nutrition` stores one or more sourced serving records per food, including calories, macros, fibre, optional micronutrients as structured JSON, and an optional declared default serving. The UI requires an explicit choice if multiple servings exist without a declared default. Each `food_logs` row stores the selected `nutrition_id`, serving quantity, meal, and timestamp, so later calculations use the exact serving selected by the user. Existing logs with no serving reference remain readable; if multiple catalog servings exist for such a historic row, its nutrition is treated as incomplete rather than guessed.

Text and browser Speech-to-Text, plus image recognition through the authenticated `nutrifit-assistant` Edge Function, feed the same editable candidate list. Candidates remain unconfirmed until the user reviews and selects **Confirm & process**. That calls `processMatchedFood`: direct/prepared foods use verified catalog nutrition, raw ingredients route to overlapping recipe matches, and packaged foods without usable nutrition offer nutrition-label image scanning. Label extraction is only a transcription aid; the user reviews values, missing values remain blank, and confirmed values are stored as a private food-log snapshot rather than shared catalog data. AI-estimated nutrition is never used; no nutrition is synthesized when catalog or label values are missing. Voice audio and food/label images are transient and are not stored in the database.

The browser catalog is read-only under the existing RLS policies. Import food and nutrition records from a reliable source such as USDA FoodData Central or Open Food Facts through a trusted administrative/import process. Keep source attribution, serving sizes, classification, allergens, and completeness accurate. Do not seed illustrative values or accept model-generated nutrition as catalog truth. Foods marked `ai_estimate` are excluded from numeric calculations. Foods without verified nutrition can be stored as kitchen names but are excluded from calculated recommendations and cannot be added as nutrient-calculated food logs.

For existing deployments, apply [`supabase/migrations/20261001000000_food_types_and_recipes.sql`](supabase/migrations/20261001000000_food_types_and_recipes.sql), then [`supabase/migrations/20261001001000_food_label_snapshot.sql`](supabase/migrations/20261001001000_food_label_snapshot.sql) in the Supabase SQL Editor. New projects can get the full schema by running `supabase/schema.sql`. These migrations add classification, recipe tables, and private confirmed-label snapshots without updating or deleting food/nutrition rows. No tables are duplicated. The `food_nutrition` one-row-per-food constraint is removed so a trusted importer can add multiple serving sizes. Keep public catalog writes restricted to a trusted role.

## Recommendation and AI architecture

- **Deterministic nutrition:** `src/lib/foodService.ts` scales only catalog values by the selected serving quantity. `src/lib/nutritionService.ts` calculates personal daily targets from documented formulas. Neither module calls an LLM.
- **Rule-based recommendations:** `src/lib/recommendationService.ts` filters kitchen foods by diet and allergies, requires complete allergen declarations when allergies are present, excludes incomplete nutrient records, ranks combinations against saved targets/current intake/goal, and down-ranks recent foods. These rules are not machine learning. “Why?” explanations describe the data and rules used. “Replace it” searches only available, eligible catalog foods.
- **AI language assistance:** `supabase/functions/nutrifit-assistant/index.ts` is an optional Supabase Edge Function for meal-text parsing and natural-language answers. It verifies the signed-in user, reads the user’s data through RLS, and uses a server-side OpenAI key. For text parsing it returns candidate food IDs/names, quantities, and confidence only; the client requires explicit user review and a separate save action. Nutrition values are always fetched from `food_nutrition`.
- **Future ML:** A trained recommendation model can later be introduced behind the recommendation service interface and evaluated separately. No trained model is included or claimed in this project.

Deploy the optional function with the Supabase CLI from the repository root. It supports text parsing, image-only food recognition, fact-bounded weekly insight rewording, natural-language answers, and Google Places nearby search. Food image data and user location are sent to the authenticated Edge Function, not directly from browser code to providers. The function verifies the Supabase session, rejects images over 4 MB or outside JPEG/PNG/WebP, asks vision recognition for food names/quantity/confidence only, and maps candidate IDs back to the existing non-AI food catalog. Users confirm or edit every candidate before any `food_logs` insert; nutrient values come only from the selected `food_nutrition` serving. Weekly analytics are calculated from stored logs; optional AI may only rephrase those insights, and numeric additions are rejected.

```sh
supabase login
supabase link --project-ref your-project-ref
supabase functions deploy nutrifit-assistant
supabase secrets set OPENAI_API_KEY=your-server-side-key OPENAI_MODEL=gpt-4o-mini GOOGLE_MAPS_API_KEY=your-server-side-maps-key APP_ORIGIN=https://your-app.example
```

Set secrets directly in your deployment environment; never add them to `.env.local`, a `VITE_` variable, or source control. Without the function and server secret, local catalog matching remains available for text candidates, and the assistant identifies when AI is unavailable. The app does not silently represent rule-based answers as AI.

Voice input uses the browser's Web Speech Recognition API when available. Unsupported browsers show a typing fallback. Speech only fills the text description; it does not parse or save until the user starts candidate matching and confirms catalog foods. No external speech API is required.

## Exercise catalog and safety

The existing `exercises` and `exercise_videos` tables are extended in place; no exercise tables are duplicated. Re-running `supabase/schema.sql` adds movement categories, target areas, goals, sets/repetitions or duration, rest, safety notes/tags, pregnancy compatibility, and user profile fields for movement restrictions and pregnancy-aware filtering. The schema adds 12 original text-only exercise demos for Strength, Cardio, Yoga, Mobility, and Stretching. Video rows are deliberately not seeded: add only owned, public-domain, or otherwise licensed HTTPS demonstration URLs to `exercise_videos`.

Recommendations are transparent rules, not machine learning. They filter by profile goal/activity level, available time, under-18 beginner limits, the optional pregnancy profile, and explicit movement restrictions. When a restriction does not match any safety tag in the catalog, recommendations are withheld rather than guessed. This is not medical advice and does not diagnose conditions. Video URLs are restricted to HTTPS in the client, and unavailable/failed media falls back to the written exercise description and safety notes.

## External services

- Food image recognition and optional AI wording: OpenAI via the Supabase Edge Function. Configure `OPENAI_API_KEY` and `OPENAI_MODEL` as Supabase secrets only.
- Nearby shops and map image: Google Places API (New) and Google Maps Static API via the same Edge Function. Configure `GOOGLE_MAPS_API_KEY` as a Supabase secret. Restrict the key to those APIs and keep it out of browser code. Opening hours are included only when Places returns them; product inventory is not available from this integration.
- Voice input: browser Web Speech Recognition where supported; no external API key.
- Food nutrition: curated USDA FoodData Central/Open Food Facts catalog import; vision and language models do not supply nutrient values.
- Seasonal recommendations: curated catalog `seasonal_seasons` and `local_regions` tags only. No real-time availability source is integrated.
- Exercise videos: only licensed, public-domain, or project-owned HTTPS links may be entered in `exercise_videos`.

Run food, kitchen, recommendation, assistant, image/voice, exercise, history/date, analytics, water, grocery, seasonal, and Maps failure tests with `node --test tests/*.test.mjs`.

## Deployment

1. Configure Supabase Auth redirect URLs for the deployed origin.
2. Apply `supabase/schema.sql`; import verified food data through a trusted catalog process.
3. Set the two `VITE_SUPABASE_*` browser values in the static-host build environment.
4. If using AI/vision or Nearby Shops, deploy the `nutrifit-assistant` Edge Function and configure only the relevant provider secrets in Supabase.
5. Build with `npm run build` and deploy the generated `dist/` directory to a static host with SPA fallback/rewrite to `index.html`.
6. Run the two-user RLS smoke test and provider failure checks before production use.

There is no backend web server in the Vite bundle. Supabase provides authentication, PostgreSQL, RLS, and optional Edge Functions. Do not deploy `.env.local` or provider secrets with the static assets.

## Future scope

A broader verified nutrition catalog, operational food-data import pipeline, multi-user integration tests, richer charts/exports, licensed exercise media, live seasonal availability, and a separately evaluated recommendation ML model are future work. No trained ML model or live food inventory integration is currently included.

## Verification status
Run `npm run typecheck`, `npm run lint`, and `npm run build` locally. The real signup, login, logout, email recovery, database persistence, and two-user RLS checks require a configured Supabase project and test accounts; they cannot be truthfully certified from a workspace without project credentials. Configure Supabase and follow the setup and two-user test steps above before considering those integrations verified.

