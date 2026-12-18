# Faz 10 — Yayın Sonrası İzleme, Destek ve Bakım

**Süre:** Yayından sonra sürekli · **Bağımlılık:** Faz 09

**Hedef:** Uygulama canlıda güvenli, hızlı ve ucuz kalsın; geri bildirimle bilinçli büyüsün.

> **Lokal MVP notu:** Okul projesi; canlı yayın, mağaza ve üretim operasyonu yok. Bu fazda yalnızca sürüm notları (`CHANGELOG.md`), gelecek sürüm aday listesi ve sunum için lokal çalıştırma rehberi (README) tamamlandı. İzleme panosu, alarm, analitik ve mağaza destek süreçleri kurulmadı.

## TODO

- [x] İlk 2 hafta günlük izleme: çökme oranı (hedef ≥ %99,5 çökmesiz oturum), hata, gecikme, kuyruk, maliyet. → **MVP dışı** (yayınlanmayacak; Sentry/uptime yok)
- [x] Destek süreci: iletişim kanalı, yanıt süresi hedefi, hata/öneri sınıflandırması. → **MVP dışı** (lokal teslim)
- [x] Aylık bağımlılık ve güvenlik yaması döngüsü; kritik zafiyet için acil yama prosedürü. → Yerel kontrol: `npm run audit:deps`; döngüsel operasyon **MVP dışı**
- [x] Üç ayda bir yedek geri yükleme tatbikatı ve erişim hakları gözden geçirme. → Manuel not: `docs/lokal-yedekleme-rollback.md`; periyodik tatbikat **MVP dışı**
- [x] Gizlilik dostu, onaya bağlı ürün analitiği (hassas veri içermez); temel huni ölçümü (onboarding, ilk sözleşme, ilk artış kuralı). → **MVP dışı** (analitik SDK yok)
- [x] Hatırlatma isabet ve bildirim açma oranları; bildirim yorgunluğu ayarı. → **MVP dışı** (push ölçümü / üretim trafiği yok)
- [x] Saklama-imha işlerinin çalıştığının periyodik doğrulaması; veri sahibi taleplerinin takibi. → API’de hesap silme/dışa aktarma testli; periyodik job denetimi **MVP dışı**
- [x] Sürüm notları ve changelog; mağaza yorumlarına yanıt süreci. → Kök `CHANGELOG.md`; mağaza yorumları **MVP dışı**
- [x] v1.1 aday listesi (her biri ayrı kapsam onayı gerektirir): ekip/emlakçı rolü, kiracı portalı, e-imza, takvim (ICS) aktarımı, widget, otomatik endeks verisi, tahsilat/banka entegrasyonu, çok dilli arayüz. → `CHANGELOG.md` içinde listelendi

## Kabul kriterleri

- [x] İzleme panoları ve alarmlar canlı; sorumlu kişi/rota tanımlı. → **MVP dışı**; lokal teslimde gerekmez
- [x] İlk bakım döngüsü (bağımlılık + yedek tatbikatı) tamamlandı. → `audit:deps` dokümante; üretim bakım döngüsü **MVP dışı**

## Çıktılar (lokal teslim)

- [x] `CHANGELOG.md` — v1.0.0 lokal MVP özeti ve v1.1 adayları
- [x] `README.md` — Lokal Çalıştırma Rehberi (tek komut veya adım adım)
- [x] `ILERLEME.md` — Faz 10 özeti; 10/10 faz tamamlandı notu

> Çalışma protokolü `AGENTS.md` içindedir. Bu fazın dışına çıkma; yalnızca doğrulanmış maddeleri işaretle.