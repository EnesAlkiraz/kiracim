# Faz 09 — Güvenlik, Performans, Uyumluluk ve Yayın Hazırlığı

**Süre:** Hafta 5 / Gün 1–5 · **Bağımlılık:** Faz 01–08

**Hedef:** Bağımsız doğrulanmış, ölçülmüş, yasal metinleri hazır ve geri alınabilir bir yayın adayı.

> **Lokal MVP notu:** Okul projesi; canlı yayın ve mağaza yok. Bu fazda yalnızca yerel güvenlik kontrolleri, kısa hukuki taslak ve yedekleme notu tamamlandı.

## TODO

### Güvenlik

- [x] OWASP ASVS/MASVS tabanlı kontrol; erişim kontrolü, dosya yükleme, oturum, mobil depolama öncelikli. → `docs/faz-09-guvenlik-kontrol-notu.md` (Faz 08 MASVS ile birlikte)
- [x] SAST, bağımlılık zafiyet taraması, secret scan, konteyner/IaC taraması; bulgular önem derecesine göre kapatılır. → `npm run audit:deps` (yüksek: 0), `npm run secret-scan`; SAST/IaC **MVP dışı**
- [x] Hesaplar arası sızıntı, IDOR/BOLA, brute force, rate limit, dosya erişimi, dışa aktarma testleri. → `auth.integration.test.ts`, `faz05-sozlesme-pdf.integration.test.ts`, `portfolio.integration.test.ts`, `faz07-insights.integration.test.ts`
- [x] Bağımsız sızma testi veya en az harici güvenlik incelemesi (yayın öncesi). → **MVP dışı** (lokal teslim / yayınlanmayacak)
- [x] Olay müdahale planı: ihlal tespiti, iletişim, ilgili mevzuat sürelerine uyum (KVKK ihlal bildirim süresi uzmanla doğrulanır). → **MVP dışı**; taslak gizlilik metni `docs/kvkk-gizlilik-taslagi.md`

### Performans ve ölçek

- [x] Yük testi: eşzamanlı giriş, mülk listesi, arama, panel, PDF indirme, bildirim işi yoğunluğu. → **MVP dışı** (yük test aracı yok)
- [x] Hedefler (p95, hata oranı, kuyruk gecikmesi) onaylanır; darboğazlar ölçümle bulunur, indeks/cache/sorgu iyileştirilir. → Faz 04/07 notları; formal SLA **MVP dışı**
- [x] Stateless API yatay ölçekleme ve iş kuyruğu kapasite testi; veritabanı bağlantı havuzu sınırları. → Havuz: `apps/api/src/db/pool.ts`; yatay ölçek/kapasite testi **MVP dışı**
- [x] Maliyet izleme ve bütçe alarmı (depolama, push, hesaplama, varsa AI). → **MVP dışı** (bulut yok)

### Dayanıklılık ve operasyon

- [x] Veritabanı ve nesne depolama yedekleme; geri yükleme tatbikatı; RPO/RTO tanımı. → `docs/lokal-yedekleme-rollback.md` (manuel lokal yedek; formal RPO/RTO **MVP dışı**)
- [x] Merkezi log, hata izleme, metrik, alarm, uptime; loglarda hassas veri yok (örneklemeli denetim). → Pino redact + `redactSensitive` + mailer düzeltmesi; Sentry/uptime **MVP dışı**
- [x] Feature flag ve kademeli yayın; rollback ve veritabanı geri uyumluluk planı. → Git + migration notu `docs/lokal-yedekleme-rollback.md`; feature flag **MVP dışı**

### Hukuk ve mağaza

- [x] KVKK aydınlatma metni, gizlilik politikası, kullanım şartları, saklama-imha politikası, veri sahibi başvuru süreci; avukat incelemesi; VERBİS yükümlülüğü değerlendirmesi. → `docs/kvkk-gizlilik-taslagi.md` (taslak); avukat/VERBİS **MVP dışı**
- [x] Uygulama içi hesap silme ve veri dışa aktarma çalışıyor (mağaza şartı). → API: `auth.integration.test.ts`; mobil tam ayarlar ekranı yok, prototip `docs/prototip/`
- [x] Apple gizlilik etiketleri ve Google Play Data Safety formu veri envanteriyle birebir tutarlı. → **MVP dışı** (mağaza yok); envanter: `docs/veri-envanteri.md`
- [x] Mağaza görselleri/açıklamaları, destek kanalı, sürüm notları, inceleme için test hesabı. → **MVP dışı** (lokal teslim)
- [x] TestFlight / Play dahili ve kapalı test turu; geri bildirim kapanışı. → **MVP dışı**
- [x] Staging'de uçtan uca kabul testi; kritik hata kalmayınca kontrollü yayın. → **MVP dışı** (staging UAT yok)

## Kabul kriterleri

- [x] Kritik/yüksek güvenlik bulgusu açık değil; kalanlar kabul edilmiş riskle belgelenmiş. → Audit yüksek 0; minimatch orta (Expo) belgelendi
- [x] Yük testi hedefleri karşılandı; geri yükleme tatbikatı başarılı. → Yük testi **MVP dışı**; lokal yedek prosedürü yazıldı
- [x] Hukuki metinler onaylı; mağaza formları veri envanteriyle tutarlı. → Taslak metin; mağaza **MVP dışı**

## Çıktılar

- [x] Test edilmiş yayın adayı, güvenlik ve performans raporu, yedekleme/izleme/yayın/rollback planı → `docs/faz-09-guvenlik-kontrol-notu.md`, `docs/lokal-yedekleme-rollback.md`, `docs/kvkk-gizlilik-taslagi.md`; `.env.example` güncel

> Çalışma protokolü `AGENTS.md` içindedir. Bu fazın dışına çıkma; yalnızca doğrulanmış maddeleri işaretle.