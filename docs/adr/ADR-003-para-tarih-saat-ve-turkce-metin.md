# ADR-003: Para, Tarih/Saat ve Türkçe Metin Standartları

- **Durum:** Kabul Edildi (Zorunlu Domain Standardı)
- **Tarih:** 2026-12-06

## Bağlam

Kira bedelleri, artış hesaplamaları, vade günleri, hatırlatma zamanları ve Türkçe karakter içeren adres/kiracı aramaları uygulamanın temel doğruluğunu belirler. Kayan nokta yuvarlama hataları, saat dilimi kaymaları ve `İ/ı` eşleşme sorunları üretim hatalarına yol açar.

## Kararlar

### 1. Para Birimi ve Hesaplama Standardı

- Tüm parasal tutarlar (kira, depozito, kısmi ödeme, sabit artış) **tamsayı en küçük birim (`integer` / `bigint` minor units — kuruş/cent)** olarak saklanır (ör. `15.000,00 ₺` → `1500000`).
- Yanında zorunlu **ISO 4217** para birimi kodu tutulur (`TRY`, `USD`, `EUR`). Veritabanında ve API'de asla `float`/`double` kullanılmaz.
- Yüzdeli artış hesaplarında tek bir merkezi yuvarlama politikası (`HALF_UP`, kuruş/tam birim kuralı açıkça test edilmiş) kullanılır.
- Ekranda gösterim `tr-TR` yerel ayarlarına göre merkezi biçimlendirici üzerinden yapılır (`1.234,56 ₺`).

### 2. Tarih, Saat Dilimi ve Ay Sonu Kuralı

- **Takvim tarihleri (`date`, saat bilgisiz):** Sözleşme başlangıç/bitiş, kira dönemi vadesi, artış geçerlilik tarihi, bildirim tarihi. Saat dilimi dönüşümü nedeniyle bir gün ileri/geri kaymaması için saatsiz `DATE` tipinde tutulur.
- **Olay anları (`timestamptz`, UTC):** Kayıt oluşturma, güncelleme, denetim olayları, ödeme kayıt anı, hatırlatma gönderim zamanı.
- **İş mantığı saat dilimi:** Tüm takvim ve hatırlatma tetikleme hesaplamaları `Europe/Istanbul` saat dilimi dikkate alınarak bakımlı bir tarih kütüphanesi (ör. `luxon` veya `date-fns-tz` / `Temporal` uyumlu çözüm) ile yapılır; `+03:00` farkı asla sabit kodlanmaz.
- **Ay sonu kuralı:** Ödeme günü hedef ayın gün sayısından büyükse (ör. ödeme günü `31` iken Şubat veya Nisan ayı; ya da `31 Ocak + 1 ay`, `29 Şubat` artık yıl geçişi) vade günü o ayın son takvim gününe çekilir (`clamp to month end`) ve birim testlerle doğrulanır.

### 3. Çakışan Kiracılık Kısıtı

- Aynı bağımsız bölümde tarih aralığı çakışan birden fazla aktif kiracılık olmaması için PostgreSQL'de `daterange` üzerinde `EXCLUDE USING gist` kısıtı tanımlanır.

### 4. Türkçe Arama ve Sıralama Standardı

- Kiracı adları, mülk başlıkları ve adres aramalarında Türkçe `İ/ı/I/i` ve aksanlı harfler (`ç, ğ, ö, ş, ü`) doğru eşleşmelidir.
- Arama için PostgreSQL'de locale duyarlı `tr` collation veya uygulama/DB düzeyinde deterministik Türkçe katlama (`toLocaleLowerCase('tr-TR')` + aksan normalizasyonu) ile üretilmiş indekslenmiş arama sütunu (`search_normalized`) kullanılır.
- Test paketinde `İstanbul`, `ığdır`, `Şişli`, `Çankaya` vakaları zorunlu olarak yer alır.
