# ADR-006: Çevrimdışı Önbellek Kapsamı (MVP)

- **Durum:** Kabul Edildi (Lokal okul projesi / mağaza dışı MVP)
- **Tarih:** 2026-12-18

## Bağlam

Kiracım mobil istemcisi zayıf bağlantıda kullanılabilir olmalıdır. Tam çevrimdışı yazma ve çakışma çözümü operasyon ve güvenlik maliyeti yüksektir; yıl sonu MVP’sinde mağaza yayını planlanmamaktadır.

## Karar

| Konu | MVP kararı |
| ---- | ---------- |
| **Kapsam** | **Salt okunur** yerel önbellek: ana panel özeti, son görüntülenen mülk listesi özeti, paneldeki yaklaşan hatırlatma kartları, son açılan sözleşme özetleri. |
| **Depolama** | `expo-secure-store` (Keychain / Keystore); JSON anlık görüntüsü, hassas oturum belirteçleriyle aynı güvenlik katmanı. |
| **Yazma / senkron** | Çevrimdışı yazma kuyruğu **MVP dışı**; oluşturma/güncelleme yalnızca ağ varken API üzerinden. |
| **Çakışma** | Sunucu `version` alanı korunur; istemci iyimser güncelleme yapmaz, 409 benzeri hatalarda listeyi yeniler. |
| **PDF** | İndirilen PDF’ler için yalnızca metadata + geçici dosya yolu kaydı; çıkışta metadata temizlenir, dosya silme politikası `docs/faz-08-pdf-onbellek.md` notunda. |
| **Temizlik** | Oturum kapatma ve hesap silme akışında önbellek, son aramalar ve PDF metadata silinir. |

## Sonuçlar

- Uçak modunda kullanıcı son başarılı oturumdaki özetleri görebilir; yeni veri çekemez.
- Yazma kuyruğu ve Realm/SQLite senkronu sonraki ürün fazına bırakılır.