# Faz 09 — Güvenlik ve operasyon özeti (lokal MVP)

Yayın / mağaza / bulut izleme yok. Aşağıdaki maddeler kod veya test ile doğrulandı; üretim ölçekli maddeler **MVP dışı** olarak işaretlendi.

## Güvenlik kontrolleri

| Konu | MVP durumu |
| ---- | ---------- |
| Girdi doğrulama (Zod / route schema) | Paylaşılan şemalar + Fastify validator |
| Oturum / yetki | JWT + aktif oturum kontrolü (`auth-guard.ts`); kaynak başına `accountId` + RLS (`withAccountContext`) |
| Rate limit | Global 120/dk; auth 10/dk; export/silme düşük kot |
| CORS / başlıklar | `helmet`, beyaz liste CORS (`app.ts`) |
| Log redaksiyonu | Pino `redact` (parola, token, TOTP); `redactSensitive` hata loglarında; mailer token/e-posta loglamaz |
| Bağımlılık / secret | `npm run audit:deps` (yüksek: 0); `npm run secret-scan` temiz |
| IDOR / çapraz hesap | `auth.integration.test.ts`, `faz05`/`portfolio`/`faz07` entegrasyon testleri |
| Brute force / refresh reuse | Auth rate limit + `TOKEN_REUSE_DETECTED` testi |
| Mobil depolama | Faz 08: SecureStore, çıkışta temizlik |
| SAST / pentest / konteyner tarama | **MVP dışı** (lokal teslim) |
| Olay müdahale planı | **MVP dışı**; kritik ihlal süreçleri yayın öncesi |

## Performans ve dayanıklılık

| Konu | MVP durumu |
| ---- | ---------- |
| DB havuzu | `createDbPool` (`max: 20`, timeout ayarları) |
| Hata yakalama | Merkezi `error-handler`, `AppError`, correlation id |
| Yük testi / yatay ölçek / maliyet alarmı | **MVP dışı** |
| Yedek / rollback notu | `docs/lokal-yedekleme-rollback.md` |

## Hukuk ve hesap hakları

| Konu | MVP durumu |
| ---- | ---------- |
| Gizlilik / KVKK taslak | `docs/kvkk-gizlilik-taslagi.md` |
| Hesap silme / dışa aktarma API | `auth.integration.test.ts` + `account.routes.ts` (mobil ayarlar ekranı prototipte; API doğrulandı) |
| Mağaza formları, TestFlight, UAT staging | **MVP dışı** (yayınlanmayacak) |

## Doğrulama (2026-12-18)

- `npm run test` — API 23 geçti (1 atlandı: canlı PG RLS), mobil 5, shared 17.
- `npm run secret-scan` — temiz.
- `npm run audit:deps` — yüksek düzeyde zafiyet yok (Expo/minimatch orta, kabul edilmiş lokal risk).