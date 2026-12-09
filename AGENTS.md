# Kiracım — Antigravity Workspace Instructions

## Product context

Build a secure, fast, Turkish-first, mobile-first property and tenancy management app named Kiracım. Owners with many residential/commercial properties manage units, tenants, rent terms, contract PDFs, rent schedules, increase reminders and key dates in one place.

## Language

- Talk to the user in Turkish. Code, identifiers, commits and API fields are in English. UI strings are Turkish and live in a locale file, never hardcoded in components.

## Mandatory working protocol

1. Read `ILERLEME.md` first (small status file), then only the requested phase file in `fazlar/`, then rules that apply. Do not read other phase files.
2. Work only on the phase the user names. Never silently implement future phases.
3. Before coding, output: concise plan, files to create/change, assumptions/open questions, security/privacy impact. Wait for approval before: broad architecture changes, data-dropping migrations, enabling external services, deployment, adding a dependency that is not in an ADR.
4. Keep changes small, reviewable, reversible. Do not rewrite unrelated files or regenerate files wholesale.
5. Run lint, type-check, tests and build. Report exact commands and results. Never claim a check passed if it was not run.
6. Tick a TODO checkbox only when the work is done AND verified. Update `ILERLEME.md` at the end.
7. If a requirement is ambiguous or conflicts, ask ONE focused question instead of inventing business rules.
8. Verify any new package exists, is maintained and licence-compatible before adding it. Never invent package names or APIs.
9. Stop and ask if a task would need real user data, production credentials or paid services.

## Architecture principles

- Modular monolith first: clear boundaries between mobile UI, API, domain logic, persistence, file storage, notifications. Extract services only when measurements justify it.
- Business rules live on the trusted server; the client only presents and validates for UX.
- PostgreSQL is the primary store unless an ADR says otherwise. Use migrations, explicit constraints, indexes, cursor pagination, and no N+1 or unbounded queries.
- Contract files live in private object storage (never public paths, never DB blobs).
- Stateless API instances; background jobs (idempotent, retry-safe) for reminders, PDF processing and heavy reports.
- Default stack (to be confirmed in a Faz 01 ADR, not assumed): React Native + Expo + TypeScript, Node.js + TypeScript API, PostgreSQL (+ Row Level Security), S3-compatible private storage, pg-boss for jobs (add Redis only if measured need), FCM/APNs push.

## Product and legal boundaries

- Reminders and calculations are NOT legal advice. Never hardcode a legal rent-increase limit or percentage; store clause text, effective date, calculation method, and value source (`user_entered` / `contract_clause` / `extracted_unverified`).
- Extracted/AI-suggested contract fields stay `unverified` until the owner confirms.
- Out of scope unless approved as a separate phase: rent collection/payments, bank integrations, e-signature, tenant-facing access, identity-document (TCKN/ID scan) collection, accounting integrations.
- Money: integer minor units + ISO currency code, never floats. Dates: due dates are calendar dates; instants are UTC; business logic uses `Europe/Istanbul`. See `.agents/rules/domain-rules.md`.

## Completion report (keep under ~15 lines)

Completed items · files changed · commands run + results · known limitations · security/privacy notes · next recommended TODO.
