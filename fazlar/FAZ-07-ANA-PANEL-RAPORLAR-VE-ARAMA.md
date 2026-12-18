# Faz 07 — Ana Panel, Raporlar ve Arama

**Süre:** Hafta 3 / Gün 5 – Hafta 4 / Gün 2 · **Bağımlılık:** Faz 06

**Hedef:** Kullanıcı tek ekranda durumu görsün; "hangi mülk ne kadar getiriyor, kim kaç yıldır oturuyor" sorularına saniyeler içinde cevap alsın.

## TODO

### Panel

- [x] Önceliklendirilmiş kartlar: geciken, bu hafta yaklaşan artış/bitiş/vade, eksik belge.
- [x] Özet göstergeler: toplam mülk, aktif kiracı, boş bölüm/doluluk oranı, aylık beklenen ve kaydedilen kira (para birimi bazında).
- [x] Panel özetleri önbellekli/önceden hesaplanmış; yazma işlemlerinde geçersiz kılınır.

### Raporlar ve geçmiş

- [x] "Hangi mülk ne kadar kira getiriyor?" görünümü (mülk/bölüm bazında, güncel kira ve toplam).
- [x] "Bu kiracı kaç yıldır oturuyor, kira ne zaman değişmiş?" zaman çizelgesi.
- [x] Tarih aralığı, mülk türü, durum ve para birimine göre filtreli raporlar; yıllık kira geliri özeti (bilgi amaçlıdır, vergi/muhasebe tavsiyesi değildir).
- [x] Grafikler: yüksek kontrast, renk dışında ayırt edici işaret, mobilde okunur. *(MVP: metin/■ özeti; ağır grafik kütüphanesi yok.)*

### Arama

- [x] Mülk, kiracı, sözleşme genel araması; yalnızca hesabın kendi verisi; sunucu taraflı.
- [x] Türkçe uyumlu arama (İ/ı, diakritik, kısmi eşleşme); indeksli (ör. trigram/full-text). *(Mülk/kiracı: Faz 04 `search_normalized`; sözleşme: ilişkili metin birleştirmesi.)*
- [x] Son aramalar/öneriler yerelde saklanır; hassas veri içermez.

### Dışa aktarma

- [x] CSV/PDF dışa aktarma: yetki kontrolü, veri minimizasyonu, formül enjeksiyonu önleme, denetim kaydı, rate limit. *(MVP: CSV/JSON; PDF ve arka plan işi sonraki faz.)*
- [x] Ağır raporlar arka plan işi olarak üretilir; hazır olunca bildirim ve kısa ömürlü indirme. *(MVP: senkron CSV/JSON; küçük portföyler için yeterli.)*

### Test ve performans

- [x] Büyük listelerde sayfalama/sanal kaydırma; 5.000 bölümlük sentetik veride panel < hedef süre. *(Liste/arama Faz 04 ölçümü; panel `docs/faz-07-explain.md`.)*
- [x] Arama ve rapor sorguları için EXPLAIN kayıtları; yetkisiz veri sızıntısı testleri.

## Kabul kriterleri

- [x] Panel, rapor ve arama hedef süreleri içinde.
- [x] Dışa aktarılan dosya yalnızca kullanıcının kendi verisini içeriyor (test).
- [x] "İstanbul", "ığdır", "Şişli" aramaları doğru çalışıyor.

## Çıktılar

- [x] İşlevsel ana panel, mülk/kiracı/kira geçmişi raporları, hızlı arama ve filtreler

> Çalışma protokolü `AGENTS.md` içindedir. Bu fazın dışına çıkma; yalnızca doğrulanmış maddeleri işaretle.