# Portfolio Admin Dashboard — Premium Command Centre Design

**Project:** `anyaegbuemmanuel2021-dot/portfolio`  
**Target branch:** `feature/premium-admin-dashboard`  
**Design status:** Approved to proceed  
**Date:** 2026-11-29

## 1. Goal

Transform the existing portfolio administration area into a cohesive, premium, responsive command centre. Improve the experience across every existing admin section while preserving the current application, API, database, authentication, permissions, and working workflows.

This is an evolution of the existing vanilla-JavaScript admin, not a replacement application or a new Render service.

## 2. Scope

The redesign covers all ten existing navigation areas:

1. Dashboard
2. Website Content
3. Articles
4. Social Publishing
5. Media
6. Leads & CRM
7. Email
8. Advertising
9. Analytics
10. Security & System

The social workspace must visibly support Instagram, Facebook, TikTok, LinkedIn, and X. A platform is only shown as connected when the backend confirms a valid connection. Provider permissions and creator-consent requirements remain authoritative, especially for TikTok.

## 3. Experience and visual direction

- Premium dark charcoal foundation, restrained gold highlights, and subtle teal accents.
- Consistent typography, spacing, surfaces, borders, controls, tables, cards, dialogs, and status indicators.
- Clear hierarchy and useful information density; avoid decorative clutter and oversized empty cards.
- Responsive desktop navigation and mobile navigation with accessible focus, keyboard, and touch behaviour.
- Subtle transitions and feedback, respecting `prefers-reduced-motion`.
- Consistent loading, empty, error, success, and confirmation states.
- Strong contrast and readable light/dark behaviour where supported by the existing theme.

## 4. Functional design by area

### Dashboard
Present meaningful site, content, lead, email, advertising, and operational summaries using existing API data. Highlight actionable warnings and recent activity. Do not fabricate metrics or imply unavailable data exists.

### Website Content and Articles
Improve content discovery, editing, validation, publishing status, revision history, and save feedback. Preserve existing CRUD endpoints and publishing safeguards.

### Media
Improve media browsing, previews, search/filtering where supported, upload feedback, and persistent-storage visibility. Do not claim an upload is durable until the configured storage provider confirms it.

### Social Publishing
Create a polished multi-platform workspace with account state, post composition/previews, status filters, scheduling/calendar, queue visibility, delivery history, and clear error recovery. Preserve draft selection, individual publishing, bulk queueing, and failed-delivery recovery. Publishing remains an explicit user action; approval or queueing is not represented as successful provider delivery. TikTok consent and API restrictions must be explained in the relevant workflow.

### Leads & CRM
Improve lead triage, status visibility, contact context, and follow-up workflow using existing data and permissions. Do not send messages automatically.

### Email and Advertising
Make configuration, campaign/placement status, delivery or performance reporting, and errors easier to understand. Clearly distinguish test/log delivery from real delivery and distinguish configured advertising from approved/live advertising.

### Analytics
Improve chart readability, date/context labels, metric definitions, and empty states. Use only available measured data.

### Security & System
Improve presentation of sessions, password controls, backups, migrations, audit events, and operational warnings. Keep destructive actions behind explicit confirmation.

## 5. Technical approach

- Retain the existing Node.js service, vanilla-JavaScript admin, API routes, PostgreSQL data model, and authentication/authorization.
- Build on the existing `admin/app.js`, `admin/views.js`, `admin/ui.js`, and `admin/admin.css` patterns.
- Introduce shared presentation helpers only where they reduce duplication and preserve current API contracts.
- Avoid unnecessary schema changes. Any required backend change must have a migration, tests, and a rollback consideration.
- Do not introduce a new hosting service or replace the existing Render service.
- Keep provider credentials server-side; never expose secrets in browser code or logs.

## 6. Delivery phases

1. **Admin foundation:** shared design tokens/components, navigation, dashboard, responsive behaviour, accessibility.
2. **Content operations:** Website Content, Articles, and Media.
3. **Social command centre:** platform workspaces, composer/previews, calendar, queue, delivery history, and safe publishing actions.
4. **Business operations:** Leads & CRM, Email, and Advertising.
5. **Intelligence and security:** Analytics, Security & System, regression testing, and deployment verification.

Each phase should be implemented in small reviewable changes, tested, and verified before proceeding to the next dependent phase.

## 7. Safety and compatibility requirements

- Preserve existing records and avoid destructive database operations.
- Preserve current authentication, permissions, CSRF protections, audit logging, and API validation.
- Never auto-publish, auto-send email, or change live settings without a deliberate user action.
- Do not label scheduled, approved, or queued social posts as published until provider delivery is confirmed.
- Retain delivery errors and history when recovering failed posts to drafts.
- Preserve existing public portfolio routes and rendering.
- Respect mobile layouts and reduced-motion preferences.

## 8. Verification and acceptance criteria

- All ten admin areas load and remain usable on desktop and mobile.
- Existing CRUD, article editing/publishing, media workflows, CRM, email, ads, analytics, backups, and security functions continue to work.
- Social platform connection states match backend state; TikTok restrictions are accurately represented.
- Draft selection, individual publish, bulk queue, and failure-to-draft recovery remain functional.
- No unrequested outbound messages or social posts are sent.
- Automated tests pass; changed browser flows are checked at desktop and mobile widths.
- Production deployment targets the existing Render service and is verified through deployment status, logs, and relevant live smoke checks.
- Any external-provider behaviour that cannot be tested without account credentials is explicitly reported as unverified.

## 9. Out of scope

- Rebuilding the public portfolio.
- Replacing the existing backend or database.
- Creating a new Render service.
- Adding unsupported provider integrations or claiming unavailable platform capabilities.
- Sending messages or publishing content automatically without explicit approval.
- Inventing analytics, account connections, or delivery success.

## 10. Review decision

The owner approved proceeding with the full admin-dashboard refresh, the premium charcoal/gold foundation with restrained teal accents, inclusion of TikTok alongside Instagram, Facebook, LinkedIn, and X, and phased delivery. This specification is the approved design baseline for implementation.
