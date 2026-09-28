# Project Overview

## NutriFit AI

NutriFit AI is a responsive wellness application for recording food and water, viewing nutrition estimates, organizing pantry and grocery items, and browsing general exercise guidance. It uses React, TypeScript, Vite, and Supabase Auth/PostgreSQL with row-level security.

The application is designed to help users review their own recorded data. It is not a medical device and does not replace advice from a qualified clinician.

## Implemented scope

- Email/password signup, login, recovery, protected routes, and profile setup through Supabase Auth.
- Profile-based deterministic nutrition targets and a multi-step nutrition assessment.
- Catalog-backed food search, serving-scaled food logs, text/image candidate confirmation, and optional browser voice transcription.
- Dashboard, food history, weekly summaries, water tracking, pantry, and grocery list.
- Catalog-tagged seasonal browsing and optional nearby shop search through a server-side Google Places proxy.
- Exercise catalog, details, safety filters, and explainable rule-based suggestions.

## Data and integrations

Nutrition numbers are sourced from the existing food catalog and saved user logs. AI can identify language/image candidates or rephrase computed insights, but it does not provide nutrition facts. The project contains no trained ML model. External vision and Maps functions require server-side secrets and a configured Supabase project.
