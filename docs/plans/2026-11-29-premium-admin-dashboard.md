# Premium Admin Dashboard Implementation Plan

> **For agentic workers:** Use the host's available task-by-task implementation workflow. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Upgrade every existing portfolio admin area into a cohesive premium operations dashboard without replacing the current application or changing its data contracts.

**Architecture:** Retain the existing vanilla-JavaScript admin shell, DOM helpers, API routes, PostgreSQL schema, authentication and hash routing. Improve the shared shell and design tokens first, then refine each existing view in bounded changes. Keep platform integrations and operational actions grounded in live API responses.

**Tech Stack:** Node.js 22, ES modules, vanilla JavaScript, CSS, PostgreSQL-backed API, Node.js built-in test runner, existing Playwright responsive sweep.

## Global Constraints

- Keep the existing GitHub repository and Render service; do not create a new service.
- Preserve existing APIs, routes, PostgreSQL schema, authentication, CSRF protection, sessions, content, posts and uploaded media.
- Do not publish social posts, send email, launch advertisements, purge data or revoke sessions during visual verification.
- Do not fabricate metrics, activity, platform connection state, publishing success or delivery status.
- Preserve the existing responsive/mobile behavior and reduced-motion support.
- Keep secrets and provider credentials on the server.
- Keep the admin login and existing public portfolio behavior working.
- All meaningful behavior changes require a focused failing test before implementation; do not claim TDD when a red result was not observed.

---

### Task 1: Premium shared admin foundation

**Files:**
- Modify: `admin/app.js` — shell composition, route-aware page context and dashboard shell only.
- Modify: `admin/ui.js` — shared DOM/UI helper only when a concrete repeated pattern requires it.
- Modify: `admin/admin.css` — design tokens, shell, typography, navigation, responsive states and shared primitives.
- Test: `test/admin-dom.test.js` — shared DOM contract regression tests.
- Test: `test/admin-shell.test.js` — create focused tests for shell-facing helper contracts where they can exercise production code without a browser.

**Interfaces:**
- Consumes: `NAV`, `route()`, `shell(content)`, `h(tag, attrs, ...kids)`, `session`, and existing CSS variables/classes.
- Produces: consistent route-aware shell with accessible navigation and stable shared style tokens; no API contract changes.

- [ ] **Step 1: Add focused failing tests**
  - Assert navigation entries retain all ten route keys and their hrefs.
  - Assert active route state is exposed accessibly and inactive entries do not claim the current page.
  - Assert the new shell uses a semantic main landmark and retains the mobile menu's accessible expanded state.
- [ ] **Step 2: Verify the relevant failure**
  - Run: `node --test test/admin-shell.test.js`
  - Expected: assertions fail because the new shell contract is not yet present; test setup and imports must succeed.
- [ ] **Step 3: Implement the minimum behavior**
  - Refine the existing shell rather than replacing routing or session logic.
  - Introduce consistent page-header and section spacing patterns.
  - Apply charcoal surfaces, warm gold hierarchy and restrained teal accents with explicit dark/light contrast.
  - Keep mobile drawer open/close, scrim, focus visibility and reduced-motion behavior.
  - Keep login and sign-out behavior unchanged.
- [ ] **Step 4: Verify the focused pass**
  - Run: `node --test test/admin-shell.test.js`
  - Expected: all focused shell assertions pass.
- [ ] **Step 5: Run affected integration checks**
  - Run: `npm test`
  - Expected: existing and new Node tests pass.
  - Run: `node --check admin/app.js && node --check admin/ui.js`
  - Expected: both syntax checks pass.
- [ ] **Step 6: Commit the passing deliverable**
  - Commit only the shell, shared CSS/UI helpers and their focused tests.

### Task 2: Dashboard and content workspaces

**Files:**
- Modify: `admin/app.js` — dashboard presentation only; retain `GET /system/overview`.
- Modify: `admin/views.js` — Website Content, Articles and Media presentation and workflow affordances.
- Modify: `admin/admin.css` — dashboard, editor, media and content workspace styling.
- Test: focused Node tests under `test/` for any extracted production helpers; existing article/media browser assertions in `test/e2e-responsive.mjs`.

**Interfaces:**
- Consumes: `GET /system/overview`, existing `/admin/*`, article and media endpoints, and existing view exports.
- Produces: clearer operations overview and consistent content workflows without changing request or response shapes.

- [ ] **Step 1: Add focused failing tests**
  - Cover dashboard warning rendering for pending migrations, missing backup and non-delivering email provider using production helper functions.
  - Cover content status labels and empty states through extracted shared rendering helpers where needed.
  - Retain existing author assignment and article CRUD behavior.
- [ ] **Step 2: Verify red**
  - Run each new focused test with `node --test <test-file>`.
  - Expected: the new behavior assertions fail for the missing presentation/helper contract, not because of test setup.
- [ ] **Step 3: Implement**
  - Group dashboard metrics by operational purpose and preserve source values exactly.
  - Make warnings and health indicators explicit and navigable.
  - Standardize content search, filters, editor layout, media previews, empty states and action feedback.
  - Preserve revision restore, article status, author metadata, upload and delete confirmation behavior.
- [ ] **Step 4: Verify green**
  - Rerun identical focused tests; expect zero failures.
- [ ] **Step 5: Integration**
  - Run: `npm test` and `node --check admin/views.js && node --check admin/app.js`.
  - Expected: all tests and syntax checks pass.
- [ ] **Step 6: Commit**
  - Commit dashboard/content/media changes and their tests separately from unrelated work.

### Task 3: Social publishing command centre

**Files:**
- Modify: `admin/views.js` — `socialPostsView(view)` and its related view helpers.
- Modify: `admin/admin.css` — social overview, posts, calendar and responsive refinements.
- Test: social-specific tests under `test/` and existing `test/e2e-responsive.mjs`.

**Interfaces:**
- Consumes: `GET /social/summary`, `GET /social/posts`, existing calendar routes and `POST /social/publish-selected`.
- Produces: clearer channel, queue, calendar and publishing-state presentation; existing API payloads remain unchanged.

- [ ] **Step 1: Add focused failing tests**
  - Assert five platform cards render with connection labels derived only from API data.
  - Assert queued, published, failed and skipped states are visually and textually distinct.
  - Assert TikTok creator consent requirements are not described as successful unattended publishing.
  - Assert bulk selection still requires confirmation and reports queued/skipped counts from the API response.
- [ ] **Step 2: Verify red**
  - Run the focused social test file; expected missing-state or accessibility assertions fail.
- [ ] **Step 3: Implement**
  - Unify overview, post queue and calendar visual language.
  - Improve preview hierarchy, filters, schedule visibility, selected-count feedback and action confirmations.
  - Never label a queued post as published; preserve failure recovery and history.
  - Do not perform real publishing during tests.
- [ ] **Step 4: Verify green**
  - Rerun focused social tests; expect zero failures.
- [ ] **Step 5: Integration**
  - Run: `npm test` and the social route subset of the authenticated browser sweep.
  - Expected: social overview, eight status filters and 42 calendar cells render with no console errors or horizontal overflow.
- [ ] **Step 6: Commit**
  - Commit social workspace changes and tests.

### Task 4: Business operations, analytics and system polish

**Files:**
- Modify: `admin/views.js` — Leads & CRM, Email, Advertising, Analytics and Security & System views.
- Modify: `admin/admin.css` — shared business tables, detail panels, analytics and system styles.
- Test: focused tests under `test/`; existing admin routes in `test/e2e-responsive.mjs`.

**Interfaces:**
- Consumes: existing leads, email, ads, analytics and system APIs with their current response contracts.
- Produces: clearer operational states and action feedback; no background side effects or API changes.

- [ ] **Step 1: Add focused failing tests**
  - Cover empty and populated leads, delivery status, ad status, analytics date-range presentation and system warning states.
  - Assert destructive or external actions remain behind explicit confirmation.
- [ ] **Step 2: Verify red**
  - Run the relevant focused test files; expected new presentation assertions fail for the absent shared contracts.
- [ ] **Step 3: Implement**
  - Standardize filters, tables, detail panels, statuses and empty states.
  - Keep send, publish, purge, backup export and session-revocation actions explicit and user-triggered.
  - Keep analytics numbers and charts sourced from the existing API only.
- [ ] **Step 4: Verify green**
  - Rerun focused tests; expect zero failures.
- [ ] **Step 5: Integration**
  - Run: `npm test`, syntax checks, `npm run deploy:check`, and authenticated browser routes.
  - Run `npm run verify:production` only where production credentials and database access are available; report skipped external checks honestly.
- [ ] **Step 6: Commit**
  - Commit business operations and system refinements with their tests.

### Task 5: Full responsive and production verification

**Files:**
- Modify: only files required by verified defects.
- Test: `test/e2e-responsive.mjs` and all `test/*.test.js`.

**Interfaces:**
- Consumes: all ten existing admin routes and the existing authenticated test setup.
- Produces: verified release candidate and a reviewable pull request; production deployment remains separate from pull-request review.

- [ ] **Step 1: Add regression tests for each verified defect**
  - Cover any remaining route-specific overflow, keyboard, focus, or misleading-state defects before fixing them.
- [ ] **Step 2: Verify red**
  - Run the narrow failing assertion and record the expected defect.
- [ ] **Step 3: Fix only the verified defect**
  - Avoid unrelated restructuring and keep all existing API/data contracts.
- [ ] **Step 4: Verify green**
  - Rerun the same focused test.
- [ ] **Step 5: Full integration**
  - Run: `npm test`, syntax checks for all changed JS files, `npm run deploy:check`, and `PORT=8799 node test/e2e-responsive.mjs` with a running test server, Playwright and test admin credentials.
  - Expected: all Node tests pass; the browser sweep reports no horizontal overflow or unexpected console/page errors at its configured viewport widths.
- [ ] **Step 6: Commit and review**
  - Commit only verified fixes, open a pull request against `main`, and inspect its diff and CI results before requesting merge.

## Unresolved external verification

- Real PostgreSQL/Neon, media provider, email provider, advertising provider, and social-platform behavior require their configured credentials and must be checked separately from UI tests.
- The authenticated browser sweep requires Playwright/Chromium, a running local test server and a test owner account.
- Production deployment and merge to `main` require a separate explicit go-ahead after review; this plan does not authorize either.
