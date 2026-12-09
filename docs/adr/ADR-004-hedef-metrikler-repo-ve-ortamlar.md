# ADR-004: Hedef Metrikler, Repo Yapısı, Süreç ve Ortamlar

- **Durum:** Önerildi (Faz 01 Varsayılanı)
- **Tarih:** 2026-12-06

## 1. Performans, Ölçek ve Maliyet Hedefleri

| Metrik / Varsayım                              | Hedef / Başlangıç Değeri                                                                                                                                                              |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **API p95 gecikme (liste/detay okuma)**        | `< 300 ms`                                                                                                                                                                            |
| **Mobil soğuk açılış (orta segment Android)**  | `< 2 sn`                                                                                                                                                                              |
| **Liste kaydırma akıcılığı**                   | `1.000+` satırda takılmasız (sanallaştırılmış liste)                                                                                                                                  |
| **İlk 12 ay ölçek varsayımı**                  | ~1.000–5.000 aktif sahip hesabı; hesap başına ort. 5–30 bağımsız bölüm; toplam ~10.000–100.000 PDF sözleşme                                                                           |
| **Tahmini aylık altyapı maliyeti (başlangıç)** | ~35–90 USD/ay (yönetilen PostgreSQL küçük düğüm + API container + S3 depolama + CI/izleme ücretsiz/düşük katman). Kullanıcı sayısı arttıkça ölçümle ölçeklenir; bütçe alarmı kurulur. |

## 2. Repo Yapısı, Branch Stratejisi ve İş Akışı

- **Repo yapısı (Önerilen Monorepo):**
  - `apps/mobile` — React Native + Expo uygulaması
  - `apps/api` — Node.js + TypeScript modüler monolit API + `pg-boss` worker
  - `packages/shared` — Ortak doğrulama şemaları, domain yardımcıları (para/tarih/TR), OpenAPI tipleri
  - `docs/` — Kapsam, akışlar, ADR'ler, veri envanteri ve tehdit modeli
- **Branch stratejisi:** `main` her zaman yayına hazır kararlı daldır. Kısa ömürlü görev dalları (`feat/...`, `fix/...`, `docs/...`) PR + otomatik CI kontrolleri (lint, type-check, test, secret scan) geçtikten sonra `main`'e alınır.
- **Commit kuralı:** Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`, `test:`); her mantıksal değişiklik veya tamamlanan faz adımı için ayrı temiz commit; derleme/üretilen çıktılar commit edilmez.
- **Faz akışı:** Her faz yalnızca kendi kapsamını uygular; `ILERLEME.md` ve ilgili faz dosyası yalnızca doğrulama tamamlandıktan sonra güncellenir.

## 3. Ortamlar (`local`, `staging`, `production`)

Her ortam veri, kimlik bilgisi ve depolama açısından tamamen izoledir:

| Ortam            | Amaç                                                                          | Veri ve Anahtar Kuralı                                                                                                                                          |
| ---------------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`local`**      | Geliştirici makinesi (Docker Compose ile PostgreSQL + S3 emülatörü ör. MinIO) | Yalnızca sentetik Türkçe test verisi (`seed`); gerçek kullanıcı verisi veya üretim anahtarı bulunmaz.                                                           |
| **`staging`**    | Yayın öncesi entegrasyon, migration ve mobil testleri                         | Üretimden ayrı DB, ayrı S3 bucket, ayrı JWT/push anahtarları. Üretim DB yedeği asla staging'e kopyalanmaz.                                                      |
| **`production`** | Canlı kullanıcı trafiği                                                       | Yönetilen şifreli DB + günlük yedekleme (RPO/RTO Faz 09'da test edilir), ayrı S3 bucket, secret manager üzerinden enjekte edilen gizli anahtarlar, zorunlu TLS. |
