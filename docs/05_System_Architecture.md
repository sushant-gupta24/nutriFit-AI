# System Architecture

## Runtime boundaries

```mermaid
flowchart LR
  Browser[React application] -->|public URL and anon key| Auth[Supabase Auth]
  Browser -->|session-bound CRUD| DB[(Supabase PostgreSQL + RLS)]
  Browser -->|session + task| Edge[Supabase Edge Function]
  Edge -->|user JWT / RLS context| DB
  Edge -->|server secret| OpenAI[OpenAI language and vision]
  Edge -->|server secret| Places[Google Places and Static Maps]
```

The browser contains only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. Provider keys are Supabase Edge Function secrets. The Edge Function validates the caller session and uses the user authorization header for private reads, preserving RLS isolation.

## Application modules

- `src/lib/nutritionService.ts`: deterministic personal target calculations and dashboard aggregation.
- `src/lib/foodService.ts`: catalog search, serving scaling, and food log validation.
- `src/lib/analyticsService.ts`: local date range selection and weekly aggregation from persisted logs.
- `src/lib/waterService.ts`, `src/lib/groceryService.ts`: deterministic tracking validation/progress.
- `src/lib/recommendationService.ts`, `src/lib/exerciseService.ts`: explainable rules, not machine learning.
- `src/lib/foodRecognitionService.ts`, `src/lib/voiceInput.ts`: recognition candidate validation and browser feature detection.
- `supabase/functions/nutrifit-assistant/index.ts`: optional authenticated AI/Maps proxy.

## Routes

Public landing and auth routes share the existing router. All `/app/*` routes are nested under `ProtectedRoute` and `AppLayout`. User-owned database rows remain in existing tables; this feature set does not duplicate tables.
