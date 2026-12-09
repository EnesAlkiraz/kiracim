---
trigger: model_decision
description: Apply when writing API endpoints, queries, lists, jobs, caching, or mobile rendering and startup code.
---

# Performance rules

- Targets (confirm in Faz 01/09): API p95 < 300 ms for list/detail reads; cold start < 2 s on a mid-range Android; list scrolling stays smooth with 1,000+ rows.
- Measure before optimizing; record the measurement in the PR/report. Add indexes from real query plans (`EXPLAIN ANALYZE`), not guesses.
- API: cursor pagination, field selection, gzip/brotli, ETag/conditional requests for read-heavy data, no N+1, bounded queries, request timeouts.
- Dashboard numbers come from pre-aggregated or cached summaries invalidated on write, not from scanning all rows per request.
- Uploads/downloads go directly to/from object storage via signed URLs; the API never streams large files.
- Jobs: batch, idempotent, with backoff; never block request threads with PDF/OCR/report work.
- Mobile: virtualized lists (e.g. FlashList), memoize rows, lazy-load screens, compress/resize images, no heavy work on the JS thread at startup, track bundle size and fail CI on large regressions.
- AI/OCR calls (if approved) are user-triggered, cached per file hash, quota-limited and send only needed pages, to keep token cost bounded.
