---
trigger: always_on
description: Maintainable, testable, token-efficient development conventions for Kiracım.
---

# Development rules

- Simplest architecture that meets measured needs. No library or service without a clear reason and an ADR entry.
- Strict typing (`strict` TypeScript, no `any` without a comment), small modules, clear names, centralized error handling and one error format.
- Separate UI, use-case, domain and infrastructure layers. Domain rules (rent schedule, increase calculation, reminder timing) are pure functions with unit tests.
- Document API contracts (OpenAPI) and DB schema; validate requests/responses; version the API.
- Lists: cursor pagination, sensible limits, indexes for frequent filters, select only needed columns.
- Slow work (reminders, PDF processing, reports) runs in idempotent, retry-safe background jobs with idempotency keys.
- Tests: unit (domain), integration (API + DB, including cross-account denial), e2e for critical flows (add property → add tenant → upload contract → set increase rule → receive reminder).
- No hardcoded secrets, production URLs or real personal data in code or fixtures. Use synthetic Turkish test data.
- Conventional commits (`feat:`, `fix:`, `chore:`), one logical change per commit, one commit per finished phase step. Never commit generated or build output.
- UI strings only via locale files; dates/currency via shared formatters (tr-TR).

## Token and context efficiency

- Read only the active phase, `ILERLEME.md` and directly relevant files. Prefer search/grep and line ranges over opening whole files. Never dump the repo into context.
- Edit with targeted diffs; do not regenerate whole files. Do not paste large files or long logs into chat; summarize them.
- Keep plans, reports and prompts short. Reuse existing patterns; check for an existing helper before writing a new one.
- Keep files focused (~300 lines or less) so future tasks need less context.
- Do not add generic boilerplate, speculative abstractions or unused code.
