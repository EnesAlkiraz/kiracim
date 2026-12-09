# Kiracım — Kişisel Veri Envanteri ve KVKK Kontrol Listesi

> [!IMPORTANT]
> Bu belge ürün ve mühendislik düzeyinde ilk veri envanteridir. Hukuki yeterlilik ve KVKK uyumu için canlı yayın öncesi hukuk/KVKK uzmanı incelemesi zorunludur.

## 1. Minimum Veri Toplama Kararı

Kiracım **veri minimizasyonu** ilkesiyle çalışır:

- **Toplananlar:** Hesap sahibinin kimlik/oturum bilgileri, mülk ve bölüm bilgileri, kiracı/kefil iletişim ve kira sözleşme koşulları, orijinal sözleşme PDF'i.
- **Kesinlikle toplanmayanlar (MVP):** **T.C. Kimlik Numarası (TCKN), kimlik/ehliyet/pasaport fotokopisi, IBAN, kredi kartı/banka hesap dökümü, adli sicil/kredi skoru.** Kullanıcı PDF yüklediğinde TCKN içerebilecek belgeler özel nesne depolamada şifreli olarak saklanır; uygulamada ayrı bir TCKN alanı açılmaz.

---

## 2. Kişisel Veri Envanteri

| Veri Kategorisi                    | Alanlar                                                                                          | İşleme Amacı                                                         | Saklama Süresi (Taslak)                                                                                    | İşleyici / Konum                        |
| ---------------------------------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| **Hesap Sahibi Kimlik & İletişim** | Ad-soyad, e-posta, isteğe bağlı telefon, parola özeti (Argon2id), TOTP sırrı                     | Hesap oluşturma, kimlik doğrulama, kritik güvenlik bildirimleri      | Hesap aktif olduğu sürece; hesap silme talebinde tanımlı geri dönüşüm penceresi sonrası kalıcı imha        | API + Yönetilen PostgreSQL (RLS)        |
| **Oturum ve Cihaz Güvenliği**      | Cihaz etiketi, refresh token hash, push token (FCM/APNs), IP/User-Agent özeti (loglarda maskeli) | Oturum yönetimi, yeniden kullanım tespiti, hatırlatma gönderimi      | Oturum kapatılana veya süre dolana dek; güvenlik denetim logları hukuki zamanaşımı / politika süresi kadar | PostgreSQL + FCM / APNs                 |
| **Mülk ve Bölüm**                  | Bina adı, adres (il/ilçe/açık adres), bağımsız bölüm adı, konut/ticari türü                      | Portföy yönetimi ve vade/artış takibi                                | Hesap veya mülk silinene dek                                                                               | PostgreSQL (RLS)                        |
| **Kiracı ve Kefil**                | Ad-soyad/ünvan, telefon, e-posta, kısa not                                                       | Kiracılık kaydı, iletişim kolaylığı, arama                           | Arşiv dahil kullanıcı silene veya hesap silinene dek                                                       | PostgreSQL (RLS)                        |
| **Sözleşme ve Kira Koşulları**     | Kira tutarı, para birimi, depozito, başlangıç/bitiş, ödeme günü, artış kuralı, ödeme durumu      | Kira takvimi, artış tahmini ve hatırlatmalar                         | Hesap/sözleşme silinene dek                                                                                | PostgreSQL (RLS)                        |
| **Sözleşme PDF Dosyaları**         | Orijinal PDF, zeyilname PDF'leri, SHA-256 özeti                                                  | Belge arşivleme ve görüntüleme                                       | Kullanıcı/hesap silinene dek (ardından depolama nesnesi imhası)                                            | Özel S3 uyumlu nesne depolama (şifreli) |
| **Denetim Kayıtları (Audit)**      | Olay türü (`contract_view`, `export`, `login`, `delete`), aktör, zaman damgası                   | Güvenlik izleme ve izinsiz erişim incelemesi (içerik/parola içermez) | Sabit eklemeli (append-only); politika süresi sonunda anonimleştirme/imha                                  | PostgreSQL                              |

---

## 3. Üçüncü Taraf / Alt İşleyiciler ve AI Sınırı

- **Veritabanı & Dosya Depolama Sağlayıcısı:** Veri yerleşimi için **TR veya AB** bölgesi hedeflenir (Faz 01 açık kararı).
- **Push Bildirim Sağlayıcıları (FCM / APNs):** Yalnızca cihaz push token'ı ve içeriksiz/genel bildirim başlığı gönderilir; kiracı adı, adres veya kira tutarı push yüküne konmaz.
- **Hata İzleme / Telemetri (Faz 03/10):** Yalnızca teknik hata izleri gönderilir; PII (ad, telefon, adres, sözleşme içeriği) gönderim öncesi filtrelenir/redakte edilir.
- **AI / OCR Sağlayıcıları (Etkinleştirilirse):** İncelenmemiş ve veri işleme sözleşmesi olmayan hiçbir üçüncü taraf sağlayıcıya sözleşme metni gönderilmez. Yalnızca kullanıcının açık onayı/tetiklemesiyle, yalnızca gerekli sayfalar işlenir ve sonuçlar kullanıcı doğrulayana kadar `extracted_unverified` kalır.

---

## 4. KVKK Uzman İncelemesi Gerektiren Konular (Zorunlu Kontrol Noktaları)

1. **Aydınlatma Metni:** Mülk sahibinin kendi verileri yanında **üçüncü kişi olarak kiracı ve kefil verilerini** sisteme girmesi sebebiyle hem sahip hem kiracı açısından KVKK m.10 aydınlatma yükümlülüğü ve veri sorumlusu / veri işleyen rollerinin hukukçu tarafından netleştirilmesi.
2. **Açık Rıza:** Sözleşme ve kiracı takibi dışındaki (varsa AI/OCR belge işleme, ticari ileti, isteğe bağlı analitik) işlemler için ayrı ve özgür iradeye dayalı açık rıza metinleri.
3. **VERBİS Değerlendirmesi:** Şirket/girişim ölçeği, çalışan sayısı, yıllık mali bilanço veya ana faaliyet konusuna göre VERBİS kayıt yükümlülüğünün avukat tarafından kontrol edilmesi.
4. **Yurt Dışı Veri Aktarımı (KVKK m.9):** Sunucu bölgesinin AB/yurt dışı seçilmesi, FCM/APNs veya bulut AI/e-posta servislerinin kullanımı durumunda standart sözleşme maddeleri / güncel KVKK m.9 mekanizmalarının değerlendirilmesi.
5. **Saklama ve İmha Politikası:** Uygulama içi hesap silme (mağaza zorunluluğu), veri dışa aktarma, yedeklerden düşme süresi ve pasif hesapların imha takviminin yazılı hale getirilmesi.
