# Faz 04 — Liste ve arama ölçümü

Hedef: ADR-004 liste/detay okuma p95 `< 300 ms`.

## Uygulama ölçümü

`apps/api/src/test/portfolio.integration.test.ts` içinde 1.000 mülk ve 5.000 bölüm sentetik veriyle şu çağrılar ölçüldü ve her biri 300 ms altında tamamlandı:

- mülk listesi, `createdAt desc`, limit 20
- mülk araması `q=Şişli`
- bölüm araması `q=1`

Bu ölçüm bellek içi depo üzerinden yapıldı. PostgreSQL kurulu olmadığı için `EXPLAIN` bu ortamda çalıştırılamadı.

## Sorgu şekli

Üretim sorguları `apps/api/src/modules/portfolio/portfolio.list-sql.ts` içindedir. Arşivlenmemiş liste `archived_at IS NULL` ile kısmi indekse uyar:

- `idx_properties_account_active_created` (`account_id, created_at DESC, id DESC`)
- `idx_properties_account_sort_name` / `idx_properties_account_sort_city`
- `idx_units_account_active_created`
- `idx_tenants_account_active_created` / `idx_tenants_account_sort_name`
- arama: `search_normalized LIKE` ve `gin_trgm_ops` (`idx_*_search_trgm`)

PostgreSQL ayağa kalkınca `EXPLAIN (ANALYZE, BUFFERS)` bu sorgularda Index Scan veya Bitmap Index Scan beklenir. O çıktı alınmadan kabul maddesindeki indeks işareti kapatılmaz.
