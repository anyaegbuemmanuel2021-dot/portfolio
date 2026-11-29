# Portfolio admin security controls

This document records the security boundaries implemented in the portfolio application and the operational checks required before a production release.

## Protected data

Treat database exports and the media library as sensitive. They can contain administrator password hashes, contact submissions, lead details, private documents, email activity, article drafts, social publishing records, and integration configuration.

## Implemented controls

- Administrator passwords are stored as scrypt hashes; plaintext passwords are not stored.
- Session tokens are stored as SHA-256 hashes. Cookies are HttpOnly, SameSite=Strict, and Secure in production.
- Sessions have an absolute expiry and a configurable inactivity timeout (SESSION_IDLE_MINUTES, default 60). Idle sessions are revoked server-side.
- Password changes invalidate outstanding reset links and revoke other sessions. Password resets are single-use and revoke all sessions.
- Authenticated state-changing requests require the CSRF token. In production they must also carry a trusted Origin or Referer.
- Role permissions are checked at the route boundary.
- Login, reset and general API requests are rate-limited; failed login events are tracked.
- Admin/API responses are marked no-store and noindex; security headers and CSP are applied.
- OAuth state is single-use; social access and refresh tokens are encrypted at rest using the application secret.
- Public media delivery is limited to supported raster images. PDF and DOCX media require an authenticated administrator with media permission and are sent with private, no-store caching. Legacy local `/media/...` URLs are redirected through the same database-backed permission-checked endpoint; the storage directory is not served directly.
- Audit logs and security events are available in Security & System.
- Web-based database import is disabled in production. Backup export is a sensitive operation and must be stored privately.

## Production configuration review

Before enabling or changing production configuration, verify these values in the hosting environment without copying secrets into tickets, chat, logs, or screenshots:

- AUTH_SECRET: unique high-entropy secret, at least 32 characters. It is also used for encryption-derived keys; rotation requires a planned reconnection/re-encryption process for social credentials.
- SITE_URL: canonical HTTPS origin.
- ENFORCE_SITE_HOST=true: enable host validation and populate SITE_HOST_ALLOWLIST only for legitimate alternate hosts.
- SESSION_HOURS: absolute session lifetime, no more than 12 hours.
- SESSION_IDLE_MINUTES: inactivity timeout, no more than 60 minutes unless a deliberate exception is approved.
- TRUST_PROXY=true: enable only when the hosting proxy reliably overwrites CF-Connecting-IP; never trust arbitrary X-Forwarded-For values.
- Turnstile site and secret keys: configure both for supported public forms.
- Provider credentials: keep them in server-side environment variables, never in frontend bundles or public repository files.

The Security & System page reports configuration posture without returning secret values. A ready result means the setting passes the local configuration check; it is not a substitute for verifying the hosting environment and provider account.

## Operational handling

1. Use a unique administrator password and do not reuse it on other services.
2. Review active sessions and recent security events after any suspicious sign-in or unexpected admin action.
3. Revoke other sessions and change the administrator password if compromise is suspected.
4. Keep database backups encrypted at rest in a private storage location with restricted access. The manual JSON export includes sensitive data; do not email it or place it in a public folder.
5. Test restoration against a separate database before relying on a backup for recovery.
6. Rotate exposed provider credentials at the provider, then reconnect the integration through the admin workflow.
7. Do not enable public document delivery unless the document is intentionally public and has been reviewed.

## Automated repository safeguards

- Dependabot proposes weekly npm dependency and GitHub Actions updates.
- CodeQL runs on pushes, pull requests, and a weekly schedule using the extended JavaScript/TypeScript security query set.
- Gitleaks scans full Git history on pushes and pull requests, with an additional weekly scan.
- CI currently installs dependencies with `npm install --no-audit --no-fund`, runs the application test suite, validates syntax and backup scripts, and runs `npm audit --audit-level=high` across the dependency tree. This repository does not currently contain a package lockfile, so installs are not lockfile-pinned; adding and maintaining a lockfile remains a supply-chain hardening task.
- Root `SECURITY.md` documents private vulnerability reporting and safe testing expectations.

These repository checks do not verify third-party account settings, deployment secrets, or cloud resource permissions.

## Remaining hardening work / limitations

- Password-only sign-in does not currently enforce a second factor. Treat Google identity login as a separate configured sign-in method, not proof that MFA is enforced for every account.
- The posture panel reports application configuration; it does not independently validate Render dashboard permissions, database network restrictions, backup-storage ACLs, provider-console settings, or account recovery settings.
- No external penetration test or production credential verification is represented by the automated test suite.