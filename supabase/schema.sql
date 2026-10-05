-- NutriFit AI — initial Supabase/PostgreSQL schema
-- Run this in the Supabase SQL Editor for a new project.

create extension if not exists pgcrypto;

do $$ begin
  create type public.profile_gender as enum ('female', 'male', 'non_binary', 'prefer_not_to_say');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.fitness_goal as enum ('weight_loss', 'weight_gain', 'muscle_gain', 'maintain_weight', 'general_fitness');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.diet_type as enum ('vegetarian', 'non_vegetarian', 'vegan', 'other');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.activity_level as enum ('sedentary', 'lightly_active', 'moderately_active', 'very_active', 'extremely_active');
exception when duplicate_object then null; end $$;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '' check (char_length(full_name) <= 100),
  age smallint check (age is null or age between 13 and 120),
  gender public.profile_gender,
  height_cm numeric(5,1) check (height_cm is null or height_cm between 90 and 250),
  weight_kg numeric(5,1) check (weight_kg is null or weight_kg between 25 and 350),
  activity_level public.activity_level,
  fitness_goal public.fitness_goal,
  diet_type public.diet_type,
  allergies text[] not null default '{}',
  dietary_restrictions text[] not null default '{}',
  exercise_restrictions text[] not null default '{}',
  pregnancy_profile boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles add column if not exists exercise_restrictions text[] not null default '{}';
alter table public.profiles add column if not exists pregnancy_profile boolean not null default false;

create table if not exists public.user_preferences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  preference_key text not null check (char_length(preference_key) between 1 and 100),
  preference_value jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, preference_key)
);

-- Food and exercise reference catalogs are shared read-only data, not user records.
create table if not exists public.foods (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 200),
  brand text,
  source text not null default 'manual' check (source in ('manual', 'usda', 'open_food_facts', 'licensed', 'approved_dataset', 'packaged', 'ai_estimate')),
  category text,
  seasonal_seasons text[] not null default '{}',
  local_regions text[] not null default '{}',
  is_vegetarian boolean,
  is_vegan boolean,
  allergens text[] not null default '{}',
  allergen_data_complete boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.food_nutrition (
  id uuid primary key default gen_random_uuid(),
  food_id uuid not null references public.foods(id) on delete cascade,
  calories numeric(8,2) not null check (calories >= 0),
  protein_g numeric(8,2) not null default 0 check (protein_g >= 0),
  carbs_g numeric(8,2) not null default 0 check (carbs_g >= 0),
  fat_g numeric(8,2) not null default 0 check (fat_g >= 0),
  fiber_g numeric(8,2) check (fiber_g is null or fiber_g >= 0),
  serving_size text not null default '100 g',
  is_default boolean not null default false,
  micronutrients jsonb not null default '{}'::jsonb check (jsonb_typeof(micronutrients) = 'object'),
  created_at timestamptz not null default now()
);

-- Additive upgrades for projects that already applied the initial schema.
alter table public.foods add column if not exists category text;
alter table public.foods add column if not exists food_type text;
alter table public.foods add column if not exists seasonal_seasons text[] not null default '{}';
alter table public.foods add column if not exists local_regions text[] not null default '{}';
alter table public.foods add column if not exists is_vegetarian boolean;
alter table public.foods add column if not exists is_vegan boolean;
alter table public.foods add column if not exists allergens text[] not null default '{}';
alter table public.foods add column if not exists allergen_data_complete boolean not null default false;
alter table public.foods drop constraint if exists foods_food_type_check;
alter table public.foods add constraint foods_food_type_check
  check (food_type is null or food_type in ('direct', 'raw_ingredient', 'prepared_dish', 'packaged'));
alter table public.foods drop constraint if exists foods_source_check;
alter table public.foods add constraint foods_source_check
  check (source in ('manual', 'usda', 'open_food_facts', 'licensed', 'approved_dataset', 'packaged', 'ai_estimate'));
alter table public.food_nutrition add column if not exists micronutrients jsonb not null default '{}'::jsonb;
alter table public.food_nutrition add column if not exists is_default boolean not null default false;
alter table public.food_nutrition drop constraint if exists food_nutrition_food_id_key;
alter table public.food_nutrition drop constraint if exists food_nutrition_food_and_id_unique;
alter table public.food_nutrition add constraint food_nutrition_food_and_id_unique unique (food_id, id);
create index if not exists food_nutrition_food_id_idx on public.food_nutrition(food_id);
create unique index if not exists food_nutrition_one_default_per_food_idx on public.food_nutrition(food_id) where is_default;

create table if not exists public.recipes (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 200),
  description text,
  instructions text not null,
  servings integer not null check (servings > 0),
  created_at timestamptz not null default now()
);

create table if not exists public.recipe_ingredients (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipes(id) on delete cascade,
  food_id uuid not null references public.foods(id) on delete restrict,
  quantity_g numeric(10,2) not null check (quantity_g > 0)
);

create index if not exists recipe_ingredients_recipe_id_idx on public.recipe_ingredients(recipe_id);
create index if not exists recipe_ingredients_food_id_idx on public.recipe_ingredients(food_id);

create table if not exists public.food_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  food_id uuid references public.foods(id) on delete set null,
  nutrition_id uuid references public.food_nutrition(id) on delete set null,
  logged_at timestamptz not null default now(),
  meal_type text check (meal_type is null or meal_type in ('breakfast', 'lunch', 'dinner', 'snack', 'other')),
  servings numeric(8,2) not null default 1 check (servings > 0),
  notes text check (notes is null or char_length(notes) <= 2000),
  label_nutrition jsonb,
  created_at timestamptz not null default now()
);

alter table public.food_logs add column if not exists label_nutrition jsonb;
alter table public.food_logs drop constraint if exists food_logs_label_nutrition_valid;
alter table public.food_logs add constraint food_logs_label_nutrition_valid check (
  label_nutrition is null or (
    jsonb_typeof(label_nutrition) = 'object'
    and label_nutrition ?& array['calories', 'protein_g', 'carbs_g', 'fat_g']
    and case when jsonb_typeof(label_nutrition -> 'calories') = 'number' then (label_nutrition ->> 'calories')::numeric >= 0 else false end
    and case when jsonb_typeof(label_nutrition -> 'protein_g') = 'number' then (label_nutrition ->> 'protein_g')::numeric >= 0 else false end
    and case when jsonb_typeof(label_nutrition -> 'carbs_g') = 'number' then (label_nutrition ->> 'carbs_g')::numeric >= 0 else false end
    and case when jsonb_typeof(label_nutrition -> 'fat_g') = 'number' then (label_nutrition ->> 'fat_g')::numeric >= 0 else false end
    and (not (label_nutrition ? 'fiber_g') or label_nutrition -> 'fiber_g' = 'null'::jsonb or case when jsonb_typeof(label_nutrition -> 'fiber_g') = 'number' then (label_nutrition ->> 'fiber_g')::numeric >= 0 else false end)
  )
);

alter table public.food_logs add column if not exists nutrition_id uuid references public.food_nutrition(id) on delete set null;
alter table public.food_logs drop constraint if exists food_logs_selected_serving_matches_food;
alter table public.food_logs add constraint food_logs_selected_serving_matches_food
  foreign key (food_id, nutrition_id) references public.food_nutrition(food_id, id) on delete set null;

create table if not exists public.meals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  description text,
  meal_date date,
  created_at timestamptz not null default now()
);

create table if not exists public.recommendations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  category text not null check (category in ('nutrition', 'meal', 'fitness', 'yoga', 'general')),
  title text not null check (char_length(title) between 1 and 200),
  details text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.exercises (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 200),
  description text,
  category text,
  difficulty text check (difficulty is null or difficulty in ('beginner', 'intermediate', 'advanced')),
  target_areas text[] not null default '{}',
  fitness_goals text[] not null default '{}',
  sets smallint check (sets is null or sets between 1 and 20),
  repetitions text,
  duration_minutes smallint check (duration_minutes is null or duration_minutes between 1 and 240),
  rest_seconds smallint check (rest_seconds is null or rest_seconds between 0 and 900),
  safety_notes text,
  safety_tags text[] not null default '{}',
  safety_data_complete boolean not null default false,
  pregnancy_safe boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.exercises add column if not exists target_areas text[] not null default '{}';
alter table public.exercises add column if not exists fitness_goals text[] not null default '{}';
alter table public.exercises add column if not exists sets smallint check (sets is null or sets between 1 and 20);
alter table public.exercises add column if not exists repetitions text;
alter table public.exercises add column if not exists duration_minutes smallint check (duration_minutes is null or duration_minutes between 1 and 240);
alter table public.exercises add column if not exists rest_seconds smallint check (rest_seconds is null or rest_seconds between 0 and 900);
alter table public.exercises add column if not exists safety_notes text;
alter table public.exercises add column if not exists safety_tags text[] not null default '{}';
alter table public.exercises add column if not exists safety_data_complete boolean not null default false;
alter table public.exercises add column if not exists pregnancy_safe boolean not null default false;

create table if not exists public.exercise_videos (
  id uuid primary key default gen_random_uuid(),
  exercise_id uuid not null references public.exercises(id) on delete cascade,
  title text not null,
  video_url text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.water_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  amount_ml integer not null check (amount_ml between 1 and 10000),
  logged_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.kitchen_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  food_id uuid references public.foods(id) on delete set null,
  name text not null check (char_length(name) between 1 and 200),
  quantity numeric(8,2) check (quantity is null or quantity >= 0),
  unit text not null default 'servings',
  expires_on date,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

alter table public.kitchen_items add column if not exists unit text not null default 'servings';
alter table public.kitchen_items add column if not exists updated_at timestamptz not null default now();

create table if not exists public.grocery_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  quantity text,
  is_purchased boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists food_logs_user_logged_at_idx on public.food_logs(user_id, logged_at desc);
create index if not exists foods_name_search_idx on public.foods using gin (to_tsvector('simple', name));
create index if not exists meals_user_meal_date_idx on public.meals(user_id, meal_date desc);
create index if not exists recommendations_user_created_at_idx on public.recommendations(user_id, created_at desc);
create index if not exists water_logs_user_logged_at_idx on public.water_logs(user_id, logged_at desc);
create index if not exists kitchen_items_user_idx on public.kitchen_items(user_id);
create index if not exists grocery_items_user_idx on public.grocery_items(user_id);
create index if not exists exercise_videos_exercise_idx on public.exercise_videos(exercise_id);
create index if not exists exercises_category_difficulty_idx on public.exercises(category, difficulty);

-- Original demonstration entries; video URLs are intentionally not fabricated.
insert into public.exercises (
  name, description, category, difficulty, target_areas, fitness_goals, sets,
  repetitions, duration_minutes, rest_seconds, safety_notes, safety_tags,
  safety_data_complete, pregnancy_safe
)
select seed.name, seed.description, seed.category, seed.difficulty, seed.target_areas,
  seed.fitness_goals, seed.sets, seed.repetitions, seed.duration_minutes,
  seed.rest_seconds, seed.safety_notes, seed.safety_tags, seed.safety_data_complete,
  seed.pregnancy_safe
from (values
  ('Chair squat', 'Sit back toward a stable chair, then stand with control.', 'Strength', 'beginner', array['legs', 'glutes'], array['general_fitness', 'weight_loss'], 2::smallint, '8-10', 8::smallint, 60::smallint, 'Use a stable chair and stop if you feel pain or dizziness.', array['knee', 'hip'], true, false),
  ('Wall push-up', 'Place hands on a wall and bend and straighten the elbows with a steady trunk.', 'Strength', 'beginner', array['chest', 'shoulders', 'arms'], array['general_fitness', 'muscle_gain'], 2::smallint, '8-12', 8::smallint, 60::smallint, 'Keep the movement pain-free and use a clear, stable wall.', array['wrist', 'shoulder'], true, true),
  ('Glute bridge', 'Lie on your back with knees bent and lift hips gently, then lower with control.', 'Strength', 'beginner', array['glutes', 'hips'], array['general_fitness', 'muscle_gain'], 2::smallint, '8-12', 8::smallint, 60::smallint, 'Use a comfortable range and stop if lying supine is not appropriate for you.', array['back', 'hip'], true, false),
  ('Resistance-band row', 'Pull a secured resistance band toward the ribs while keeping shoulders relaxed.', 'Strength', 'intermediate', array['back', 'arms'], array['muscle_gain', 'general_fitness'], 3::smallint, '8-12', 12::smallint, 75::smallint, 'Check the band and anchor before each set.', array['shoulder', 'wrist'], true, false),
  ('March in place', 'March at a comfortable pace beside a stable support if needed.', 'Cardio', 'beginner', array['legs', 'cardiovascular'], array['weight_loss', 'general_fitness'], null::smallint, null::text, 10::smallint, null::smallint, 'Clear the floor and reduce the pace if balance or breathing feels uncomfortable.', array['balance', 'ankle'], true, true),
  ('Step touch', 'Step side to side with relaxed arms and a pace that allows conversation.', 'Cardio', 'beginner', array['legs', 'cardiovascular'], array['weight_loss', 'general_fitness'], null::smallint, null::text, 10::smallint, null::smallint, 'Use a clear floor and keep steps low-impact.', array['balance', 'ankle'], true, true),
  ('Cat-cow mobility', 'On hands and knees, gently alternate rounding and extending the spine.', 'Mobility', 'beginner', array['spine', 'back'], array['general_fitness'], 2::smallint, '6-8', 6::smallint, 30::smallint, 'Move within a comfortable range; use a chair-supported alternative if kneeling is uncomfortable.', array['back', 'wrist', 'knee'], true, false),
  ('Standing side stretch', 'Stand tall and reach one arm overhead for a gentle side-body stretch, then switch.', 'Stretching', 'beginner', array['torso', 'shoulders'], array['general_fitness'], 2::smallint, '20-30 seconds each side', 5::smallint, 15::smallint, 'Keep both feet grounded and avoid forcing the stretch.', array['shoulder', 'balance'], true, true),
  ('Seated hamstring stretch', 'Sit near the edge of a stable chair and extend one leg to a comfortable stretch.', 'Stretching', 'beginner', array['hamstrings', 'legs'], array['general_fitness'], 2::smallint, '20-30 seconds each side', 6::smallint, 15::smallint, 'Keep the back long and stop before discomfort becomes pain.', array['back', 'knee'], true, true),
  ('Box breathing', 'Sit comfortably and use an even, gentle breathing rhythm without holding your breath if uncomfortable.', 'Yoga', 'beginner', array['breathing', 'relaxation'], array['general_fitness'], null::smallint, null::text, 5::smallint, null::smallint, 'Keep breathing comfortable; stop if you feel lightheaded.', array[]::text[], true, true),
  ('Low lunge stretch', 'Use a padded surface and support to gently stretch the front of one hip at a time.', 'Yoga', 'intermediate', array['hips', 'legs'], array['general_fitness'], 2::smallint, '20 seconds each side', 8::smallint, 20::smallint, 'Use support and skip if kneeling or balance is uncomfortable.', array['knee', 'balance'], true, false),
  ('Calf raises', 'Stand near a stable support and rise onto the balls of the feet, then lower slowly.', 'Strength', 'beginner', array['calves', 'ankles'], array['general_fitness', 'weight_loss'], 2::smallint, '10-15', 7::smallint, 45::smallint, 'Hold a stable support and use a small range if balance is limited.', array['ankle', 'balance'], true, true)
) as seed(name, description, category, difficulty, target_areas, fitness_goals, sets, repetitions, duration_minutes, rest_seconds, safety_notes, safety_tags, safety_data_complete, pregnancy_safe)
where not exists (select 1 from public.exercises existing where lower(existing.name) = lower(seed.name));

-- Create a profile for every new auth account. The owner fills in the optional
-- health details later on the onboarding screen.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

-- Enable row-level security for every exposed table.
alter table public.profiles enable row level security;
alter table public.user_preferences enable row level security;
alter table public.foods enable row level security;
alter table public.food_nutrition enable row level security;
alter table public.recipes enable row level security;
alter table public.recipe_ingredients enable row level security;
alter table public.food_logs enable row level security;
alter table public.meals enable row level security;
alter table public.recommendations enable row level security;
alter table public.exercises enable row level security;
alter table public.exercise_videos enable row level security;
alter table public.water_logs enable row level security;
alter table public.kitchen_items enable row level security;
alter table public.grocery_items enable row level security;

-- Re-runnable owner policies: every private row is constrained by the signed-in UID.
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles for select to authenticated using ((select auth.uid()) = id);
drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles for insert to authenticated with check ((select auth.uid()) = id);
drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

drop policy if exists "user_preferences_owner_all" on public.user_preferences;
create policy "user_preferences_owner_all" on public.user_preferences for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "food_logs_owner_all" on public.food_logs;
create policy "food_logs_owner_all" on public.food_logs for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "meals_owner_all" on public.meals;
create policy "meals_owner_all" on public.meals for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "recommendations_owner_all" on public.recommendations;
create policy "recommendations_owner_all" on public.recommendations for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "water_logs_owner_all" on public.water_logs;
create policy "water_logs_owner_all" on public.water_logs for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "kitchen_items_owner_all" on public.kitchen_items;
create policy "kitchen_items_owner_all" on public.kitchen_items for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "grocery_items_owner_all" on public.grocery_items;
create policy "grocery_items_owner_all" on public.grocery_items for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Reference catalogs can be read but only managed with the Supabase service role.
drop policy if exists "foods_read_catalog" on public.foods;
create policy "foods_read_catalog" on public.foods for select to anon, authenticated using (true);
drop policy if exists "food_nutrition_read_catalog" on public.food_nutrition;
create policy "food_nutrition_read_catalog" on public.food_nutrition for select to anon, authenticated using (true);
drop policy if exists "recipes_read_catalog" on public.recipes;
create policy "recipes_read_catalog" on public.recipes for select to anon, authenticated using (true);
drop policy if exists "recipe_ingredients_read_catalog" on public.recipe_ingredients;
create policy "recipe_ingredients_read_catalog" on public.recipe_ingredients for select to anon, authenticated using (true);
drop policy if exists "exercises_read_catalog" on public.exercises;
create policy "exercises_read_catalog" on public.exercises for select to anon, authenticated using (true);
drop policy if exists "exercise_videos_read_catalog" on public.exercise_videos;
create policy "exercise_videos_read_catalog" on public.exercise_videos for select to anon, authenticated using (true);

-- Minimal API grants; RLS policies above still govern all private rows.
grant select on public.foods, public.food_nutrition, public.recipes, public.recipe_ingredients, public.exercises, public.exercise_videos to anon, authenticated;
grant select, insert, update, delete on public.profiles, public.user_preferences, public.food_logs, public.meals, public.recommendations, public.water_logs, public.kitchen_items, public.grocery_items to authenticated;
