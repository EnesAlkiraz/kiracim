# Faz 07 — Ana Panel, Raporlar ve Arama

**Süre:** Hafta 3 / Gün 5 – Hafta 4 / Gün 2 · **Bağımlılık:** Faz 06

**Hedef:** Kullanıcı tek ekranda durumu görsün; "hangi mülk ne kadar getiriyor, kim kaç yıldır oturuyor" sorularına saniyeler içinde cevap alsın.

## TODO

### Panel

- [ ] Önceliklendirilmiş kartlar: geciken, bu hafta yaklaşan artış/bitiş/vade, eksik belge.
- [ ] Özet göstergeler: toplam mülk, aktif kiracı, boş bölüm/doluluk oranı, aylık beklenen ve kaydedilen kira (para birimi bazında).
- [ ] Panel özetleri önbellekli/önceden hesaplanmış; yazma işlemlerinde geçersiz kılınır.

### Raporlar ve geçmiş

- [ ] "Hangi mülk ne kadar kira getiriyor?" görünümü (mülk/bölüm bazında, güncel kira ve toplam).
- [ ] "Bu kiracı kaç yıldır oturuyor, kira ne zaman değişmiş?" zaman çizelgesi.
- [ ] Tarih aralığı, mülk türü, durum ve para birimine göre filtreli raporlar; yıllık kira geliri özeti (bilgi amaçlıdır, vergi/muhasebe tavsiyesi değildir).
- [ ] Grafikler: yüksek kontrast, renk dışında ayırt edici işaret, mobilde okunur.

### Arama

- [ ] Mülk, kiracı, sözleşme genel araması; yalnızca hesabın kendi verisi; sunucu taraflı.
- [ ] Türkçe uyumlu arama (İ/ı, diakritik, kısmi eşleşme); indeksli (ör. trigram/full-text).
- [ ] Son aramalar/öneriler yerelde saklanır; hassas veri içermez.

### Dışa aktarma

- [ ] CSV/PDF dışa aktarma: yetki kontrolü, veri minimizasyonu, formül enjeksiyonu önleme, denetim kaydı, rate limit.
- [ ] Ağır raporlar arka plan işi olarak üretilir; hazır olunca bildirim ve kısa ömürlü indirme.

### Test ve performans

- [ ] Büyük listelerde sayfalama/sanal kaydırma; 5.000 bölümlük sentetik veride panel < hedef süre.
- [ ] Arama ve rapor sorguları için EXPLAIN kayıtları; yetkisiz veri sızıntısı testleri.

## Kabul kriterleri

- [ ] Panel, rapor ve arama hedef süreleri içinde.
- [ ] Dışa aktarılan dosya yalnızca kullanıcının kendi verisini içeriyor (test).
- [ ] "İstanbul", "ığdır", "Şişli" aramaları doğru çalışıyor.

## Çıktılar

- [ ] İşlevsel ana panel, mülk/kiracı/kira geçmişi raporları, hızlı arama ve filtreler

> Çalışma protokolü `AGENTS.md` içindedir. Bu fazın dışına çıkma; yalnızca doğrulanmış maddeleri işaretle.
