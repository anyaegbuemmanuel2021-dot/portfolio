# Social Publishing Dashboard Cleanup Implementation Plan

> **For agentic workers:** Use the host's available task-by-task implementation workflow. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver a professional, responsive social publishing workspace without changing provider integrations, credentials, or publishing records.

**Architecture:** Keep the existing framework-free DOM renderer and API contracts. Add a small DOM list-replacement helper so arrays of elements are passed as child arguments rather than stringified, then rebuild the social page around concise queue metrics, consistent provider cards, progressive disclosure for diagnostics, and readable queue cards. Extend the existing admin stylesheet rather than introducing a new framework.

**Tech Stack:** Node.js 22, browser-native ES modules and DOM APIs, CSS, Node test runner, GitHub Actions, existing Render web service.

## Global Constraints

- Work only in the existing portfolio repository and existing Render service.
- Keep the current social integration APIs and database schema.
- Do not delete credentials, tokens, accounts, articles, or publishing history.
- Do not change automatic publishing behavior.
- TikTok must remain creator-confirmed; never describe it as unattended auto-publishing.
- Preserve responsive behavior, accessibility, and existing admin authorization.

---

### Task 1: Prevent DOM arrays from becoming visible object strings

**Files:**
- Modify: `admin/ui.js`
- Modify: `admin/views.js`
- Test: `test/admin-dom.test.js`

**Interfaces:**
- Consumes: `h(tag, attrs, ...kids)` and native `Element.replaceChildren(...nodes)`.
- Produces: `replaceChildren(parent, children)`, accepting one node or an array of nodes and passing each node as a separate child.

- [ ] **Step 1: Add focused regression coverage**

Test that a parent receives two individual element nodes when passed an array, and that a one-element empty-state array is also expanded into a single node.

- [ ] **Step 2: Verify the expected failure**

Run: `node --test test/admin-dom.test.js`
Expected before implementation: module import fails because `replaceChildren` is not exported.

- [ ] **Step 3: Implement the helper and use it for the social queue**

Implement `replaceChildren(parent, children)` in `admin/ui.js`. Use it for both populated queue cards and the empty/error state in `socialPostsView`. Preserve text-only rendering and do not use `innerHTML` for provider data.

- [ ] **Step 4: Verify the focused pass**

Run: `node --test test/admin-dom.test.js`
Expected: both child-expansion tests pass.

- [ ] **Step 5: Run the affected integration check**

Run: `npm test`
Expected: all existing and new tests pass.

- [ ] **Step 6: Commit the passing deliverable**

Commit message: `fix: append admin DOM lists as nodes`.

### Task 2: Redesign the social publishing workspace

**Files:**
- Modify: `admin/views.js`
- Modify: `admin/admin.css`
- Test: existing `test/e2e-responsive.mjs` through the browser workflow.

**Interfaces:**
- Consumes: `GET /social/summary`, `GET /social/posts?limit=100`, existing OAuth connect/disconnect/auto-post routes, existing queue update/publish/status/retry routes.
- Produces: same existing route actions and payloads; new presentation-only classes under `.social-publishing`.

- [ ] **Step 1: Preserve and exercise existing interactions**

Use the browser sweep to cover `#/social` at 320, 360, 390, 768, 1024, 1440, and 2560 pixels, and exercise existing account and queue controls in a signed-in session.

- [ ] **Step 2: Implement the dashboard structure**

Create a concise overview for Published, Drafts, Ready to publish, and Failed; consistent cards for Facebook, Instagram, LinkedIn, X, and TikTok; per-provider collapsed diagnostics; collapsed Meta setup guidance; and queue cards with article, platform, status, caption, and existing actions.

- [ ] **Step 3: Preserve platform semantics**

Keep automatic publishing controls only for Facebook, Instagram, LinkedIn, and X. Show TikTok's granted scopes and distinguish inbox handoff from Direct Post; retain creator privacy, consent, media, and interaction controls.

- [ ] **Step 4: Verify browser behavior and responsive layout**

Run: `node test/e2e-responsive.mjs`
Expected: no horizontal overflow or browser console/CSP errors at all configured widths; the social page renders without literal `[object HTMLElement]` text.

- [ ] **Step 5: Commit the passing deliverable**

Commit message: `feat: redesign social publishing workspace`.

### Task 3: Verify release and deploy through the existing pipeline

**Files:**
- No infrastructure changes.

**Interfaces:**
- Consumes: GitHub pull request checks and existing main-branch deploy workflow.
- Produces: verified main-branch release and Render deploy status for the existing portfolio service.

- [ ] **Step 1: Run all quality checks**

Run: `npm test`, `node --check admin/views.js`, `node --check admin/ui.js`, and `npm audit --omit=dev --audit-level=high`.

- [ ] **Step 2: Review the changes**

Confirm only the admin social page, DOM helper, focused test, and supporting design/plan documents changed; confirm no OAuth, provider, database, or publishing behavior changed.

- [ ] **Step 3: Merge after checks pass**

Merge the reviewed pull request into `main). The repository's existing gated deployment workflow should trigger Render only after quality checks pass.

- [ ] **Step 4: Verify the existing Render deployment**

Check the existing portfolio service deployment reaches Live and confirm the public site and admin social route respond. Do not create a new Render service.

## Unresolved product decisions

None for this bounded visual and rendering cleanup. Any provider permission or account repair remains a separate operational task.
