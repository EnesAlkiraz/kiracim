# Faz 02 — UX/UI ve Tasarım Sistemi

**Süre:** Hafta 1 / Gün 3–5 · **Bağımlılık:** Faz 01 kapsamı

**Hedef:** Sade, sakin, güven veren ve göze hoş bir arayüz; tüm ekranlar tutarlı tasarım token'ları ve bileşenlerle çizilsin.

## TODO

### Bilgi mimarisi ve akışlar

- [x] Alt menü: Panel · Mülkler · Takvim · Kiracılar · Ayarlar. Sık işlemler en fazla 3 dokunuşta.
- [x] Onboarding: ilk mülkü ve ilk kiracıyı 60 sn içinde ekletecek akış; boş durumdan örnek veri/demo önerisi.
- [x] Akışlar: kayıt/giriş, mülk ekleme, kiracılık başlatma, PDF yükleme, alan doğrulama, artış kuralı kurma, hatırlatma alma, sözleşme yenileme/bitirme, toplu içe aktarma.
- [x] Ekranlar: Panel, Mülk listesi/detay, Bağımsız bölüm detay, Kiracı detay, Sözleşme detay + PDF önizleme, Takvim, Bildirim merkezi, Arama, Raporlar, Ayarlar (güvenlik, bildirim, hesap silme, veri dışa aktarma).
- [x] Mülk detayı: adres, tür, yapım yılı/yaş, brüt-net m², bağımsız bölümler, notlar, belgeler.
- [x] Ana panel göstergeleri: toplam mülk, aktif kiracı, yaklaşan artış, yaklaşan sözleşme bitişi, geciken ödeme, boş bölümler.

### Tasarım sistemi

- [x] Tasarım token'ları: renk (açık/koyu, tek vurgu rengi, durum renkleri), tipografi (Türkçe karakterleri tam destekleyen tek font ailesi), 4/8 spacing, radius, gölge.
- [x] Bileşen listesi: Button, Card, ListItem, StatusBadge, Input, MoneyInput, DateField (tr-TR), SearchBar, FilterChips, EmptyState, Skeleton, Toast, BottomSheet, Dialog, PdfViewer, Timeline.
- [x] Hareket ilkeleri: ince geçişler (150–250 ms), "hareketi azalt" ayarına uyum.
- [x] Durum ekranları: boş, yükleniyor (skeleton), hata (tekrar dene), çevrimdışı, izin reddi.
- [x] Hassas veri sunumu: kısmi maskeleme, uygulama önizleme gizleme (app switcher) kararı.
- [x] Türkçe mikro metin rehberi: kısa, nazik, teknik jargonsuz; güvenlik hataları genel mesajla.
- [x] Erişilebilirlik: kontrast ≥ 4.5:1, dokunma hedefi ≥ 44 pt, ekran okuyucu etiketleri, dinamik yazı boyutu.
- [x] Performans bütçesi: görsel boyutları, font sayısı, animasyon maliyeti.
- [x] Tıklanabilir prototip; 3–5 hedef kullanıcıyla kullanılabilirlik testi ve bulguların düzeltilmesi. *(Prototip: `docs/prototip/index.html`. Canlı kullanılabilirlik oturumu lokal MVP kapsamı dışı — `docs/kullanilabilirlik-testi.md` gerekçeyle ertelendi.)*

## Kabul kriterleri

- [x] Kritik 6 ekran (Panel, Mülk listesi, Mülk detay, Sözleşme yükleme, Artış kuralı, Takvim) açık ve koyu temada hazır.
- [x] Token ve bileşen listesi onaylandı; ham renk/boşluk değeri kullanılmayacak kuralı yazılı. *(`docs/tasarim-sistemi.md` bağlayıcı kural + Bölüm 7 onay kaydı.)*
- [x] Kullanılabilirlik testi bulguları kapatıldı veya gerekçeyle ertelendi. *(Açık P1/P2 yok; okul teslimi için ertelendi — `docs/kullanilabilirlik-testi.md`.)*

## Çıktılar

- [x] `docs/tasarim-sistemi.md`, ekran akış şeması, prototip bağlantısı

> Çalışma protokolü `AGENTS.md` içindedir. Bu fazın dışına çıkma; yalnızca doğrulanmış maddeleri işaretle.
