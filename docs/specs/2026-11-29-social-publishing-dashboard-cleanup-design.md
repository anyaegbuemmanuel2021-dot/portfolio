# Social Publishing Dashboard Cleanup — Design

Date: 2026-11-29
Repository: `anyaegbuemmanuel2021-dot/portfolio`
Target branch: `main`

## Goal

Make Admin → Social a polished, focused social publishing workspace. The page should help an administrator understand account health, manage publishing behavior, and review the publishing queue without exposing implementation notes or raw debugging output.

## Proposed experience

### 1. Overview
Replace the current repeated platform totals with a compact summary of useful queue states: Published, Drafts, Scheduled, and Failed. Keep platform-specific totals only where they add decision value; avoid duplicate or misleading counters.

### 2. Connected accounts
Present Facebook, Instagram, LinkedIn, X, and TikTok as consistent account cards. Each card shows:
- Platform and concise connection state.
- Connected account name when available.
- The relevant connect/reconnect and disconnect actions.
- An automatic-publishing control only when the integration actually supports it.
- A short platform-specific explanation where behavior differs.

Do not infer that a connected account has publishing permission. Show the real granted/required capability and distinguish connection from publishing readiness.

### 3. Platform behavior and safety
- Facebook, Instagram, LinkedIn, and X retain their existing automatic-publishing controls and server-side behavior.
- TikTok must not be represented as unattended auto-posting. Explain the supported modes accurately: inbox handoff when only `video.upload` is available; direct posting only when `video.publish` is granted and the creator completes required confirmation, privacy, and consent steps.
- Do not weaken TikTok consent or provider restrictions to make the UI appear more automatic.
- Keep all existing OAuth tokens, account connections, provider scopes, callback routes, and publishing records intact.

### 4. Diagnostics and setup
Move lengthy callback URLs, permission lists, Meta configuration walkthroughs, and raw provider errors out of the default view. Put advanced setup details in a collapsed “Connection details” / “Troubleshooting” area per provider. Show a short, actionable summary by default. Preserve technical information needed to diagnose a real failure; do not silently discard it.

### 5. Publishing queue
Keep the existing queue and actions, but present it in a readable table or grouped status view with article, platform, status, and available action. Preserve draft approval, pause, retry, and publish behavior already supported by the application.

### 6. Cleanup and defects
Remove duplicated instructions and stale copy. Fix the literal `[object HTMLElement]` output by correcting the rendering/data handling at its source, not by hiding arbitrary content. Remove any debugging text that is not part of the intended admin experience.

## Implementation boundaries

- Work only in the existing portfolio repository and existing Render service.
- Keep the current social integration APIs and database schema unless inspection proves a narrowly scoped change is necessary.
- No credential, token, account, article, or publishing-history deletion.
- No automatic publishing behavior changes as part of a visual cleanup.
- Preserve responsive behavior and existing admin authorization.

## Verification

- Run the repository's relevant social integration and admin UI tests, plus the standard quality checks.
- Add or update tests for any changed rendering or state labels.
- Confirm the generated dashboard contains no `[object HTMLElement]` output.
- Confirm connected accounts and their actions still render accurately for connected, disconnected, and error states.
- Confirm TikTok copy never promises unattended publishing and reflects the actual granted scopes.
- Deploy only after tests pass; verify the existing Render service deployment and live admin page.

## Acceptance criteria

The Social page has a clear hierarchy, concise account cards, useful queue summaries, progressive disclosure for technical diagnostics, no duplicated setup wall of text, no raw object-string output, and no loss of existing integrations or publishing data.
