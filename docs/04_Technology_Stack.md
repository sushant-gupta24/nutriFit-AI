# Technology Stack

- **Frontend:** React 19, TypeScript, Vite, React Router, custom responsive CSS, Lucide icons.
- **Backend/data:** Supabase Auth, PostgreSQL, Supabase Edge Functions, Row Level Security.
- **Nutrition:** deterministic TypeScript services; no LLM-generated nutrient facts.
- **AI language/vision:** optional OpenAI API calls from the `nutrifit-assistant` Edge Function.
- **Nearby search/maps:** optional Google Places API (New) and Google Maps Static API through that Edge Function.
- **Voice transcription:** browser Web Speech Recognition where supported; no external speech key.
- **Tests:** Node.js built-in test runner.

Useful commands: `npm run dev`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`.
