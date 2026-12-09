# ADR-005: Kimlik Doğrulama, Oturum Rotasyonu ve Üçüncü Taraf Giriş Kararı

- **Durum:** Kabul Edildi (Faz 03)
- **Tarih:** 2026-12-06

## Bağlam

Kiracım'da mülk sahiplerinin hesap güvenliği, oturum çalınmasına karşı koruma ve mobil uygulama mağazası uyumluluğu için net bir kimlik doğrulama standardı gerekir.

## Kararlar

1. **Parola ve Birincil Kimlik Doğrulama:**
   - MVP aşamasında birincil giriş yöntemi **E-posta + Parola** (e-posta doğrulamalı) ve **isteğe bağlı TOTP MFA**'dır.
   - Parolalar `Argon2id` (`memoryCost: 19456`, `timeCost: 2`, `parallelism: 1`) ile özetlenir; uzunluk/karmaşıklık ve bilinen sızmış/yaygın Türkçe parolalar sunucuda reddedilir.
   - Hesap kurtarma için kayıt sırasında 6 adet tek kullanımlık kurtarma kodu üretilir ve SHA-256 özeti saklanır.

2. **Kısa Ömürlü Erişim ve Döngülü Yenileme Belirteçleri:**
   - Access token (JWT HS256) varsayılan 15 dakika (`900 sn`) ömürlüdür.
   - Refresh token opak 48 baytlık değer olarak üretilir, yalnızca SHA-256 özeti veritabanında saklanır.
   - Her `/auth/refresh` çağrısında eski belirteç `rotated_at` ile işaretlenir ve yeni oturum aynı `family_id` içinde üretilir.
   - Rotasyona uğramış veya iptal edilmiş bir refresh token tekrar sunulursa (`TOKEN_REUSE_DETECTED`), tüm `family_id` oturum ailesi derhal iptal edilir.
   - Mobilde belirteçler yalnızca `expo-secure-store` (Keychain/Keystore) içinde saklanır; çıkışta temizlenir.

3. **Apple / Google ile Giriş Kararı:**
   - MVP'de üçüncü taraf sosyal giriş (Google/Apple OAuth) **sunulmayacaktır**.
   - İleriki bir fazda Google ile giriş eklenirse, App Store Review Guidelines 4.8 gereği **Apple ile Giriş (Sign in with Apple)** zorunlu olarak aynı anda eklenecektir.

## Sonuçlar

- Üçüncü taraf OAuth sağlayıcılarına veri aktarımı olmadan KVKK veri minimizasyonu korunur.
- Oturum listeleme, cihaz bazlı iptal ve yeniden kullanım tespiti tam denetim iziyle (`audit_events`) çalışır.
