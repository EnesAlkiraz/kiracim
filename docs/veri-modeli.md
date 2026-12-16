# Kiracım — Veri Modeli ve İlişkiler (Faz 04)

Bu belge, `001_initial_auth_and_rls.sql` ve `002_properties_tenants_tenancies.sql` migration dosyalarındaki çekirdek varlık modelini özetler.

## ER Diyagramı

```mermaid
erDiagram
  accounts ||--o{ users : "sahiptir"
  accounts ||--o{ audit_events : "kaydeder"
  accounts ||--o{ import_batches : "iceri_aktarir"
  accounts ||--o{ properties : "yonetir"
  accounts ||--o{ units : "barindirir"
  accounts ||--o{ tenants : "tutar"
  accounts ||--o{ tenancies : "izler"
  accounts ||--o{ property_documents : "saklar"

  properties ||--o{ units : "bolumleri"
  properties ||--o{ property_documents : "belgeleri"
  units ||--o{ property_documents : "ilgili_belge"
  units ||--o{ tenancies : "kiraciliklar"
  tenants ||--o{ tenancies : "ana_kiraci"
  tenancies ||--o{ tenancy_participants : "birlikte_oturan_ve_kefil"
  tenants ||--o{ tenancy_participants : "opsiyonel_bag"
  import_batches ||--o{ properties : "toplu_ekledi"
  import_batches ||--o{ units : "toplu_ekledi"
  import_batches ||--o{ tenants : "toplu_ekledi"
```

## Temel Tasarım Kuralları

1. **Çok Kiracılı İzolasyon (`ADR-002`):**
   - Tüm iş tablolarında `account_id UUID NOT NULL` sütunu ve `ENABLE / FORCE ROW LEVEL SECURITY` politikası vardır.
   - Alt tablolar bileşik yabancı anahtar (`(parent_id, account_id)`) ile aynı hesap sınırını DB katmanında da zorlar.
2. **İyimser Kilit (`version`) ve Yaşam Döngüsü (`archived_at`):**
   - `properties`, `units`, `tenants`, `tenancies` ve `property_documents` tablolarında `version INTEGER NOT NULL DEFAULT 1` bulunur. Güncelleme ve arşivleme işlemlerinde beklenen sürüm uyuşmazsa `409 Conflict` dönülür.
   - Silme yerine `archived_at TIMESTAMPTZ` kullanılır. Aktif kiracılığı bulunan bölüm, mülk veya kiracı arşivlenemez (`409 Conflict`); geçmiş kiracılık kayıtları (`ended` / `cancelled`) korunur.
3. **Çakışan Kiracılık Engeli (`ADR-003`):**
   - `tenancies` tablosunda `EXCLUDE USING gist (account_id WITH =, unit_id WITH =, daterange(start_date, COALESCE(end_date, 'infinity'::date), '[]') WITH &&) WHERE (status = 'active' AND archived_at IS NULL)` kısıtı açık uçlu kiracılık dahil çakışmayı engeller.
4. **Para ve Tarih (`ADR-003`):**
   - Parasal değerler (`monthly_rent_minor`, `deposit_minor`) tamsayı minor unit (`BIGINT >= 0`) ve zorunlu ISO 4217 para birimi (`TRY`, `USD`, `EUR`) ile saklanır.
   - Kiracılık başlangıç/bitiş tarihleri saat bilgisiz `DATE`, olay ve arşiv zamanları UTC `TIMESTAMPTZ` tipindedir.
5. **Türkçe Arama ve Performans:**
   - `properties`, `units` ve `tenants` tablolarında `tr-TR` yerel kurallarına göre normalize edilmiş `search_normalized` sütunu ve `gin_trgm_ops` indeksi yer alır; `İstanbul`, `ığdır`, `Şişli`, `Çankaya` gibi aramalar tutarlı çalışır.
   - Liste uç noktaları keyset cursor sayfalama (`limit` üst sınırı 100) ve kısmi B-tree indeksleri kullanır.
6. **Minimum Veri İlkesi (`docs/veri-envanteri.md`):**
   - `tenants` ve `tenancy_participants` yalnızca ad-soyad, telefon, e-posta ve kısa not içerir; TCKN, kimlik fotokopisi veya IBAN tutulmaz.
7. **Mülk Belgeleri ve Toplu İçe Aktarma:**
   - `property_documents` tapu/DASK/aidat meta verisini tutar; ikili dosya yükleme/indirme Faz 05 S3 imzalı URL altyapısı üzerinden tamamlanacaktır (`storage_status = 'pending_storage'`).
   - `import_batches` CSV toplu içe aktarma işlemlerini izler. Geri alma, partideki kayıtlar hâlâ sürüm 1 ise ve sonradan başka kiracılık bağlanmamışsa arşivler.
8. **Saklama:** Kullanıcı silme ucu yoktur. Arşivlenen satırlar hesap silinene kadar durur (`accounts` silinince `ON DELETE CASCADE`). Aktif kiracılık varken mülk, bölüm veya kiracı arşivlenemez.
