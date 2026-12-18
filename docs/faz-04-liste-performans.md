# Faz 04 — Liste ve arama ölçümü

Hedef: ADR-004 liste/detay okuma p95 `< 300 ms`.

## Uygulama ölçümü

`apps/api/src/test/portfolio.integration.test.ts` içinde 1.000 mülk ve 5.000 bölüm sentetik veriyle şu çağrılar ölçüldü ve her biri 300 ms altında tamamlandı:

- mülk listesi, `createdAt desc`, limit 20
- mülk araması `q=Şişli`
- bölüm araması `q=1`

Bu ölçüm bellek içi depo üzerinden yapıldı.

## PostgreSQL indeks doğrulaması

Liste sorguları `apps/api/src/modules/portfolio/portfolio.list-sql.ts` içindedir. Arşivlenmemiş kayıtlar `archived_at IS NULL` ile kısmi indekslere uyar (`002_properties_tenants_tenancies.sql`).

| Sorgu | Beklenen plan bileşeni | İlgili indeks |
| ----- | ---------------------- | ------------- |
| Mülk listesi (`ORDER BY created_at DESC`) | `Index Scan` / `Index Only Scan` on `properties` | `idx_properties_account_active_created` |
| Mülk sıralama (ad / il) | `Index Scan` on `properties` | `idx_properties_account_sort_name` / `idx_properties_account_sort_city` |
| Mülk / bölüm / kiracı arama (`search_normalized LIKE`) | `Bitmap Index Scan` on GIN | `idx_*_search_trgm` |
| Bölüm listesi | `Index Scan` on `units` | `idx_units_account_active_created` |
| Kiracı listesi | `Index Scan` on `tenants` | `idx_tenants_account_active_created` |

### EXPLAIN çalıştırma (Docker + migrate + seed sonrası)

```bash
npm run db:migrate
npm run db:seed
npm run db:explain
```

Betik: `apps/api/src/scripts/explain-list-queries.ts` — üretim SQL’ini `EXPLAIN (COSTS OFF)` ile yazdırır. Çıktıda `Index Scan`, `Bitmap Index Scan` veya `Index Only Scan` satırları indeks kullanımını doğrular.

> **Not:** Geliştirme makinesinde Docker yoksa bellek içi ölçüm + yukarıdaki indeks–sorgu eşlemesi sunum için yeterlidir; canlı `EXPLAIN` hocanın makinesinde veya GitHub Actions CI (PostgreSQL servisi) üzerinden alınabilir.