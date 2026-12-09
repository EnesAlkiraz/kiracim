# Faz 09 — Güvenlik, Performans, Uyumluluk ve Yayın Hazırlığı

**Süre:** Hafta 5 / Gün 1–5 · **Bağımlılık:** Faz 01–08

**Hedef:** Bağımsız doğrulanmış, ölçülmüş, yasal metinleri hazır ve geri alınabilir bir yayın adayı.

## TODO

### Güvenlik

- [ ] OWASP ASVS/MASVS tabanlı kontrol; erişim kontrolü, dosya yükleme, oturum, mobil depolama öncelikli.
- [ ] SAST, bağımlılık zafiyet taraması, secret scan, konteyner/IaC taraması; bulgular önem derecesine göre kapatılır.
- [ ] Hesaplar arası sızıntı, IDOR/BOLA, brute force, rate limit, dosya erişimi, dışa aktarma testleri.
- [ ] Bağımsız sızma testi veya en az harici güvenlik incelemesi (yayın öncesi).
- [ ] Olay müdahale planı: ihlal tespiti, iletişim, ilgili mevzuat sürelerine uyum (KVKK ihlal bildirim süresi uzmanla doğrulanır).

### Performans ve ölçek

- [ ] Yük testi: eşzamanlı giriş, mülk listesi, arama, panel, PDF indirme, bildirim işi yoğunluğu.
- [ ] Hedefler (p95, hata oranı, kuyruk gecikmesi) onaylanır; darboğazlar ölçümle bulunur, indeks/cache/sorgu iyileştirilir.
- [ ] Stateless API yatay ölçekleme ve iş kuyruğu kapasite testi; veritabanı bağlantı havuzu sınırları.
- [ ] Maliyet izleme ve bütçe alarmı (depolama, push, hesaplama, varsa AI).

### Dayanıklılık ve operasyon

- [ ] Veritabanı ve nesne depolama yedekleme; geri yükleme tatbikatı; RPO/RTO tanımı.
- [ ] Merkezi log, hata izleme, metrik, alarm, uptime; loglarda hassas veri yok (örneklemeli denetim).
- [ ] Feature flag ve kademeli yayın; rollback ve veritabanı geri uyumluluk planı.

### Hukuk ve mağaza

- [ ] KVKK aydınlatma metni, gizlilik politikası, kullanım şartları, saklama-imha politikası, veri sahibi başvuru süreci; avukat incelemesi; VERBİS yükümlülüğü değerlendirmesi.
- [ ] Uygulama içi hesap silme ve veri dışa aktarma çalışıyor (mağaza şartı).
- [ ] Apple gizlilik etiketleri ve Google Play Data Safety formu veri envanteriyle birebir tutarlı.
- [ ] Mağaza görselleri/açıklamaları, destek kanalı, sürüm notları, inceleme için test hesabı.
- [ ] TestFlight / Play dahili ve kapalı test turu; geri bildirim kapanışı.
- [ ] Staging'de uçtan uca kabul testi; kritik hata kalmayınca kontrollü yayın.

## Kabul kriterleri

- [ ] Kritik/yüksek güvenlik bulgusu açık değil; kalanlar kabul edilmiş riskle belgelenmiş.
- [ ] Yük testi hedefleri karşılandı; geri yükleme tatbikatı başarılı.
- [ ] Hukuki metinler onaylı; mağaza formları veri envanteriyle tutarlı.

## Çıktılar

- [ ] Test edilmiş yayın adayı, güvenlik ve performans raporu, yedekleme/izleme/yayın/rollback planı

> Çalışma protokolü `AGENTS.md` içindedir. Bu fazın dışına çıkma; yalnızca doğrulanmış maddeleri işaretle.
