# ADR-002: Çok Kiracılı Veri İzolasyonu (`account_id` + PostgreSQL RLS)

- **Durum:** Kabul Edildi (Zorunlu Güvenlik Standardı)
- **Tarih:** 2026-12-06

## Bağlam

Kiracım'da mülk, bağımsız bölüm, kiracı, kira tutarı ve sözleşme PDF'leri yüksek mahremiyetli kişisel/ticari verilerdir. Bir mülk sahibinin başka bir hesabın verisini okuması, değiştirmesi veya indirmesi (IDOR / BOLA) kritik bir güvenlik ihlalidir.

## Karar

İki katmanlı derinlemesine savunma (**Defence in Depth**) uygulanacaktır:

1. **Zorunlu Hesap Kapsamı (`account_id`):**
   - Tüm kiracı/mülk/sözleşme/ödeme/hatırlatma/denetim tablolarında `account_id` sütunu bulunur (`NOT NULL`).
   - API, istemciden gelen `account_id` veya `owner_id` değerlerine **asla** güvenmez; aktif `account_id` yalnızca doğrulanmış erişim belirtecinden (JWT/session) türetilir.
   - Tüm okuma, yazma, arama, dışa aktarma ve imzalı URL üretme servisleri kaynak düzeyinde sahiplik doğrulaması yapar.

2. **PostgreSQL Row Level Security (RLS):**
   - Uygulama veritabanı rolü `BYPASSRLS` yetkisine sahip olmayacaktır.
   - İstek başlangıcında veritabanı oturumu/transaction'ı içinde `SET LOCAL app.current_account_id = '<uuid>'` atanır.
   - Tüm çok kiracılı tablolarda `ENABLE ROW LEVEL SECURITY` ve `FORCE ROW LEVEL SECURITY` etkinleştirilir; politikalar `account_id = current_setting('app.current_account_id', true)::uuid` koşulunu zorunlu kılar.
   - **Arka plan işleri (`pg-boss`):** Her iş yükünde `account_id` taşınır ve iş çalışırken kendi transaction'ı içinde `app.current_account_id` ayarlanarak RLS altında çalıştırılır.

3. **Nesne Depolama İzolasyonu:**
   - S3 anahtarları tahmin edilemez rastgele UUID içerir (`accounts/<account_id>/contracts/<random-uuid>.pdf` veya düz rastgele anahtar); istemciye hiçbir zaman ham bucket yolu dönülmez.
   - İndirme için kısa ömürlü imzalı URL yalnızca sunucuda sahiplik ve RLS kontrolü geçtikten sonra üretilir.

## Doğrulama Kuralı

- Her yeni API ucu ve arka plan işi için **otomatik çapraz hesap erişim reddi (cross-account denial) entegrasyon testi** yazılması zorunludur (Hesap A'nın token'ı ile Hesap B'nin kaynağına erişim 403/404 dönmelidir).

## Sonuçlar

- Uygulama kodunda `WHERE account_id = ...` filtresi unutulsa dahi PostgreSQL RLS yetkisiz satır erişimini engelleyerek ek koruma sağlar.
- Bağlantı havuzu (connection pooling) kullanırken `SET LOCAL` (transaction bazlı) kullanımı oturum sızıntısını önler.
