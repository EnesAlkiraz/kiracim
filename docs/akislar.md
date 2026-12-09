# Kiracım — Gerçek Senaryolar ve Kullanıcı Akışları

Bu doküman MVP'de desteklenecek temel kullanım akışlarını ve uç durum senaryolarını tanımlar. Tüm iş kuralları ve durum geçişleri sunucu tarafında doğrulanır.

---

## 1. Ana Kullanıcı Akışları

### Akış 1: İlk Kurulum, Mülk ve Bağımsız Bölüm Ekleme (Hedef < 60 sn)

1. Kullanıcı kayıt/giriş yapar ve hesap oluşturulur (`account_id`).
2. "Mülk Ekle" ekranında bina/mülk adını ve il/ilçe/adres bilgisini girer.
3. Aynı akışta veya hemen ardından bağımsız bölümü ekler: bölüm adı/kapı no (ör. "Daire 4" veya "Zemin Dükkan") ve kullanım türü (`konut` / `ticari`).
4. Sistem bölümü `boş` (`vacant`) durumunda oluşturur ve bir sonraki adım olarak "Kiracı ve Sözleşme Ekle" aksiyonunu sunar.

### Akış 2: Sözleşme PDF Yükleme ve Kira Koşullarını Tanımlama

1. Kullanıcı boş bir bağımsız bölüm için yeni kiracılık başlatır.
2. Kiracı bilgilerini (ve varsa ek kiracı/kefil bilgilerini) girer.
3. Sözleşme başlangıç tarihi, varsa bitiş tarihi, ödeme günü (ör. ayın 5'i veya 31'i), başlangıç kira tutarı ve para birimini (`TRY`, `USD`, `EUR`) girer; isteğe bağlı depozito bilgisini kaydeder.
4. Sözleşme PDF'ini seçer veya belge tarama ile PDF üretir.
5. İstemci, sunucudan kısa ömürlü imzalı yükleme URL'si alır; PDF doğrudan özel nesne depolamaya yüklenir.
6. Sunucu dosya boyutunu, gerçek MIME/imzasını (`%PDF-`) kontrol eder, aktif PDF içeriğini (JS/ek eylem vb.) etkisizleştirir ve orijinal dosyanın `SHA-256` özetini kaydeder.

### Akış 3: Kira Artış Kuralı, Tahmin ve Dönem Onayı

1. Kullanıcı artış kuralını tanımlar: tür (`fixed_amount`, `percentage`, `user_index`, `tiered`), aralık (ör. 6 ay / 12 ay), ilk geçerlilik tarihi, kaynak (`contract_clause` / `user_entered`) ve varsa sözleşme madde notu.
2. Artış tarihinden önce kullanıcıya hatırlatma gönderilir.
3. Uygulama, tanımlı kurala göre yeni kira tutarını **`tahmin`** etiketiyle hesaplar ve yasal uygunluk uyarısıyla birlikte sunar.
4. Kullanıcı tutarı onaylar veya düzeltir; yalnızca kullanıcı onayından sonra yeni kira dönemi (`rent_period`) oluşturulur.

### Akış 4: Ödeme Durumu Takibi

1. Takvim motoru her kira dönemi için vade tarihini (`date`, `Europe/Istanbul`) üretir.
2. Kullanıcı ilgili dönem için tek dokunuşla "Ödendi", "Kısmi Ödeme" veya "Gecikti" durumunu işler; tutar ve not ekler.
3. Ödeme kaydı yalnızca takip amaçlıdır; para transferi veya banka doğrulaması yapmaz.

---

## 2. Desteklenen Gerçek Senaryo Kataloğu

| #   | Senaryo                                         | İş Kuralı ve Sistem Davranışı                                                                                                                                                                                                                                    |
| --- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1  | **Tek kiracı**                                  | Standart kiracılık: 1 birincil kiracı, 1 aktif kiracılık kaydı.                                                                                                                                                                                                  |
| S2  | **Birden fazla kiracı / kefil**                 | Bir kiracılığa birden fazla `tenant` (biri birincil) ve isteğe bağlı `guarantor` bağlanabilir; bildirim/arama tüm ilgili isimleri kapsar.                                                                                                                        |
| S3  | **Zeyilname (Ek Protokol)**                     | Orijinal sözleşme PDF'i asla değiştirilmez veya silinmez. Yeni PDF `addendum` (veya yeni sürüm) olarak eklenir ve tarihçe zincirinde saklanır.                                                                                                                   |
| S4  | **Sözleşme yenileme**                           | Mevcut kiracılık bitişinde yeni sözleşme dönemi/zeyilname açılır; eski kira dönemleri arşivde korunur.                                                                                                                                                           |
| S5  | **Erken fesih**                                 | Kullanıcı gerçekleşen tahliye/fesih tarihini girer; o tarihten sonraki planlanmış (ödenmemiş) gelecek kira dönemleri iptal edilir/kapatılır, bölüm `boş` durumuna döner.                                                                                         |
| S6  | **Boş dönem (Vacant)**                          | İki kiracılık arasındaki boşluk takip edilir; aynı bölümde tarih aralığı çakışan ikinci bir aktif kiracılık veritabanı düzeyinde engellenir (exclusion constraint).                                                                                              |
| S7  | **Döviz cinsi kira**                            | Sözleşme `TRY`, `USD` veya `EUR` cinsinden tanımlanabilir. Tutarlar `integer minor unit` olarak saklanır; farklı para birimleri raporlarda birbirine otomatik kur çevrimi yapılmadan ayrı toplamlar halinde gösterilir.                                          |
| S8  | **Ay sonu / 29 Şubat vadesi**                   | Ödeme günü 31 olan bir sözleşmede Şubat ayı vadesi 28 (artık yılda 29), 30 günlük aylarda 30 olarak açık ay sonu politikasıyla hesaplanır.                                                                                                                       |
| S9  | **Hatırlatma sessiz saatleri ve erteleme**      | Hatırlatmalar kullanıcının belirlediği yerel saatte (`Europe/Istanbul`) gönderilir; sessiz saatlere denk gelenler ertesi aktif pencereye kaydırılır. Kullanıcı hatırlatmayı erteleyebilir veya bildirim izni reddedildiyse uygulama içi uyarı merkezinden görür. |
| S10 | **AI/OCR ile alan önerisi (Etkinleştirilirse)** | Kullanıcı açıkça tetiklediğinde ve onaylı işlemci kullanıldığında çıkarılan alanlar `extracted_unverified` olarak işaretlenir; sahip onaylamadan resmi kira/artış kaydına dönüşmez.                                                                              |

---

## 3. Hata ve Uç Durum İlkeleri

- **Çakışan kiracılık:** Sunucu net Türkçe hata mesajı döner; mevcut aktif kiracılığın bitiş tarihini kapatmadan yenisi başlatılamaz.
- **İyimser kilitleme (Optimistic Locking):** Aynı sözleşme veya kira döneminin iki cihazdan eşzamanlı güncellenmesinde çakışma tespit edilirse veri sessizce ezilmez; kullanıcıya yenileme uyarısı gösterilir.
- **Çevrimdışı erişim sınırı:** Çevrimdışı davranış stratejisi Faz 08'de netleştirilir; MVP mimarisinde yetkili iş kuralları her zaman sunucuda çalışır.
