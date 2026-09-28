# Project Objectives

1. Preserve the existing authentication, routing, and Supabase data architecture.
2. Provide a single responsive workspace for food, nutrition, hydration, history, pantry, grocery, and exercise workflows.
3. Calculate personal nutrition targets deterministically using documented formulas.
4. Use structured catalog records as the only source of logged food nutrient values.
5. Require confirmation before saving uncertain text or image recognition candidates.
6. Isolate private records with Supabase RLS ownership policies.
7. Explain recommendation rules and avoid claiming a trained ML model exists.
8. Keep optional provider credentials on the server side.
9. Make incomplete data, provider failures, and empty states visible instead of fabricating results.
