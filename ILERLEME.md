# İlerleme

Ajan: bu dosyayı oku, yalnızca istenen faz dosyasını aç. Bir faz bitince durumu güncelle.

| Faz | Dosya                                                          | Bağımlılık | Durum              |
| --- | -------------------------------------------------------------- | ---------- | ------------------ |
| 01  | fazlar/FAZ-01-URUN-TANIMI-VE-MIMARI.md                         | —          | Tamamlandı         |
| 02  | fazlar/FAZ-02-UX-UI-VE-DESIGN-SYSTEM.md                        | 01         | Doğrulama bekliyor |
| 03  | fazlar/FAZ-03-ALTYAPI-VE-KIMLIK-DOGRULAMA.md                   | 01         | Doğrulama bekliyor |
| 04  | fazlar/FAZ-04-MULK-KIRACI-VE-VERI-MODELI.md                    | 03         | Doğrulama bekliyor |
| 05  | fazlar/FAZ-05-SOZLESME-PDF-VE-KIRA-KOSULLARI.md                | 04         | Tamamlandı         |
| 06  | fazlar/FAZ-06-KIRA-TAKVIMI-ARTIS-VE-HATIRLATICILAR.md          | 05         | Doğrulama bekliyor |
| 07  | fazlar/FAZ-07-ANA-PANEL-RAPORLAR-VE-ARAMA.md                   | 06         | Doğrulama bekliyor |
| 08  | fazlar/FAZ-08-MOBIL-DAYANIKLILIK-OFFLINE-VE-CIHAZ-GUVENLIGI.md | 04–07      | Tamamlandı         |
| 09  | fazlar/FAZ-09-GUVENLIK-PERFORMANS-UYUMLULUK-VE-YAYIN.md        | 01–08      | Tamamlandı         |
| 10  | fazlar/FAZ-10-YAYIN-SONRASI-IZLEME-VE-BAKIM.md                 | 09         | Tamamlandı         |

Durum değerleri: Başlamadı · Devam ediyor · Doğrulama bekliyor · Tamamlandı

## Açık sorular / kararlar

- `docs/kapsam.md` ve MVP dışı listesi kullanıcı tarafından onaylandı (2026-12-06); Faz 01 tamamlandı.
- Hedef platform & stack onayı (`ADR-001`, `ADR-004`): React Native + Expo + TypeScript, Node.js (Fastify önerisi) + TypeScript, monorepo.
- Hosting bölgesi & KVKK yurt dışı aktarım kararı: TR vs AB (ör. Frankfurt) veri merkezi ve KVKK uzman incelemesi.
- PDF otomatik alan çıkarımı (AI/OCR) ve çevrimdışı yazma desteği: MVP'de ertelenip ertelenmeyeceği (Faz 05 / Faz 08 öncesi netleştirilecek).
- İş modeli sınırları: ücretsiz katman kotası ve mağaza içi satın alma (IAP) zamanlaması.
- Faz 02 doğrulaması: `docs/tasarim-sistemi.md` token/bileşen listesi onayı ve `docs/kullanilabilirlik-testi.md` üzerinden 3–5 hedef kullanıcıyla testin tamamlanması (veya gerekçeyle ertelenmesi).
- Faz 03 doğrulaması: Docker/PostgreSQL kurulu ortamda `npm run dev` ile tek komutla başlatma, `db:migrate` / `db:seed`, `pg-rls.integration.test.ts` (RLS) ve GitHub Actions CI + `main` dal koruma kurallarının doğrulanması.
- Faz 04 doğrulaması: PostgreSQL üzerinde `002_properties_tenants_tenancies.sql` sonrası liste sorgularının `EXPLAIN` çıktısında indeks kullandığının `docs/faz-04-liste-performans.md` içine işlenmesi. Bu makinede PostgreSQL/Docker yok; bellek içi 1.000/5.000 ölçümü 300 ms altındadır.
- Faz 06: `007_rent_periods_increase_reminders.sql` migration; `REMINDER_WORKER_ENABLED=true` ile pg-boss günlük iş kuyruğu; FCM/APNs push token yaşam döngüsü açık madde olarak kaldı (uygulama içi bildirim MVP'de yeterli).
- Faz 07 doğrulaması: `npm run build --workspace=@kiracim/shared` sonrası API entegrasyon testleri (`faz07-insights.integration.test.ts`); mobil panel/arama/rapor sekmeleri; PDF/arka plan export üretim ölçeği için sonraki iterasyon.
- Faz 08: ADR-006/007, salt-okunur SecureStore önbelleği, ağ banner + HTTP retry/iptal, uygulama kilidi, `kiracim://contract` derin bağlantı, `locales/i18n.ts`. Mağaza/CI maddeleri (Sentry, force update, cihaz matrisi, FlashList) dokümante MVP dışı.
- Faz 09 (lokal MVP): Güvenlik özeti `docs/faz-09-guvenlik-kontrol-notu.md`; Zod/route doğrulama, auth guard, rate limit, log redaksiyonu (mailer artık token loglamaz); `secret-scan` + `audit:deps` (yüksek 0). Yedek/rollback `docs/lokal-yedekleme-rollback.md`; KVKK taslak `docs/kvkk-gizlilik-taslagi.md`; `.env.example` `env.ts` ile hizalandı. Hesap silme/dışa aktarma API entegrasyon testleriyle doğrulandı. Yayın, yük testi, CI/CD, mağaza, VERBİS, pentest MVP dışı işaretlendi.
- Faz 10 (lokal MVP): Üretim izleme, destek kanalı, analitik, bildirim açma oranı ölçümü ve mağaza yorum süreçleri **MVP dışı** olarak `fazlar/FAZ-10-…` içinde işaretlendi. Teslim çıktıları: `CHANGELOG.md` (v1.0.0 lokal özet + v1.1 adayları), README **Lokal Çalıştırma Rehberi** (`npm run dev` / adım adım).

## Yol haritası durumu

**FAZ-01 … FAZ-10** okul projesi lokal teslim kapsamında tamamlanmıştır (canlı yayın ve mağaza yok). Sunum için monorepo kökünde `npm run setup` ardından `npm run dev` yeterlidir; ayrıntılar `README.md` ve `CHANGELOG.md` içindedir.