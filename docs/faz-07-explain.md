# Faz 07 — Sorgu ve performans notları (lokal MVP)

- **Panel / rapor / arama:** MVP’de veriler mevcut portföy, sözleşme ve kira takvimi depolarından sayfalanarak birleştirilir; panel özeti hesap revizyonu ile önbelleğe alınır, yazma işlemlerinde `bumpInsightsRevision` ile geçersiz kılınır.
- **Türkçe arama:** `normalizeTurkishSearch` + `search_normalized` (Faz 04 trigram indeksleri) mülk/kiracı listelerinde; global arama sözleşmeleri ilişkili mülk/kiracı metni üzerinden eşleştirir.
- **PostgreSQL:** Üretimde panel için tek seferlik toplama SQL’leri ve `EXPLAIN` kayıtları sonraki iterasyonda eklenebilir; bu makinede birim/entegrasyon testleri bellek içi depo ile çalışır.
- **Dışa aktarma:** CSV `sanitizeCsvCell` ile formül enjeksiyonunu önler; rota başına rate limit ve bellek içi denetim kaydı MVP’de yeterlidir.