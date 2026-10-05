-- Add food classification and recipe catalog structures without changing existing catalog rows.
alter table public.foods add column if not exists food_type text;
alter table public.foods drop constraint if exists foods_food_type_check;
alter table public.foods add constraint foods_food_type_check
  check (food_type is null or food_type in ('direct', 'raw_ingredient', 'prepared_dish', 'packaged'));

alter table public.foods drop constraint if exists foods_source_check;
alter table public.foods add constraint foods_source_check
  check (source in ('manual', 'usda', 'open_food_facts', 'licensed', 'approved_dataset', 'packaged', 'ai_estimate'));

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

alter table public.recipes enable row level security;
alter table public.recipe_ingredients enable row level security;

drop policy if exists "recipes_read_catalog" on public.recipes;
create policy "recipes_read_catalog" on public.recipes for select to anon, authenticated using (true);
drop policy if exists "recipe_ingredients_read_catalog" on public.recipe_ingredients;
create policy "recipe_ingredients_read_catalog" on public.recipe_ingredients for select to anon, authenticated using (true);

grant select on public.recipes, public.recipe_ingredients to anon, authenticated;