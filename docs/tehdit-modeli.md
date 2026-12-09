# Kiracım — İlk Tehdit Modeli (STRIDE · OWASP ASVS & MASVS)

Bu belge Faz 01 için başlangıç tehdit modelini ve Faz 03–09 boyunca uygulanacak zorunlu güvenlik kontrollerini tanımlar.

---

## 1. Korunan Varlıklar ve Güven Sınırları

- **Kritik Varlıklar:** Kullanıcı kimlik bilgileri, erişim/yenileme token'ları, sözleşme PDF'leri (kiracı/mülk sahibine ait hassas veriler içerebilir), kira/ödeme geçmişi ve denetim kayıtları.
- **Güven Sınırları:**
  1. Mobil Cihaz (güvenilmeyen istemci) ↔ API Gateway / Modüler Monolit (TLS)
  2. API ↔ PostgreSQL (RLS oturum sınırı) & `pg-boss`
  3. Mobil İstemci ↔ Özel S3 Nesne Depolama (kısa ömürlü imzalı URL)
  4. Sunucu ↔ Harici Sağlayıcılar (FCM/APNs, e-posta, onaylıysa AI/OCR)

---

## 2. STRIDE Tehdit Analizi

| Tehdit Kategorisi                                | Kiracım Senaryosu                                                                                                                      | Azaltım Önlemi (Zorunlu Kontrol)                                                                                                                                                                                                                            |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **S — Spoofing (Kimlik Taklidi)**                | Çalıntı parola veya sızmış şifre ile hesaba giriş; çalıntı refresh token kullanımı                                                     | **Argon2id** parola özeti, sızmış parola listesi kontrolü, isteğe bağlı **TOTP MFA**, brute-force hız sınırı/kilitleme, **refresh token rotasyonu + yeniden kullanım (reuse) tespiti**.                                                                     |
| **T — Tampering (Veri Kurcalama)**               | İstemciden gönderilen sahte `account_id`, fiyat/tutar manipülasyonu, zararlı PDF yükleme, CSV formül enjeksiyonu                       | `account_id` yalnızca sunucu token'ından alınır; sunucu tarafı şema doğrulaması (kütle atama koruması); PDF sihirli bayt (`%PDF-`), boyut limiti, aktif içerik etkisizleştirme ve `SHA-256`; CSV çıktılarında `=`, `+`, `-`, `@` önek kaçışı.               |
| **R — Repudiation (İnkâr Etme)**                 | "Sözleşmeyi kim sildi?", "Kira tutarını kim değiştirdi?" uyuşmazlıkları                                                                | Kritik işlemlerde (`contract_view/download/replace/delete`, `rent_term_change`, `tenant_delete/archive`, `export`, `login/revoke`, `account_delete`) **eklemeli (append-only) denetim kaydı**.                                                              |
| **I — Information Disclosure (Bilgi Sızdırma)**  | IDOR/BOLA ile başka hesabın mülk/sözleşmesini görme; herkese açık S3 bucket; kilit ekranında kira tutarı görünmesi; loglarda token/PII | Her sorguda sahiplik kontrolü + **PostgreSQL RLS** (`ADR-002`) + zorunlu çapraz hesap reddi testleri; S3 özel bucket + kısa ömürlü imzalı URL; push bildirimlerinde tutar/isim gizleme; telefon maskeleme ve app switcher bulanıklaştırma; log redaksiyonu. |
| **D — Denial of Service (Hizmet Engelleme)**     | Büyük PDF yüklemeleri, sınırsız liste sorguları, arama veya dışa aktarma uçlarına yük bindirme                                         | İmzalı URL ile API üzerinden dosya akıtmama; imleçli sayfalama (cursor pagination) ve üst limit; istek zaman aşımları; auth/upload/search/export uçlarında hız sınırı (rate limit); ağır işleri `pg-boss`'a aktarma.                                        |
| **E — Elevation of Privilege (Yetki Yükseltme)** | Standart kullanıcının başka hesaba veya yönetim uçlarına erişmesi; DB rolünün RLS'i atlaması                                           | Varsayılan reddetme (deny by default); DB uygulama rolünde `BYPASSRLS` olmaması; Faz 01'de tek rol (`owner`), ileride eklenecek roller için merkezi RBAC katmanı.                                                                                           |

---

## 3. OWASP ASVS (Sunucu & API) Çekirdek Kontrolleri

- **V2 Kimlik Doğrulama:** Argon2id, zayıf/sızmış parola reddi, TOTP MFA desteği, parola sıfırlama oran sınırı.
- **V3 Oturum Yönetimi:** Kısa ömürlü access token, döngülü refresh token, cihaz bazlı oturum listeleme ve tekil/toplu iptal.
- **V4 Erişim Kontrolü:** Kaynak bazlı yetkilendirme, PostgreSQL RLS, her endpoint için otomatik çapraz hesap reddi testi.
- **V5 Doğrulama & Enjeksiyon:** Parametreli SQL sorguları, sıkı tip/şema doğrulama, çıkış kodlama, XSS/SSRF/açık yönlendirme koruması.
- **V12 Dosya Yükleme/İndirme:** Uzantı + MIME/magic-byte doğrulama, rastgele S3 anahtarı, path traversal önleme, aktif PDF içerik temizliği, zararlı yazılım taraması (Faz 05/09).

---

## 4. OWASP MASVS (Mobil Uygulama) Çekirdek Kontrolleri

- **MASVS-STORAGE:** Access/refresh token'lar yalnızca **iOS Keychain / Android Keystore** (`SecureStore`) içinde tutulur; `AsyncStorage` veya loglara yazılmaz. Çevrimdışı önbellek şifrelenir; hassas ekranlar OS yedeklemelerinden hariç tutulur.
- **MASVS-AUTH / PRIVACY:** İsteğe bağlı biyometrik/PIN uygulama kilidi; arka plana geçerken (app switcher) ekran içeriğini gizleme.
- **MASVS-NETWORK:** Zorunlu HTTPS/TLS; sertifika sabitleme (certificate pinning) kararı ve rotasyon planı Faz 08/09'da ele alınır.
- **MASVS-CODE / RESILIENCE:** Uygulama paketinde (bundle) gömülü gizli anahtar bulundurmama; zorunlu güncelleme (force update) mekanizması (Faz 08).

---

## 5. Doğrulama ve Sürekli Kontrol Kapıları

- CI hattında: SAST, bağımlılık güvenlik açığı taraması, secret scanning (`pre-commit` + CI), SBOM üretimi.
- Yayın öncesi (Faz 09): Bağımsız güvenlik gözden geçirmesi, yedekleme/geri yükleme tatbikatı, olay müdahale planı. Uygulama hiçbir aşamada "tamamen güvenli" kabul edilmez.
