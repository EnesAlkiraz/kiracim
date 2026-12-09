# ADR-001: Teknoloji Yığını, Modüler Monolit ve Altyapı

- **Durum:** Önerildi (Varsayılan stack — Faz 03 öncesi kullanıcı tarafından değiştirilebilir)
- **Tarih:** 2026-12-06

## Bağlam

Kiracım; Türkçe öncelikli, mobil öncelikli, yüksek veri güvenliği ve öngörülebilir düşük operasyon maliyeti gerektiren bir mülk ve kira yönetimi uygulamasıdır. İlk sürümde küçük/orta ölçekli ekibin hızlı geliştirme yapabilmesi için gereksiz mikroservis karmaşıklığından kaçınılmalıdır.

## Kararlar

| Katman                  | Seçim                                                             | Gerekçe ve Sınırlar                                                                                                                                                                              |
| ----------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Mimari Stil**         | **Modüler Monolit**                                               | Mobil UI, API, domain kuralları, kalıcılık, dosya depolama ve bildirim modülleri net arayüzlerle ayrılır. Servis ayrıştırması yalnızca ölçüm gerektirdiğinde yapılır.                            |
| **Mobil Uygulama**      | **React Native + Expo + TypeScript**                              | Tek kod tabanıyla iOS ve Android, Expo SecureStore/Keychain desteği, OTA/EAS build akışı ve `FlashList` gibi performanslı liste araçları.                                                        |
| **API Çatısı**          | **Node.js (LTS) + TypeScript** _(Önerilen çatı: Fastify)_         | Tam yığın TypeScript paylaşımı (şemalar/tipler), düşük bellek ayak izi, şema tabanlı istek/yanıt doğrulama ve OpenAPI üretimi. _(NestJS veya Express alternatifi açık soru olarak korunur.)_     |
| **Birincil Veritabanı** | **PostgreSQL (16+)**                                              | İlişkisel bütünlük, tarih çakışması için `EXCLUDE USING gist`, Row Level Security (RLS), `tr` collation ve tam ACID garantisi.                                                                   |
| **Dosya Depolama**      | **S3 uyumlu özel nesne depolama**                                 | Sözleşme PDF'leri asla veritabanı blob'unda veya herkese açık yolda tutulmaz. İstemci kısa ömürlü imzalı URL (`presigned URL`) ile doğrudan yükler/indirir; API üzerinden büyük dosya akıtılmaz. |
| **İş Kuyruğu**          | **pg-boss** (PostgreSQL tabanlı)                                  | Hatırlatma planlama, PDF temizleme/tarama ve rapor işleri için ayrı Redis sunucusu olmadan idempotent, yeniden denenebilir kuyruk. Redis yalnızca ölçülen darboğaz olursa eklenir.               |
| **Push Sağlayıcı**      | **FCM (Android) ve APNs (iOS)** _(Expo Push / doğrudan FCM+APNs)_ | Bildirim içeriğinde kiracı/tutar gibi hassas veri gönderilmez (kilit ekranı gizliliği); bildirim izni yoksa uygulama içi uyarı merkezi yedek olarak çalışır.                                     |
| **Hosting ve Bölge**    | **Yönetilen PostgreSQL + Container API + S3**                     | KVKK yurt dışı aktarım riskini azaltmak için **Türkiye veya AB (ör. Frankfurt) bölgesi** önerilir. Kesin sağlayıcı ve bölge Faz 03 öncesi netleştirilecektir.                                    |

## Ertelenen / Açık Kararlar

1. **Çevrimdışı yazma desteği:** İlk fazda güvenli okuma önbelleği (şifreli yerel depo) önceliklidir; çevrimdışı yazma/çakışma çözümü Faz 08'de netleştirilecektir.
2. **PDF AI/OCR çıkarımı:** MVP'de zorunlu değildir; eklenirse kullanıcı tetiklemeli, dosya hash'ine göre önbellekli, sayfaları sınırlandırılmış ve KVKK onaylı sağlayıcıyla çalışacaktır.
3. **API çatısı & hosting sağlayıcısı:** Fastify + AB/TR bulut seçimi Faz 03 başlamadan kesinleştirilecektir.

## Sonuçlar

- İş kuralları (kira dönemi, artış tahmini, hatırlatma zamanı) yalnızca güvenilir sunucuda ve saf TypeScript domain fonksiyonlarında çalışır.
- Tek veritabanı (PostgreSQL + pg-boss) başlangıçta altyapı maliyetini ve operasyon yükünü düşük tutar.
