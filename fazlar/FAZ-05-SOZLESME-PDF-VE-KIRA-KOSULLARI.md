# Faz 05 — Sözleşme PDF'i ve Kira Koşulları

**Süre:** Hafta 3 / Gün 1–2 · **Bağımlılık:** Faz 04

**Hedef:** Sözleşme PDF'i güvenle saklansın; sözleşmedeki şartlar yapılandırılmış alanlar olarak, kullanıcı onayıyla kaydedilsin.

## TODO

### Güvenli dosya altyapısı

- [x] Özel (private) nesne depolama; rastgele opak anahtarlar; herkese açık URL yok.
- [x] Yükleme: imzalı URL ile doğrudan depolamaya (API dosya akıtmaz), tamamlanınca sunucuda doğrulama.
- [x] Doğrulama: boyut sınırı (karar: ör. 20 MB), gerçek dosya imzası/MIME, PDF içindeki aktif içerik (JS/gömülü dosya) etkisizleştirme, zararlı yazılım taraması; tarama bitene kadar dosya "beklemede".
- [x] Orijinal PDF'in SHA-256 özeti; orijinal dosya asla değiştirilmez.
- [x] İndirme: önce yetki kontrolü, sonra kısa ömürlü imzalı URL; mobilde indir/paylaş/önizle.
- [x] Kamera ile belge tarama → PDF (isteğe bağlı, ADR ile).
- [x] Revizyon/sürüm geçmişi (yükleme tarihi, yükleyen); zeyilname/ek protokol ayrı belge türü olarak.
- [x] Denetim kaydı: görüntüleme, indirme, değiştirme, silme.
- [x] Saklama ve imha politikası; hesap silinince dosyaların silinmesi (yedek döngüsü dahil) tanımlı.

### Sözleşme alanları

- [x] Sözleşme kaydı: bağımsız bölüm + kiracılık ile ilişkili.
- [x] Alanlar: başlangıç-bitiş, aylık kira, para birimi, ödeme günü, depozito (tutar, iade durumu), süre uzama/fesih bildirim süresi, artış maddesi özeti, özel şartlar notu.
- [x] Teslim tutanağı/ek belgeler (foto, kontrol listesi) isteğe bağlı eklenebilir.
- [x] Her alanın kaynağı kayıtlıdır: `user_entered` / `contract_clause` / `extracted_unverified`.
- [x] Sözleşmeyi bitir, yenile (önceki şartları kopyala), erken fesih akışları.
- [x] İsteğe bağlı metin çıkarımı/AI önerisi (ayrı ADR ve KVKK onayı olmadan yapılmaz): kullanıcı tetikler, dosya özetine göre önbelleklenir, kota uygulanır, yalnızca gerekli sayfalar gönderilir, her öneri "doğrulanmadı" olarak kullanıcı onayına sunulur.

### Test

- [x] Geçersiz/sahte uzantılı, aşırı büyük, gömülü script'li PDF yüklemeleri reddediliyor veya etkisizleştiriliyor.
- [x] Yetkisiz kullanıcı ve süresi dolmuş imzalı URL ile indirme reddediliyor.
- [x] Başka hesabın sözleşme ID'siyle her işlem reddediliyor.

## Kabul kriterleri

- [x] PDF yükle → önizle → indir akışı çalışıyor; hiçbir public URL yok.
- [x] Doğrulanmamış alan onaysız kesinleşmiyor.
- [x] Tüm dosya işlemleri denetim kaydında görünüyor.

## Çıktılar

- [x] Güvenli sözleşme arşivi, onaylı alanlar, dosya erişim denetim kayıtları

> Çalışma protokolü `AGENTS.md` içindedir. Bu fazın dışına çıkma; yalnızca doğrulanmış maddeleri işaretle.
