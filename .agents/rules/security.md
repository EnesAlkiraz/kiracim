---
trigger: always_on
description: Security, privacy, data isolation and secure file handling rules for Kiracım.
---

# Security and privacy rules

## Data and access

- Property, tenant, contract, address and rent data is private personal/business data. Collect the minimum. Do NOT collect TCKN, ID scans or IBAN unless an approved ADR defines field-level encryption, purpose and retention.
- Enforce account isolation on the server for every read, write, download, export, search and background job. Never trust a client-supplied owner/account ID. Defence in depth: PostgreSQL Row Level Security or an equivalent mandatory query scope.
- Deny by default; check ownership at resource level (prevent IDOR/BOLA and mass assignment). Add automated cross-account denial tests for every new endpoint.

## Authentication and sessions

- Hash passwords with Argon2id (or a maintained equivalent); reject known-breached/weak passwords; never store plaintext secrets.
- Short-lived access tokens, rotating refresh tokens with reuse detection, per-device session list and revocation. Tokens in Keychain/Keystore (secure storage), never in plain local storage or logs.
- Support optional MFA (TOTP) and app lock (biometric/PIN). Rate-limit and lock out brute force on login, reset, verification.

## Input, API and files

- Validate every request/response with explicit schemas; parameterized queries only; encode output; protect against XSS, injection, SSRF, CSRF (if cookies), open redirect.
- Rate limit auth, upload, search, export and other expensive endpoints.
- Uploads: allowlist type, size limit, real signature/MIME check, strip/neutralize active PDF content, malware scan, opaque random storage keys, no path traversal, never execute or serve from a public path. Store a SHA-256 of the original.
- Downloads: authorize first, then short-lived signed URL. Do not expose bucket paths.
- CSV/Excel exports: neutralize formula injection (cells starting with `=`, `+`, `-`, `@`).

## Platform and secrets

- TLS everywhere; managed encryption at rest for DB, backups, object storage. Secrets only in a secret manager / env vars; commit `.env.example` with placeholders; run secret scanning in CI and pre-commit.
- Mobile: no secrets in the app bundle; hide sensitive content in app switcher; encrypt any offline cache; sensitive screens excluded from OS backups where possible.
- Third-party/AI processors: send only what is needed, only with explicit user action/consent, never contract text to an unreviewed provider; document each processor in the data inventory.

## Logging and audit

- Never log passwords, tokens, full contract contents or unnecessary personal data; redact identifiers.
- Append-only audit events for: contract view/download/replace/delete, rent-term change, tenant delete/archive, export, login/session revocation, account deletion.

## Lifecycle

- Provide in-app account deletion, data export and retention/destruction jobs, consistent with a lawyer-reviewed privacy policy (KVKK).
- Never claim the system is vulnerability-free. Require dependency scan, SAST, secret scan, security tests, backups, monitoring and periodic independent review before production.
