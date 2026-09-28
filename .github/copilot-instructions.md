# NutriFit AI project setup checklist

- [x] Verify that this `.github/copilot-instructions.md` file exists.
- [x] Clarify project requirements; React, TypeScript, Tailwind CSS, and Supabase were specified.
- [x] Scaffold the project in the current workspace.
- [x] Customize the project for the NutriFit AI requirements.
- [x] Check required extensions; none were specified for this project.
- [x] Compile the project and resolve type/lint/build issues.
- [x] Check whether a VS Code run task is needed; defer launching a task until requested.
- [ ] Launch the project only after the user confirms they want it run.
- [x] Complete the README and this workspace instruction file.

## Development rules

- Use React, strict TypeScript, Vite, Tailwind CSS, and the existing feature-oriented `src` organization.
- Keep public catalog/reference data separate from authenticated, user-owned health records.
- All private database reads and writes must be protected by Supabase RLS policies scoped to `auth.uid()`; never rely on client-side filtering for authorization.
- Keep Supabase service-role keys, database credentials, AI-provider keys, and other secrets out of browser code and committed files. Browser configuration may include only the public Supabase URL and publishable/anon key.
- Validate profile/health inputs at the UI and database boundaries. Do not present future estimates or AI output as medical advice.
- Keep keyboard navigation, visible focus, accessible labels, reduced-motion support, mobile responsiveness, and friendly loading/empty/error states.
- Keep unimplemented features behind explicit next-module states; do not simulate real integrations with fake results.
- Before completing changes, run `npm run typecheck`, `npm run lint`, and `npm run build` when the environment permits. Add focused tests for new behavior.
- Update README setup and Supabase/RLS documentation when configuration or database behavior changes.
