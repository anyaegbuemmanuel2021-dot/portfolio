# Security policy

## Supported versions

Security fixes are applied to the current default branch. Older deployed revisions may not receive fixes; update to the latest reviewed release after changes are approved.

## Reporting a vulnerability

Please do not publish exploit details, credentials, personal data, or proof-of-concept attacks in a public issue or pull request.

Use GitHub's **Report a vulnerability** / private security advisory feature for this repository when it is available. If private reporting is not enabled, contact the repository owner through their GitHub profile and request a private reporting channel before sharing technical details.

Include the affected component, impact, reproduction steps, and any safe evidence needed to confirm the issue. Do not include live secrets, real customer data, or destructive payloads.

## Response expectations

The maintainer will acknowledge a credible report when practical, investigate it, and coordinate a fix or mitigation before public disclosure. Response and remediation timelines depend on severity and the ability to reproduce the issue.

## Scope and safe testing

Only test systems you own or have explicit permission to assess. Do not access, modify, delete, or export other people's data. Avoid denial-of-service testing, credential stuffing, phishing, and social engineering. Stop if testing exposes private data or affects service availability.

## Current limitations

Admin sign-in currently uses email and password; mandatory multi-factor authentication is not enabled. Application-level controls and automated checks do not replace independent penetration testing or verification of hosting, database, backup-storage, and provider-account permissions.
