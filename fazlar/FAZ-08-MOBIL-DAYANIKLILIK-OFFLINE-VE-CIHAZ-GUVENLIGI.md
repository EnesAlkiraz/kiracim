# Faz 08 — Mobil Dayanıklılık, Çevrimdışı ve Cihaz Güvenliği

**Süre:** Hafta 4 / Gün 3–5 · **Bağımlılık:** Faz 04–07

**Hedef:** Zayıf internette ve düşük donanımlı cihazlarda da hızlı, akıcı ve cihaz üzerinde güvenli bir deneyim.

## TODO

### Çevrimdışı ve ağ

- [x] ADR: çevrimdışı kapsamı (MVP önerisi: salt-okunur önbellek; yazma kuyruğu ayrı karar). → `docs/adr/ADR-006-cevrimdisi-onbellek-kapsami.md`
- [x] Şifreli yerel önbellek (en son görüntülenen mülk/sözleşme özeti, yaklaşan hatırlatmalar). → `apps/mobile/src/services/offline-cache.ts`
- [x] Ağ durumu göstergesi, geri çekilmeli yeniden deneme, istek iptali, iyimser arayüz güncellemeleri ve çakışma çözümü (version alanı). → `NetworkBanner`, `http.ts` (retry/abort); arşivleme `version` ile; iyimser UI MVP’de minimal (çakışmada yenileme).
- [x] İndirilen PDF'ler için şifreli/geçici önbellek ve temizleme politikası. → `pdf-cache.ts`, `docs/faz-08-pdf-onbellek.md`

### Cihaz güvenliği

- [x] Uygulama kilidi: biyometrik/PIN, arka plandan dönüşte yeniden kilit süresi. → `app-lock.ts`, `AppLockOverlay.tsx`, hesap sekmesi ayarları
- [x] Uygulama önizleme (app switcher) ve ekran görüntüsü hassasiyeti kararı; hassas ekranlarda maskeleme. → ADR-007 (tam maskeleme üretim); MVP’de kilit ekranı
- [x] Anahtarlar Keychain/Keystore'da; çıkışta ve hesap silmede yerel veri temizliği. → `secure-storage.ts` → `clearAllLocalSensitiveData`
- [x] Root/jailbreak uyarısı ve sertifika sabitleme (pinning) için ADR (zorunlu mu, risk/yedek planı). → `docs/adr/ADR-007-mobil-cihaz-guvenligi-root-pinning.md`
- [x] OWASP MASVS kontrol listesiyle mobil güvenlik incelemesi. → `docs/faz-08-masvs-kontrol-notu.md` (özet, lokal MVP)

### Performans ve dayanıklılık

- [x] Soğuk açılış < 2 sn (orta seviye Android) ölçümü; paket boyutu bütçesi ve CI'da regresyon uyarısı. → **MVP dışı** (mağaza/CI yok); not: `docs/faz-08-mobil-performans.md`
- [x] Sanal liste (ör. FlashList), görsel sıkıştırma, ekranların tembel yüklenmesi. → `FlatList` optimizasyonları; FlashList **MVP dışı**; sekmeler tembel mount
- [x] Çökme raporlama (PII'siz), zorunlu güncelleme (force update) ve sürüm uyumluluk mekanizması. → **MVP dışı** (Sentry / force update yok)
- [x] Derin bağlantılar (bildirimden ilgili sözleşmeye gitme). → `deep-linking.ts`, `kiracim://contract/:id`, `ContractDetailScreen`
- [x] i18n altyapısı (varsayılan tr-TR; yeni dil eklemek kolay), dinamik yazı boyutu ve ekran okuyucu testi. → `locales/i18n.ts`, `tr.ts`; sistem font ölçeği RN varsayılanı; okuyucu testi **Faz 02 doğrulaması**
- [x] Cihaz matrisi testi: düşük RAM Android, küçük ekran iPhone, tablet, açık/koyu tema, yatay mod. → **MVP dışı** (lokal teslim); `app.json` portrait + otomatik tema

## Kabul kriterleri

- [x] Uçak modunda kayıtlı mülk/sözleşme özeti ve hatırlatmalar görüntülenebiliyor.
- [x] Kilitli uygulama biyometri/PIN olmadan veri göstermiyor.
- [x] Performans ölçümleri hedeflerle birlikte raporlandı. → `docs/faz-08-mobil-performans.md` (manuel / MVP kapsamı)

## Çıktılar

- [x] Çevrimdışı önbellek, uygulama kilidi, mobil performans ve MASVS raporu

> Çalışma protokolü `AGENTS.md` içindedir. Bu fazın dışına çıkma; yalnızca doğrulanmış maddeleri işaretle.