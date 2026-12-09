---
trigger: model_decision
description: Apply when touching money, dates, rent schedules, rent increases, reminders, contracts or Turkish text handling.
---

# Domain rules

## Money

- Store amounts as integer minor units (kuruş/cent) plus ISO 4217 code (TRY, USD, EUR). Never use floats. One rounding policy, centralized and tested.
- Display with tr-TR formatting (`1.234,56 ₺`).

## Dates and time

- Due/start/end dates are calendar dates (`date`, no time). Event instants are `timestamptz` in UTC. Business calculations use the `Europe/Istanbul` zone via a maintained date library; Türkiye is fixed UTC+3 today, but never hardcode the offset.
- Month-end rule must be explicit and tested (e.g. start 31 Jan + 1 month; 29 Feb; payment day 31).
- Reminder triggers are computed from calendar dates and sent at the user's chosen local time, with quiet hours.

## Rent increase

- An increase rule = type (fixed amount / percentage / user-entered index), interval, first effective date, source (`contract_clause` | `user_entered`), clause reference. Output is a forecast labelled "tahmin"; the owner must confirm before a new rent period is created.
- Never hardcode a legal limit. Residential and commercial rules may differ; show a neutral notice that legal compliance must be verified.

## Data integrity

- A unit cannot have overlapping active tenancies (DB exclusion constraint on date range).
- Contract revisions are new versions; the original PDF is never modified.
- Prefer archive over hard delete; hard delete only via retention/deletion jobs.

## Turkish text

- Case-insensitive search must handle `İ/ı/I/i` and diacritics correctly (locale-aware `tr` collation or normalized search column); test with `İstanbul`, `ığdır`, `Şişli`.
