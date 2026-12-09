# Faz 01 — Ürün Tanımı, Kapsam ve Mimari

**Süre:** Hafta 1 / Gün 1–3 · **Bağımlılık:** yok

**Hedef:** Ne yapılacağı, ne yapılmayacağı ve hangi teknik/hukuki sınırlarla yapılacağı yazılı ve onaylı olsun.

## TODO

### Ürün ve kapsam

- [x] Tek sayfalık ürün vizyonu: problem, hedef kullanıcı (çok mülklü sahip), başarı ölçütleri (ör. ilk mülkü 60 sn içinde ekleme).
- [x] MVP kapsamı: mülk, bağımsız bölüm, kiracı, sözleşme (PDF), kira dönemi, ödeme kaydı, hatırlatma.
- [x] Roller: mülk sahibi/hesap yöneticisi. Ekip üyesi/emlakçı rolü MVP dışı, ayrı kapsam olarak not edilir.
- [x] Bina → daire/dükkan hiyerarşisi ve konut/ticari ayrımı.
- [x] Gerçek senaryo listesi: tek kiracı, birden fazla kiracı/kefil, zeyilname (ek protokol), yenileme, erken fesih, boş dönem, döviz cinsi kira.
- [x] Kira artış kuralı örnekleri: sabit tutar (ör. 6 ayda bir +5.000 ₺), yüzde, kullanıcı girişli endeks, kademeli. Hukuki uygunluk kullanıcı/uzman doğrulamasına bırakılır.
- [x] Terim sözlüğü (TR ↔ EN): bina, bağımsız bölüm, kiracılık, sözleşme, zeyilname, depozito, artış kuralı.
- [x] MVP dışı listesi: online tahsilat, e-imza, kiracı portalı, muhasebe/banka entegrasyonu, TCKN/kimlik belgesi toplama.
- [x] İş modeli taslağı (ücretsiz katman sınırı, abonelik) ve mağaza uygulama içi satın alma kuralları notu; karar ertelenebilir.

### Mimari ve standartlar

- [x] ADR'ler: mobil teknoloji, API çatısı, veritabanı, dosya depolama, iş kuyruğu, push sağlayıcı, hosting/bölge.
- [x] ADR: çok kiracılı veri izolasyonu (account_id + PostgreSQL RLS).
- [x] ADR: para (minor unit) ve tarih/saat (Europe/Istanbul, date vs timestamptz) standartları.
- [x] ADR: Türkçe arama/sıralama (collation, İ/ı normalizasyonu).
- [x] Hedef metrikler: API p95, soğuk açılış, kullanıcı/mülk ölçeği varsayımı, aylık altyapı maliyet tahmini.
- [x] Repo yapısı, branch stratejisi, commit kuralı, `ILERLEME.md` akışı.
- [x] Ortamlar: local, staging, production (veri ve anahtar ayrımı).

### Gizlilik ve risk

- [x] Kişisel veri envanteri (alan, amaç, saklama süresi, işleyici) ve minimum alan kararı.
- [x] İlk tehdit modeli (STRIDE/OWASP ASVS ve MASVS başlıkları).
- [x] KVKK uzman incelemesi gerektiren konuları işaretle: aydınlatma, açık rıza, VERBİS, yurt dışı aktarım (bulut/AI sağlayıcı), saklama-imha.

## Kabul kriterleri

- [x] Kapsam dokümanı ve MVP dışı listesi onaylandı.
- [x] Tüm ADR'ler yazıldı; belirsiz kalan madde yok veya açık soru olarak listelendi.
- [x] Veri envanteri ve tehdit modeli ilk sürümü hazır.

## Çıktılar

- [x] `docs/kapsam.md`, `docs/akislar.md`, `docs/adr/*.md`, `docs/tehdit-modeli.md`, `docs/veri-envanteri.md`

> Çalışma protokolü `AGENTS.md` içindedir. Bu fazın dışına çıkma; yalnızca doğrulanmış maddeleri işaretle.
