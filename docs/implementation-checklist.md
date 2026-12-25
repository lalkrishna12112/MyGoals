# 2030 — My Life OS implementation checklist

This checklist follows the mobile-first responsive web/PWA specification. Work one phase at a time; verify and review each phase before starting the next. Do not mark an item complete until its acceptance criteria pass.

## Repository baseline and prerequisite

- [x] Framework decision: keep the existing React + TypeScript + Vite app; no framework migration. Use authenticated Supabase Edge Functions for privileged/server-only work.
- [x] Reviewed and removed the untracked `apps/mobile` Expo scaffold from the superseded Android direction. The web/PWA implementation stays in the root Vite app.
- [x] Document the chosen Vite framework, environment variables, deployment target, and current setup in the README.
- [x] Verify the existing `npm test` and `npm run build` commands. A lint script is not currently configured.

## Phase 2 — Daily execution and task management

- [x] Define typed local models and Zod validation for plans, missions, status, local dates, and completion events.
- [x] Implement deterministic plan generation using time budget, weekday/weekend, level, priorities/goal-action input, recent completions, missed tasks, and duplicate avoidance. Goal-action sourcing will connect in Phase 3.
- [x] Keep generated missions within the time budget, target 4–6 when practical, and create each local-date plan once without overwriting existing or manually edited work.
- [x] Add Today UI with progress, pillar/duration labels, complete/skip/reschedule/edit, reflection, recovery state, and loading/empty/error feedback.
- [x] Add Dexie/IndexedDB persistence for plans, tasks, profile preferences, task events, and a durable pending-mutation outbox. Cached goals will be added with Phase 3; server sync states belong to Phase 4.
- [x] Make local completion/skip events idempotent and queue changes. Server retries and cross-device conflict resolution remain Phase 4 work.
- [x] Add unit/repository tests for generation, ranking, time budgets, timezone dates, duplicate plans/events, missed work, and skip fairness.
- [x] **Code acceptance:** Today runs without AI; plans and actions persist locally; offline completion is independent of the network and queues one event; missed days do not erase history; skipped work is not counted as failure; edits and completed plans are not silently replaced.
- [ ] **Manual acceptance:** verify the installed PWA on a real phone while offline and after refresh. Actual cloud synchronization is intentionally deferred to Phase 4 and must not be reported as complete yet.

**Phase 2 verification (2026-12-25):** `npm test` passes (21 tests); `npm run build` passes; `npm audit --omit=dev` reports no production dependency advisories. The production build reports a non-blocking 692 kB JavaScript chunk; consider route/vendor splitting during release optimization. Real-device offline/PWA verification remains open.

## Phase 3 — Goals, milestones, progress, and weekly review

- [x] Implement the seven locally editable life pillars; disabling a pillar preserves its goals but excludes it from new recommendations.
- [x] Implement goal create/edit/pause/archive/complete, target dates/values, notes, priorities, and measurable/non-measurable goals.
- [x] Implement dated milestones, status changes, completion dates, calm overdue display, and replanning.
- [x] Link generated missions to active goals/milestones and show linked actions in goal detail.
- [x] Centralize and test weekly completion rate, pillar activity, and goal progress; distinguish activity from real-world outcomes.
- [x] Add habit tracking with daily idempotent check-ins and rule-based weekly review history with editable/dismissible suggestions.
- [x] **Code acceptance:** goal/milestone creation and linkage, goal progress math, habit check-in deduplication, and local review editing pass automated tests.
- [ ] **Manual acceptance:** verify goal creation/detail and progress/habit flows on a narrow phone and desktop browser.

**Phase 3 verification (2026-12-25):** `npm test` passes (30 tests); strict TypeScript and production Vite build pass. Offline goal/review edits are queued locally; cloud ownership/RLS and sync are Phase 4 gates.

**Final code verification (2026-12-25):** `npm run lint`, `npm test` (35 tests), and `npm run build` pass. Runtime npm audit reports zero production vulnerabilities; remaining release gates require deployed Supabase migration/RLS checks and real-device PWA/browser testing.

## Phase 4 — Supabase authentication, persistence, and synchronization

- [ ] Add additive PostgreSQL migrations for profiles/preferences, pillars, goals, milestones, plans, tasks, task logs, habits/logs, financial records, reviews, notifications, and pending AI recommendations as appropriate to completed feature phases.
- [ ] Add UUID keys, timestamps, indexes, foreign keys, local-date uniqueness, idempotency constraints, and ownership-safe composite relationships.
- [ ] Enable and test RLS on every user-owned table; derive identity from the verified session and never trust a client-provided `user_id`.
- [ ] Implement sign-up, sign-in, sign-out, password reset, session persistence, protected routes, account deletion request, and data export.
- [ ] Implement server-canonical synchronization with IndexedDB cache/outbox, unique mutation IDs, retries, server timestamps/versions, visible sync status, and explicit conflict resolution.
- [ ] Provide a safe local-data-to-account linking/merge path before the first authenticated sync.
- [ ] **Acceptance:** unauthenticated access is denied where required; two accounts cannot read or alter each other's data; offline changes sync after reconnect; duplicate requests do not duplicate records; simultaneous edits follow documented conflict rules; session expiry is handled clearly; no service-role or AI secrets appear in client output or source control.

## Phase 4 implementation status

- [x] Supabase migration with normalized product tables, ownership policies, indexes, idempotent task logs, and AI recommendation storage.
- [x] Typed browser database client and explicit session persistence/refresh configuration.
- [x] IndexedDB mutation outbox, TanStack Query setup, Zustand sync state, retry/conflict states, and keep-local/keep-cloud resolution UI.
- [x] Password reset, sign-out, local export, privileged cloud deletion Edge Function, and local-data erase flow.
- [ ] Deployed RLS isolation tests and real simultaneous-browser conflict testing remain hosting-required validation.

## Phase 5 — AI coach and weekly review

- [ ] Add an authenticated server-only AI endpoint/function; keep Claude credentials in server-side environment configuration.
- [ ] Minimize submitted data and exclude secrets, tokens, unnecessary financial details, and unrelated personal information.
- [ ] Validate request authorization/input and model responses with Zod; cap recommendations and enforce valid pillar, duration, and workload values.
- [ ] Save recommendations as pending; let users inspect, edit, accept, or dismiss them. Never create tasks or change goals without explicit approval.
- [ ] Add timeouts, bounded retries, rate limits, safe error handling, caching, and token/cost accounting.
- [ ] **Acceptance:** invalid model output is rejected; unauthorized and rate-limited requests are covered by tests; AI failure does not block navigation or task workflows; no suggestion is applied without approval; the client bundle contains no Claude key.

## Phase 5 implementation status

- [x] Secure Claude Edge Function with bearer authorization, minimal input, timeout, JSON schema validation, usage fields, and pending recommendation persistence.
- [x] Browser invokes AI only through the server function; no Claude key is present in the client.
- [x] Rule-based weekly review remains the fallback and AI failures do not block core task use.
- [ ] Live Claude/API credentials and deployed Edge Function verification remain hosting-required validation.

## Phase 6 — Wealth and remaining life pillars

- [ ] Add manual income, expense, savings, asset, liability, and investment-value records; do not connect bank accounts.
- [ ] Store currency codes (default INR), decimal-safe amounts, transaction/valuation dates, and historical asset/liability valuations.
- [ ] Centralize and test net worth (assets minus liabilities), monthly savings, and savings rate (only when income is positive); distinguish user-entered estimates from calculated values.
- [ ] Add simple optional flows for career skills/learning, business ideas/validation, health activity, communication practice, relationships intentions, and travel plans.
- [ ] Allow users to disable pillars; minimize sensitive notes about other people and provide clear privacy controls.
- [ ] **Acceptance:** each module has usable empty/loading/error states and simple data entry; wealth history and calculations are correct; records are user-scoped; no personalized investment advice or medical diagnosis is presented.

## Phase 6 implementation status

- [x] Wealth cash-flow records, assets, liabilities, decimal-safe calculations, net worth, monthly savings, and savings-rate UI.
- [x] Optional Career, Business, Health, Communication, Relationships, and Travel local record module.
- [x] No bank-account connection or investment instruction content is included.
- [ ] Live wealth synchronization and remaining-module cloud tables must be exercised after migration deployment.

## Phase 7 — PWA, notifications, testing, and release

- [ ] Complete responsive QA at 320–360, 375–430, 768, 1024, and 1280–1440 CSS-pixel widths; verify no horizontal overflow, keyboard usability, focus visibility, reduced motion, contrast, and 44×44 CSS-pixel preferred touch targets.
- [ ] Complete mobile bottom navigation and tablet/desktop navigation without forcing desktop layouts onto phones.
- [ ] Add a manifest, required icons, service worker, safe app-shell caching, cache versioning, update prompt, and protection for unsynchronized local changes.
- [ ] Cache only safe static assets and explicitly selected user data; do not indiscriminately cache authenticated API responses.
- [ ] Add permission education, configurable morning/evening/weekly reminders, timezone-aware scheduling, unsubscribe controls, and an in-app fallback. Document Web Push/browser/OS delivery limitations.
- [ ] Add component and end-to-end coverage for auth, task completion, refresh persistence, offline/reconnect, goal/milestone creation, AI approval, wealth entries, export, and protected-route behavior; add RLS and secret-leak checks.
- [ ] Document local/staging/production setup, migrations, auth redirects, environment configuration, deployment, backup/recovery, and rollback.
- [ ] **Acceptance:** production build, type-check, lint, unit/component tests, and critical end-to-end/security tests pass; PWA installability and offline behavior are checked on an Android phone and supported browser; notification success is claimed only after real-device testing; known limitations and rollback steps are documented.

## Phase 7 implementation status

- [x] PWA manifest, generated service worker, prompt-based app update, responsive layout, reduced-motion support, notification preference UI, and release documentation structure.
- [x] Browser notification permission education and timezone-aware preference storage; exact server push delivery is not claimed.
- [x] Unit/repository tests cover planner, goals, progress, habits, sync state, and wealth calculations.
- [ ] Real Android browser install, offline refresh, notification delivery, and production E2E/security tests require the deployed app and physical device.

## Cloud sync follow-up (2026-12-25)

- [x] Local mutations use an IndexedDB outbox and sync status UI.
- [x] Signed-in sync pushes pending mutations and pulls confirmed profiles, pillars, goals, milestones, plans, tasks, habits, reviews, and wealth records.
- [x] Wealth and life-pillar entries create pending outbox mutations.
- [ ] Apply `supabase/migrations/0002_product_data.sql` to the remote project.
- [ ] Verify RLS and cross-device sync with two real accounts.

## Known external gates

- Apply `supabase/migrations/0002_product_data.sql` to the target project.
- Configure Supabase Auth redirect URLs and deploy the `claude-coach` and `delete-account` Edge Functions.
- Set server-only `CLAUDE_API_KEY`, `ANTHROPIC_MODEL`, `ALLOWED_APP_ORIGIN`, and service-role secrets.
- Add Vercel production environment variables, verify RLS with at least two users, and test the PWA on an Android phone.

## Working agreement

For each phase: inspect current code; summarize the scoped changes, files, dependencies, and migration impact; implement only that phase; run relevant checks and fix failures; update this checklist and documentation; report acceptance status and known limitations; then stop for review before the next phase.
