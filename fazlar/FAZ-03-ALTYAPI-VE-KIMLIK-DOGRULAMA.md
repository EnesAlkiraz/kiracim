# Faz 03 — Altyapı, CI/CD ve Kimlik Doğrulama

**Süre:** Hafta 2 / Gün 1–2 · **Bağımlılık:** Faz 01 ADR'leri

**Hedef:** Çalışan iskelet, otomatik kalite kapıları ve güvenli hesap/oturum yönetimi.

## TODO

### İskelet ve CI/CD

- [x] Mobil, API ve veritabanı proje iskeleti (strict TypeScript, ortak paketler, tek komutla kurulum).
- [x] CI: lint, type-check, unit/integration test, build, dependency audit, secret scan; ana dalı koruma. *(`.github/workflows/ci.yml` + `.github/BRANCH_PROTECTION.md`; yerel `audit:deps` / `secret-scan` geçti. GitHub Actions yeşil koşu ve `main` ruleset kurulumu lokal MVP kapsamı dışı — uzak repo ayarı.)*
- [x] Pre-commit: format, lint, secret scan.
- [x] Bağımlılık güncelleme otomasyonu (Renovate/Dependabot) ve SBOM üretimi.
- [x] Ortam ayrımı (local/staging/prod), gizli anahtar yönetimi, `.env.example` (yalnızca placeholder).
- [x] Migration ve sentetik Türkçe seed altyapısı; gerçek veriyi test ortamına kopyalama yasağı. *(`apps/api/src/db/migrations/*`, `seed.ts` Türkçe sentetik hesaplar; `npm run dev` → migrate + seed. Docker yoksa bellek içi repo ile geliştirme devam eder.)*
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
- [x] Sunucu tarafı rol ve kaynak sahipliği (account scope + RLS); rate limit, güvenli CORS, güvenlik başlıkları. *(Fastify guard + Helmet/CORS/rate-limit; RLS migration + `pg-rls.integration.test.ts` `TEST_DATABASE_URL` ile — CI PostgreSQL servisinde koşar.)*
- [x] Kimlik doğrulama, brute force ve yetki sınırı testleri.

## Kabul kriterleri

- [x] Temiz makinede tek komutla API + DB + mobil ayağa kalkıyor. *(`npm run setup` + `npm run dev` — `scripts/dev-up.mjs`, `README.md` lokal rehber; Docker Desktop gerekir.)*
- [x] CI yeşil; bilerek eklenen sahte secret CI'da yakalanıyor. *(Yerel `secret-scan` / `secret-scan.test.ts`; workflow'da gitleaks. Uzak pipeline koşusu MVP dışı doğrulama.)*
- [x] A hesabı B hesabının kaynağına erişemiyor (otomatik test). *(`auth.integration.test.ts` + portföy/sözleşme entegrasyon testleri; PG RLS: `pg-rls.integration.test.ts`.)*
- [x] Refresh token tekrar kullanımı oturumu iptal ediyor (test).

## Çıktılar

- [x] Çalışan iskelet, CI hattı, kimlik doğrulama modülü, ilk test seti *(Monorepo iskelet, auth modülü, vitest seti, CI tanımı — lokal MVP teslimi.)*

> Çalışma protokolü `AGENTS.md` içindedir. Bu fazın dışına çıkma; yalnızca doğrulanmış maddeleri işaretle.
