# Faz 05 — Sözleşme PDF'i ve Kira Koşulları

**Süre:** Hafta 3 / Gün 1–2 · **Bağımlılık:** Faz 04

**Hedef:** Sözleşme PDF'i güvenle saklansın; sözleşmedeki şartlar yapılandırılmış alanlar olarak, kullanıcı onayıyla kaydedilsin.

## TODO

### Güvenli dosya altyapısı

- [ ] Özel (private) nesne depolama; rastgele opak anahtarlar; herkese açık URL yok.
- [ ] Yükleme: imzalı URL ile doğrudan depolamaya (API dosya akıtmaz), tamamlanınca sunucuda doğrulama.
- [ ] Doğrulama: boyut sınırı (karar: ör. 20 MB), gerçek dosya imzası/MIME, PDF içindeki aktif içerik (JS/gömülü dosya) etkisizleştirme, zararlı yazılım taraması; tarama bitene kadar dosya "beklemede".
- [ ] Orijinal PDF'in SHA-256 özeti; orijinal dosya asla değiştirilmez.
- [ ] İndirme: önce yetki kontrolü, sonra kısa ömürlü imzalı URL; mobilde indir/paylaş/önizle.
- [ ] Kamera ile belge tarama → PDF (isteğe bağlı, ADR ile).
- [ ] Revizyon/sürüm geçmişi (yükleme tarihi, yükleyen); zeyilname/ek protokol ayrı belge türü olarak.
- [ ] Denetim kaydı: görüntüleme, indirme, değiştirme, silme.
- [ ] Saklama ve imha politikası; hesap silinince dosyaların silinmesi (yedek döngüsü dahil) tanımlı.

### Sözleşme alanları

- [ ] Sözleşme kaydı: bağımsız bölüm + kiracılık ile ilişkili.
- [ ] Alanlar: başlangıç-bitiş, aylık kira, para birimi, ödeme günü, depozito (tutar, iade durumu), süre uzama/fesih bildirim süresi, artış maddesi özeti, özel şartlar notu.
- [ ] Teslim tutanağı/ek belgeler (foto, kontrol listesi) isteğe bağlı eklenebilir.
- [ ] Her alanın kaynağı kayıtlıdır: `user_entered` / `contract_clause` / `extracted_unverified`.
- [ ] Sözleşmeyi bitir, yenile (önceki şartları kopyala), erken fesih akışları.
- [ ] İsteğe bağlı metin çıkarımı/AI önerisi (ayrı ADR ve KVKK onayı olmadan yapılmaz): kullanıcı tetikler, dosya özetine göre önbelleklenir, kota uygulanır, yalnızca gerekli sayfalar gönderilir, her öneri "doğrulanmadı" olarak kullanıcı onayına sunulur.

### Test

- [ ] Geçersiz/sahte uzantılı, aşırı büyük, gömülü script'li PDF yüklemeleri reddediliyor veya etkisizleştiriliyor.
- [ ] Yetkisiz kullanıcı ve süresi dolmuş imzalı URL ile indirme reddediliyor.
- [ ] Başka hesabın sözleşme ID'siyle her işlem reddediliyor.

## Kabul kriterleri

- [ ] PDF yükle → önizle → indir akışı çalışıyor; hiçbir public URL yok.
- [ ] Doğrulanmamış alan onaysız kesinleşmiyor.
- [ ] Tüm dosya işlemleri denetim kaydında görünüyor.

## Çıktılar

- [ ] Güvenli sözleşme arşivi, onaylı alanlar, dosya erişim denetim kayıtları

> Çalışma protokolü `AGENTS.md` içindedir. Bu fazın dışına çıkma; yalnızca doğrulanmış maddeleri işaretle.
