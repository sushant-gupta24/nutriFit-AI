-- Store user-confirmed package-label nutrition on private food logs, not the shared catalog.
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