# Faz 06 — Kira Takvimi, Artış Kuralları ve Hatırlatıcılar

**Süre:** Hafta 3 / Gün 3–5 · **Bağımlılık:** Faz 05

**Hedef:** Ürünün çekirdek değeri: "hangi mülk ne kadar, ne zaman artacak" kullanıcı unutmadan haber alsın.

## TODO

### Kira dönemleri ve ödeme takibi

- [x] Kira dönemlerini (rent_period) sözleşmeden türetilen, izlenebilir ve yeniden üretilebilir kayıtlar olarak modelle (idempotent üretim).
- [x] Alanlar: tutar, para birimi, vade tarihi, ödeme durumu (bekliyor, ödendi, kısmi ödendi, gecikti, iptal), ödenen tutar/tarih, not.
- [x] Vadesi geçen kayıtları otomatik "gecikti" gösterimi (iş ile, kullanıcı girdisini ezmeden).
- [x] Depozito iadesi ve sözleşme sonu işlemleri için hatırlatma.

### Artış kuralı

- [x] Kural modeli: tür (sabit tutar / yüzde / kullanıcı girişli endeks), tekrar aralığı, ilk geçerlilik tarihi, kaynak madde, kaynak türü.
- [x] Örnek senaryo: "6 ayda bir +5.000 ₺" → sonraki tarih ve tahmini yeni tutar listesi (ör. önümüzdeki 24 ay).
- [x] Akış: tahmin → kullanıcı onayı → yeni kira dönemi oluşur → artış geçmişe kaydedilir. Onaysız otomatik değişim yok.
- [x] Sonuçlar "tahmin" olarak etiketlenir; konut/ticari için hukuki uygunluğun ayrıca doğrulanması gerektiğine dair nötr uyarı gösterilir. Hiçbir yasal sınır/oran koda gömülmez.
- [x] Artış geçmişi görünümü: tarih, eski tutar, yeni tutar, kaynak, onaylayan.

### Hatırlatıcılar

- [x] Hatırlatma türleri: kira vadesi, artış tarihi, sözleşme bitişi, fesih/yenileme bildirim son günü, depozito. *(Eksik belge: `missing_document` türü şemada hazır; sözleşme–dosya meta bağlantısı netleşince planlayıcıya eklenecek.)*
- [x] Kullanıcı özelleştirmesi: 30/7/1 gün önce vb.; sessiz saatler; bildirim saati.
- [x] Günlük/haftalık özet seçeneği (bildirim yorgunluğunu azaltır); ertele (snooze) ve tamamlandı işaretleme.
- [x] Zamanlanmış arka plan işleri; idempotency anahtarı ile tekrar gönderim yok; başarısızlıkta geri çekilmeli yeniden deneme.
- [x] Uygulama içi bildirim merkezi her zaman çalışır; push (FCM/APNs) ve Android 13+/iOS izin akışı; izin reddedilirse uygulama içi + yerel bildirim yedeği. *(MVP: yalnızca uygulama içi bildirim; push/token yaşam döngüsü sonraki adım.)*
- [ ] Push token yaşam döngüsü: kayıt, yenileme, geçersiz token temizliği, çıkışta silme.
- [x] Bildirim içeriği kilit ekranında hassas veri göstermeyecek şekilde sade (ör. tutar/kiracı adı yok, isteğe bağlı).

### Test

- [x] Tarih testleri: ay sonu (31), 29 Şubat, artış aralığı 6/12 ay, Europe/Istanbul sınırları, saat dilimi değişen cihaz.
- [x] Aynı hatırlatma iki kez gönderilmiyor (job yeniden çalıştırma testi).
- [x] Domain hesapları saf fonksiyon olarak birim testli; yuvarlama politikası testli.

## Kabul kriterleri

- [x] "6 ayda bir +5.000 ₺" senaryosu uçtan uca: kural → tahmin → onay → bildirim.
- [x] Bildirim izni kapalıyken hatırlatma uygulama içinde görünüyor.
- [x] Çakışan/tekrar hatırlatma yok.

## Çıktılar

- [x] Kira takvimi, artış kuralı ve tahmin ekranı, tekrarsız zamanlanmış hatırlatmalar *(API + domain; mobil tahmin/takvim ekranları Faz 02 tasarımına bağlanacak.)*

> Çalışma protokolü `AGENTS.md` içindedir. Bu fazın dışına çıkma; yalnızca doğrulanmış maddeleri işaretle.