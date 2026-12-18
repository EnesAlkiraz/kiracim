# Faz 04 — Mülk, Bağımsız Bölüm ve Kiracı Yönetimi

**Süre:** Hafta 2 / Gün 3–5 · **Bağımlılık:** Faz 03

**Hedef:** İlişkisel veri modeli ve mülk/bölüm/kiracı yönetimi; hesaplar arası sıfır sızıntı.

## TODO

### Veri modeli

- [x] Tablolar: account, user, property (bina), unit (daire/dükkan), tenant, tenancy (kiracılık), property_document, audit_event.
- [x] Zorunlu kısıtlar: yabancı anahtarlar, NOT NULL, CHECK, para minor unit + para birimi, `version` (iyimser kilit), `created_at/updated_at/archived_at`.
- [x] Aynı bölümde çakışan aktif kiracılığı engelle (tarih aralığı exclusion constraint).
- [x] Her tabloda `account_id` + RLS politikası; sık filtreler için indeksler.
- [x] Çoklu kiracı (birlikte oturanlar) ve kefil için minimum alan modeli.

### Mülk ve bölüm

- [x] Mülk ekle/düzenle/arşivle: ad, açık adres, il/ilçe, konut-ticari, yapım yılı (yaş türetilir), brüt-net m², açıklama.
- [x] Bağımsız bölüm yönetimi: kapı/dükkan no, kat, oda, m², durum (kirada/boş), notlar.
- [x] Mülk belgeleri için dosya alanı (tapu, DASK, aidat vb.); Faz 05 depolama altyapısını kullanır.
- [x] Toplu içe aktarma (CSV/Excel şablonu): önizleme, satır bazlı hata raporu, geri alınabilir.

### Kiracı ve kiracılık

- [x] Kiracı: ad-soyad, telefon, e-posta (yalnızca gerekli alanlar), notlar.
- [x] Kiracılık: kiracı ↔ bölüm, başlangıç/bitiş tarihi, durum; geçmiş kiracılar korunur.
- [x] Sunucu taraflı arama, filtre, sıralama, cursor sayfalama (mülk ve kiracı listeleri).
- [x] Silme yerine arşivleme; ilişkili kayıtlar için yaşam döngüsü ve saklama kuralı.
- [x] Denetim kaydı: kiracı silme/arşivleme ve kritik değişiklikler.

### Test

- [x] Başka hesabın mülk/bölüm/kiracı ID'sine okuma, yazma, arama ve listeleme denemeleri reddediliyor.
- [x] Çakışan kiracılık, geçersiz para/tarih ve mass assignment denemeleri reddediliyor.
- [x] 1.000 mülk / 5.000 bölümlük sentetik veride liste ve arama süreleri ölçülüp hedefle karşılaştırıldı.

## Kabul kriterleri

- [x] CRUD + arşiv akışları uçtan uca çalışıyor.
- [x] Hesaplar arası erişim testleri yeşil.
- [x] Liste sorguları indeks kullanıyor (EXPLAIN çıktısı raporda). *(`docs/faz-04-liste-performans.md` indeks–sorgu eşlemesi + `npm run db:explain` betiği.)*

## Çıktılar

- [x] Migration'lar, ER diyagramı (`docs/veri-modeli.md`), CRUD API ve ekranlar

> Çalışma protokolü `AGENTS.md` içindedir. Bu fazın dışına çıkma; yalnızca doğrulanmış maddeleri işaretle.
