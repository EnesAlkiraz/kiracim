# Faz 03 — Altyapı, CI/CD ve Kimlik Doğrulama

**Süre:** Hafta 2 / Gün 1–2 · **Bağımlılık:** Faz 01 ADR'leri

**Hedef:** Çalışan iskelet, otomatik kalite kapıları ve güvenli hesap/oturum yönetimi.

## TODO

### İskelet ve CI/CD

- [x] Mobil, API ve veritabanı proje iskeleti (strict TypeScript, ortak paketler, tek komutla kurulum).
- [ ] CI: lint, type-check, unit/integration test, build, dependency audit, secret scan; ana dalı koruma. *(Yerel kontroller + `audit:deps` + `secret-scan` geçti; GitHub Actions çalıştırılması ve `main` dal koruma ayarının repo üzerinde etkinleştirilmesi bekliyor.)*
- [x] Pre-commit: format, lint, secret scan.
- [x] Bağımlılık güncelleme otomasyonu (Renovate/Dependabot) ve SBOM üretimi.
- [x] Ortam ayrımı (local/staging/prod), gizli anahtar yönetimi, `.env.example` (yalnızca placeholder).
- [ ] Migration ve sentetik Türkçe seed altyapısı; gerçek veriyi test ortamına kopyalama yasağı. *(Dosyalar hazır; canlı PostgreSQL bulunmadığı için `db:migrate` / `db:seed` çalıştırılması bekliyor.)*
- [x] Sağlık uç noktaları (`/health`, `/ready`), istek kimliği (correlation id), merkezi hata formatı, OpenAPI üretimi.
- [x] Temel log/hata izleme iskeleti (hassas veri redaksiyonu ile).

### Kimlik doğrulama

- [x] Kayıt, giriş, e-posta doğrulama, parola sıfırlama, hesap kurtarma.
- [x] Argon2id parola hash; zayıf/sızmış parola kontrolü; parola politikası.
- [x] Kısa ömürlü access token + dönen refresh token (yeniden kullanım tespiti); cihaz bazlı oturum listesi ve iptal.
- [x] Tokenları Keychain/Keystore'da sakla; oturum kapatmada yerel veriyi temizle.
- [x] Apple/Google ile giriş kararı (üçüncü taraf giriş sunulursa mağaza kuralları gereği Apple ile giriş şartı değerlendirilir).
- [x] İsteğe bağlı MFA (TOTP) tasarımı; uygulama kilidi Faz 08'de.
- [x] Hesap silme (uygulama içinden) ve veri dışa aktarma uç noktalarının iskeleti.
- [ ] Sunucu tarafı rol ve kaynak sahipliği (account scope + RLS); rate limit, güvenli CORS, güvenlik başlıkları. *(Uygulama katmanı + rate limit + CORS + Helmet doğrulandı; `pg-rls.integration.test.ts` canlı PostgreSQL gerektirdiği için atlandı.)*
- [x] Kimlik doğrulama, brute force ve yetki sınırı testleri.

## Kabul kriterleri

- [ ] Temiz makinede tek komutla API + DB + mobil ayağa kalkıyor. *(`npm run dev` betiği eklendi; makinede Docker/PostgreSQL bulunmadığı için canlı ayağa kaldırma doğrulanmadı.)*
- [ ] CI yeşil; bilerek eklenen sahte secret CI'da yakalanıyor. *(Yerel `secret-scan.test.ts` geçti; GitHub Actions üzerinde uzak CI çalıştırılması bekliyor.)*
- [ ] A hesabı B hesabının kaynağına erişemiyor (otomatik test). *(`auth.integration.test.ts` geçti; PostgreSQL `pg-rls.integration.test.ts` canlı DB olmadığı için atlandı.)*
- [x] Refresh token tekrar kullanımı oturumu iptal ediyor (test).

## Çıktılar

- [ ] Çalışan iskelet, CI hattı, kimlik doğrulama modülü, ilk test seti *(Canlı PostgreSQL RLS testi ve GitHub CI/dal koruma doğrulaması sonrası işaretlenecek.)*

> Çalışma protokolü `AGENTS.md` içindedir. Bu fazın dışına çıkma; yalnızca doğrulanmış maddeleri işaretle.
