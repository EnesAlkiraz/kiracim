# Değişiklik günlüğü

Biçim [Keep a Changelog](https://keepachangelog.com/tr/1.1.0/) ile uyumludur. Bu depo okul projesi **lokal MVP** teslimi içindir; mağaza yayını yapılmamaktadır.

## [1.0.0] — 2026-12-18 (lokal MVP)

### Özet

Kiracım; mülk, kiracı, sözleşme PDF’i, kira takvimi, artış kuralları ve hatırlatıcıları tek hesaptan yöneten mobil öncelikli bir uygulamadır. Bu sürüm hocaya sunulabilir **yerel** çalışan tam yığın (API + PostgreSQL + Expo mobil) teslimidir.

### Eklenenler

- Monorepo: `@kiracim/shared`, `@kiracim/api`, `@kiracim/mobile`
- Kimlik doğrulama, çoklu kiracı izolasyonu (RLS), mülk/kiracı/kiracılık veri modeli
- Sözleşme PDF yükleme ve kira koşulları; kira dönemleri, artış kuralları, pg-boss hatırlatıcı işleri
- Panel, arama ve rapor/özet uçları
- Mobil: tasarım sistemi, çevrimdışı salt-okunur önbellek, ağ dayanıklılığı, uygulama kilidi, derin bağlantı iskeleti
- Güvenlik: Zod doğrulama, rate limit, log redaksiyonu, `secret-scan` ve `audit:deps` betikleri
- Dokümantasyon: ADR’ler, KVKK taslak metni, lokal yedekleme notu, faz kontrol özetleri

### Bilinçli kapsam dışı (lokal teslim)

Canlı yayın, mağaza, CI/CD uzaktan koşumu, Sentry/uptime, yük testi, üretim analitiği, VERBİS/avukat onaylı metinler, ödeme/tahsilat entegrasyonu.

### Yerel çalıştırma

`README.md` içindeki **Lokal Çalıştırma Rehberi** veya `npm run dev` (Docker + migration + seed + API + Expo).

---

## Gelecek — v1.1 adayları (onay gerektirir)

Aşağıdakiler ayrı kapsam ve mimari karar ister; v1.0 lokal MVP’de yoktur:

- Ekip / emlakçı rolü ve yetki paylaşımı
- Kiracı portalı (salt okuma veya sınırlı işlem)
- E-imza ve resmi sözleşme akışı
- Takvim (ICS) dışa aktarımı ve widget
- Otomatik endeks / TÜFE veri beslemesi ile artış önerisi
- Tahsilat ve banka entegrasyonu
- Tam çok dilli arayüz (yalnızca i18n iskeleti mevcut)
- Mağaza yayını, push ölçümü, ürün analitiği ve yayın sonrası operasyon (Faz 10 üretim maddeleri)

[1.0.0]: CHANGELOG.md#100--2026-12-18-lokal-mvp
