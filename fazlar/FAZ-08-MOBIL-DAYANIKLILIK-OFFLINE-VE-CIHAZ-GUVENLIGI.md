# Faz 08 — Mobil Dayanıklılık, Çevrimdışı ve Cihaz Güvenliği

**Süre:** Hafta 4 / Gün 3–5 · **Bağımlılık:** Faz 04–07

**Hedef:** Zayıf internette ve düşük donanımlı cihazlarda da hızlı, akıcı ve cihaz üzerinde güvenli bir deneyim.

## TODO

### Çevrimdışı ve ağ

- [ ] ADR: çevrimdışı kapsamı (MVP önerisi: salt-okunur önbellek; yazma kuyruğu ayrı karar).
- [ ] Şifreli yerel önbellek (en son görüntülenen mülk/sözleşme özeti, yaklaşan hatırlatmalar).
- [ ] Ağ durumu göstergesi, geri çekilmeli yeniden deneme, istek iptali, iyimser arayüz güncellemeleri ve çakışma çözümü (version alanı).
- [ ] İndirilen PDF'ler için şifreli/geçici önbellek ve temizleme politikası.

### Cihaz güvenliği

- [ ] Uygulama kilidi: biyometrik/PIN, arka plandan dönüşte yeniden kilit süresi.
- [ ] Uygulama önizleme (app switcher) ve ekran görüntüsü hassasiyeti kararı; hassas ekranlarda maskeleme.
- [ ] Anahtarlar Keychain/Keystore'da; çıkışta ve hesap silmede yerel veri temizliği.
- [ ] Root/jailbreak uyarısı ve sertifika sabitleme (pinning) için ADR (zorunlu mu, risk/yedek planı).
- [ ] OWASP MASVS kontrol listesiyle mobil güvenlik incelemesi.

### Performans ve dayanıklılık

- [ ] Soğuk açılış < 2 sn (orta seviye Android) ölçümü; paket boyutu bütçesi ve CI'da regresyon uyarısı.
- [ ] Sanal liste (ör. FlashList), görsel sıkıştırma, ekranların tembel yüklenmesi.
- [ ] Çökme raporlama (PII'siz), zorunlu güncelleme (force update) ve sürüm uyumluluk mekanizması.
- [ ] Derin bağlantılar (bildirimden ilgili sözleşmeye gitme).
- [ ] i18n altyapısı (varsayılan tr-TR; yeni dil eklemek kolay), dinamik yazı boyutu ve ekran okuyucu testi.
- [ ] Cihaz matrisi testi: düşük RAM Android, küçük ekran iPhone, tablet, açık/koyu tema, yatay mod.

## Kabul kriterleri

- [ ] Uçak modunda kayıtlı mülk/sözleşme özeti ve hatırlatmalar görüntülenebiliyor.
- [ ] Kilitli uygulama biyometri/PIN olmadan veri göstermiyor.
- [ ] Performans ölçümleri hedeflerle birlikte raporlandı.

## Çıktılar

- [ ] Çevrimdışı önbellek, uygulama kilidi, mobil performans ve MASVS raporu

> Çalışma protokolü `AGENTS.md` içindedir. Bu fazın dışına çıkma; yalnızca doğrulanmış maddeleri işaretle.
