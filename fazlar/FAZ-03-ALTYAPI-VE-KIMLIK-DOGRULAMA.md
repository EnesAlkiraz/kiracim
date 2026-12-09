# Faz 03 — Altyapı, CI/CD ve Kimlik Doğrulama

**Süre:** Hafta 2 / Gün 1–2 · **Bağımlılık:** Faz 01 ADR'leri

**Hedef:** Çalışan iskelet, otomatik kalite kapıları ve güvenli hesap/oturum yönetimi.

## TODO

### İskelet ve CI/CD

- [ ] Mobil, API ve veritabanı proje iskeleti (strict TypeScript, ortak paketler, tek komutla kurulum).
- [ ] CI: lint, type-check, unit/integration test, build, dependency audit, secret scan; ana dalı koruma.
- [ ] Pre-commit: format, lint, secret scan.
- [ ] Bağımlılık güncelleme otomasyonu (Renovate/Dependabot) ve SBOM üretimi.
- [ ] Ortam ayrımı (local/staging/prod), gizli anahtar yönetimi, `.env.example` (yalnızca placeholder).
- [ ] Migration ve sentetik Türkçe seed altyapısı; gerçek veriyi test ortamına kopyalama yasağı.
- [ ] Sağlık uç noktaları (`/health`, `/ready`), istek kimliği (correlation id), merkezi hata formatı, OpenAPI üretimi.
- [ ] Temel log/hata izleme iskeleti (hassas veri redaksiyonu ile).

### Kimlik doğrulama

- [ ] Kayıt, giriş, e-posta doğrulama, parola sıfırlama, hesap kurtarma.
- [ ] Argon2id parola hash; zayıf/sızmış parola kontrolü; parola politikası.
- [ ] Kısa ömürlü access token + dönen refresh token (yeniden kullanım tespiti); cihaz bazlı oturum listesi ve iptal.
- [ ] Tokenları Keychain/Keystore'da sakla; oturum kapatmada yerel veriyi temizle.
- [ ] Apple/Google ile giriş kararı (üçüncü taraf giriş sunulursa mağaza kuralları gereği Apple ile giriş şartı değerlendirilir).
- [ ] İsteğe bağlı MFA (TOTP) tasarımı; uygulama kilidi Faz 08'de.
- [ ] Hesap silme (uygulama içinden) ve veri dışa aktarma uç noktalarının iskeleti.
- [ ] Sunucu tarafı rol ve kaynak sahipliği (account scope + RLS); rate limit, güvenli CORS, güvenlik başlıkları.
- [ ] Kimlik doğrulama, brute force ve yetki sınırı testleri.

## Kabul kriterleri

- [ ] Temiz makinede tek komutla API + DB + mobil ayağa kalkıyor.
- [ ] CI yeşil; bilerek eklenen sahte secret CI'da yakalanıyor.
- [ ] A hesabı B hesabının kaynağına erişemiyor (otomatik test).
- [ ] Refresh token tekrar kullanımı oturumu iptal ediyor (test).

## Çıktılar

- [ ] Çalışan iskelet, CI hattı, kimlik doğrulama modülü, ilk test seti

> Çalışma protokolü `AGENTS.md` içindedir. Bu fazın dışına çıkma; yalnızca doğrulanmış maddeleri işaretle.
