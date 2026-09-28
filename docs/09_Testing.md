# Testing

Run local checks from the project root:

```sh
npm run typecheck
npm run lint
npm test
npm run build
```

Node tests cover nutrition calculation and validation; food search, servings, logs, and confirmation candidates; pantry/recommendation filtering; image size/candidate validation; unsupported voice recognition; exercise filters, restrictions, pregnancy and age rules; video URL handling; custom date ranges; complete-day analytics; water progress/validation; grocery review; seasonal catalog matching; Maps response failures; and Supabase placeholder configuration.

The browser smoke audit covered public landing/auth routes at desktop (1440px), tablet (834px), and mobile (390px), with no horizontal overflow or console/page errors. The local Supabase variables are placeholders, so authenticated database operations, RLS isolation, external provider calls, and protected-page visual flows cannot be certified without configured services and a test account.
