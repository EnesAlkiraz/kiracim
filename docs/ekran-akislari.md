# Kiracım — Bilgi Mimarisi ve Ekran Akışları

Bu doküman Faz 01'de onaylanan [kapsam.md](kapsam.md) ve [akislar.md](akislar.md) esas alınarak Kiracım mobil uygulamasının bilgi mimarisini, navigasyon yapısını, tüm ekranların kapsamını ve durum matrisini tanımlar.

---

## 1. Ana Navigasyon (Alt Menü) ve 3 Dokunuş Kuralı

Alt menü (**5 ana sekme**, tek simge seti, her öğede ikon + kısa etiket, dokunma alanı `>= 44 pt`):

| Sekme            | Amaç                                                                                  | Birincil Aksiyon (<= 3 Dokunuş)                                 |
| ---------------- | ------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| **1. Panel**     | Portföy özeti, kritik göstergeler, hızlı aksiyonlar                                   | Geciken/yaklaşan kayda dokun -> dönem/artış onayla (2 dokunuş)  |
| **2. Mülkler**   | Bina/mülk listesi, arama, filtre, boş/dolu durumu                                     | `+ Mülk Ekle` (1 dokunuş) · Bölüm -> Sözleşme yükle (3 dokunuş) |
| **3. Takvim**    | Yaklaşan kira vadeleri, artış tahminleri, sözleşme bitişleri                          | Ödeme durumu işaretle (2 dokunuş) · Artış onayı aç (2 dokunuş)  |
| **4. Kiracılar** | Kiracı ve kefil rehberi, aktif/geçmiş kiracılıklar                                    | Kiracı ara & detay aç (2 dokunuş) · Arama/mesaj kısayolu        |
| **5. Ayarlar**   | Hesap, bildirim & sessiz saatler, güvenlik (PIN/biyometri), dışa aktarım, hesap silme | Bildirim saati / uygulama kilidi değiştir (2 dokunuş)           |

### Sık İşlemler Dokunuş Bütçesi (<= 3 Dokunuş)

1. **Ödeme "Ödendi" işaretleme:** `Panel` veya `Takvim` -> Dönem satırında `Ödendi` / durum seçimi (1–2 dokunuş).
2. **Yeni mülk + ilk bölüm ekleme:** `Panel` hızlı aksiyon veya `Mülkler -> +` -> Form -> Kaydet (2–3 dokunuş).
3. **Artış tahmini onaylama:** `Panel` / `Takvim` "Yaklaşan Artış" kartı -> Artış önizleme & yasal uyarı -> Onayla (2–3 dokunuş).
4. **Sözleşme PDF görüntüleme:** `Mülkler -> Mülk -> Sözleşme/PDF` veya `Panel -> Hızlı Arama -> Sözleşme` (2–3 dokunuş).

---

## 2. 60 Saniyelik Onboarding ve Boş Durum Stratejisi

İlk kez giriş yapan ve henüz mülkü olmayan kullanıcı **çıkmaz sokak** (boş beyaz ekran) görmez:

1. **Adım 1 — Hoş Geldin (0–10 sn):** "İlk mülkünüzü 60 saniyede ekleyin" kartı + iki net seçenek:
   - **Birincil buton:** `İlk Mülkümü Ekle`
   - **İkincil seçenek:** `Örnek Portföy ile İncele` (sentetik demo verisiyle salt-okunur/sıfırlanabilir önizleme; gerçek veriye karışmaz).
2. **Adım 2 — Mülk ve İlk Bölüm (10–35 sn):** Tek kompakt formda Mülk adı, Adres (il/ilçe), İlk bağımsız bölüm adı ("Daire 1" / "Zemin Dükkan") ve kullanım türü (`Konut` / `Ticari`).
3. **Adım 3 — Sonraki Adım Önerisi (35–60 sn):** Kayıt tamamlanınca Toast + iki seçenek: `Kiracı ve Sözleşme Ekle` veya `Panele Geç`.

---

## 3. Ekran Kataloğu ve Zorunlu Alanlar

| Ekran                                            | İçerik ve Kurallar                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Panel** _(Kritik)_                             | 6 özet gösterge: `Toplam Mülk`, `Aktif Kiracı`, `Yaklaşan Artış`, `Yaklaşan Sözleşme Bitişi`, `Geciken Ödeme`, `Boş Bölümler`. Hemen altında "Dikkat Gerektirenler" zaman akışı ve hızlı ekleme aksiyonları.                                                                                                                                                   |
| **Mülk Listesi** _(Kritik)_                      | Arama (`İ/ı` duyarlı), `FilterChips` (`Tümü`, `Konut`, `Ticari`, `Boş Bölümlü`, `Geciken`), mülk kartları (ad, ilçe, dolu/boş bölüm oranı, para birimi bazlı özet).                                                                                                                                                                                            |
| **Mülk Detay** _(Kritik)_                        | Adres, tür (bina/müstakil/ticari), yapım yılı / bina yaşı, brüt–net m², bağımsız bölümler listesi (`Boş` / `Dolu` rozetli), notlar, belgeler sekmesi.                                                                                                                                                                                                          |
| **Bağımsız Bölüm Detay**                         | Kullanım türü (`Konut` / `Ticari`), kat/kapı no, brüt–net m², aktif kiracılık özeti, kira dönemleri, geçmiş kiracılık zaman çizelgesi (`Timeline`).                                                                                                                                                                                                            |
| **Kiracı Detay**                                 | Ad-soyad / ünvan, varsayılan **kısmi maskeli** telefon (`+90 532 *** ** 42` + göster/gizle), e-posta, kefil bilgisi, bağlı kiracılıklar, iletişim notu. _(TCKN/IBAN alanı yoktur.)_                                                                                                                                                                            |
| **Sözleşme Yükleme & Alan Doğrulama** _(Kritik)_ | PDF seç / kamera ile tara -> Doğrudan nesne depolamaya yükleme ilerleme çubuğu -> Kiracılık tarihleri, başlangıç kirası (`MoneyInput`), para birimi (`TRY/USD/EUR`), ödeme günü (`1–31`, ay sonu notu), artış kuralı bağlama. AI/OCR kullanıldıysa alanlar **`Doğrulanmadı` (`extracted_unverified`)** rozetiyle açılır; sahip onaylamadan kaydedilmez.        |
| **Sözleşme Detay + PDF Önizleme**                | Orijinal PDF (salt-okunur `PdfViewer`), SHA-256 doğrulama özeti (kısaltılmış teknik bilgi yalnızca belge detay çekmecesinde), zeyilname (`addendum`) sürüm geçmişi, yenileme ve erken fesih aksiyonları.                                                                                                                                                       |
| **Artış Kuralı Kurma ve Onay** _(Kritik)_        | Tür (`Sabit Tutar`, `Yüzde`, `Kullanıcı Endeksi`, `Kademeli`), periyot (ay), ilk geçerlilik tarihi (`DateField`), kaynak (`Sözleşme Maddesi` / `Kullanıcı Girişi`), madde referansı. Çıktı **`Tahmin`** rozetiyle gösterilir; altında konut/ticari mevzuat farklılığına dair nötr hukuki doğrulama uyarısı ve açık **"Yeni Dönemi Onayla"** aksiyonu yer alır. |
| **Takvim** _(Kritik)_                            | Aylık/liste görünümü, `FilterChips` (`Tümü`, `Vade`, `Artış`, `Bitiş`, `Geciken`), vade satırlarında tek dokunuş ödeme durumu (`Bekleniyor`, `Ödendi`, `Kısmi`, `Gecikti`) ve para birimine göre ayrılmış dönem özetleri.                                                                                                                                      |
| **Bildirim Merkezi**                             | Hatırlatma akışı (push izni reddedilse bile tam erişim), erteleme (`1 gün`, `3 gün`, `1 hafta`), okundu işaretleme. Kilit ekranında tutar/kiracı adı gösterilmez.                                                                                                                                                                                              |
| **Arama**                                        | Mülk, bölüm, kiracı, kefil ve sözleşme notlarında `İ/ı/Ş/ğ/Ü/ö/ç` uyumlu tek kutu arama + son aramalar.                                                                                                                                                                                                                                                        |
| **Raporlar**                                     | Para birimi bazlı (otomatik kur çevrimi yapılmadan ayrı TRY/USD/EUR toplamları) tahsilat takibi, boşluk/doluluk özeti ve formül enjeksiyonundan arındırılmış CSV/PDF dışa aktarım.                                                                                                                                                                             |
| **Toplu İçe Aktarma**                            | CSV/şablon indirme -> Sütun eşleştirme -> Satır önizleme ve hatalı satırları ayrı gösterme -> Toplu onay.                                                                                                                                                                                                                                                      |
| **Ayarlar**                                      | Hesap & aktif oturum cihazları, PIN/biyometrik uygulama kilidi + önizleme gizleme (app switcher), bildirim saatleri & sessiz saatler, KVKK veri dışa aktarma, hesap silme akışı (çift onay).                                                                                                                                                                   |

---

## 4. Ekran Akış Şeması

```mermaid
flowchart TD
    Auth["Giriş / Kayıt"] --> Check{"Kayıtlı mülk var mı?"}
    Check -- "Hayır" --> Onboard["Onboarding: 60 sn İlk Mülk + Bölüm (veya Demo Portföy)"]
    Check -- "Evet" --> Panel["Panel (6 Gösterge + Dikkat Gerektirenler)"]
    Onboard --> Panel

    Panel --> QuickProp["Mülk Ekle"]
    Panel --> Calendar["Takvim (Vade · Artış · Bitiş)"]
    Panel --> Notif["Bildirim Merkezi"]
    Panel --> Search["Genel Arama"]

    Panel --> PropList["Mülk Listesi"]
    PropList --> PropDetail["Mülk Detay (Bilgiler · Bölümler · Belgeler)"]
    PropDetail --> UnitDetail["Bağımsız Bölüm Detay"]
    UnitDetail --> ContractUpload["Sözleşme PDF Yükleme & Alan Doğrulama"]
    ContractUpload --> IncreaseRule["Artış Kuralı Kurma (Tahmin + Onay)"]

    UnitDetail --> ContractDetail["Sözleşme Detay + PDF Önizleme"]
    ContractDetail --> Addendum["Zeyilname / Yenileme / Erken Fesih"]

    Panel --> Tenants["Kiracılar Listesi"]
    Tenants --> TenantDetail["Kiracı Detay (Maskeli İletişim · Kefil)"]

    Panel --> Settings["Ayarlar"]
    Settings --> Security["Güvenlik (PIN/Biyometri · Oturumlar · App Switcher)"]
    Settings --> Privacy["Veri Dışa Aktarma & Hesap Silme"]
    Settings --> BulkImport["Toplu İçe Aktarma (CSV)"]
    Settings --> Reports["Raporlar (Para Birimi Ayrımlı)"]
```

---

## 5. Temel Akış Adımları Özeti

- **Kayıt / Giriş:** E-posta + parola veya TOTP MFA -> Biyometrik/PIN uygulama kilidi kurulum önerisi -> Panel.
- **Mülk Ekleme & Kiracılık Başlatma:** Mülk -> Bölüm (`Konut`/`Ticari`) -> Kiracı/Kefil -> Başlangıç/Bitiş -> Başlangıç kirası. Çakışan tarih aralığı sunucudan engellenir, net Türkçe uyarı gösterilir.
- **PDF Yükleme & Alan Doğrulama:** İmzalı URL ile yükle -> Virüs/aktif içerik tarama durumu (`Yükleniyor / İşleniyor`) -> Kullanıcı alanları doğrular -> Kaydet.
- **Artış Kuralı & Hatırlatma Alma:** Kural kurulur -> Zamanı gelince sessiz saatler dışında bildirim -> Uygulama açılır, **`Tahmin`** tutarı ve yasal uyarı gösterilir -> Sahip tutarı onaylar/düzenler -> Yeni kira dönemi oluşur.
- **Sözleşme Yenileme / Bitirme:** Sözleşme detay -> `Yenile / Zeyilname Ekle` (orijinal PDF korunur, yeni sürüm bağlanır) veya `Erken Fesih` (fesih tarihi girilir, ileri tarihli ödenmemiş dönemler kapatılır).

---

## 6. Zorunlu Durum Ekranları Matrisi

Her ana ekran aşağıdaki **5 durumun tamamını** destekler:

| Durum                                | Görünüm ve Davranış                                                                                                                                                                          |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Boş (`EmptyState`)**               | Açıklayıcı sakin mesaj + tek birincil aksiyon butonu (örn. "Henüz mülkünüz yok — İlk Mülkü Ekle").                                                                                           |
| **Yükleniyor (`Skeleton`)**          | Yerleşim kaymasını (layout shift) önleyen kart/satır iskeleti; tam ekran engelleyici spinner yalnızca kritik yazma işlemlerinde.                                                             |
| **Hata (`Error`)**                   | Genel, nazik, teknik detay sızdırmayan Türkçe mesaj + `Tekrar Dene` butonu.                                                                                                                  |
| **Çevrimdışı (`Offline`)**           | Üstte ince bilgi şeridi ("İnternet bağlantısı yok — son eşzamanlanan veriler gösteriliyor"); yazma butonları güvenli biçimde devre dışı veya kuyruk uyarılı.                                 |
| **İzin Reddi (`Permission Denied`)** | Bildirim, kamera veya dosya izni reddedildiğinde neden gerektiği sade dille açıklanır; `Ayarları Aç` + alternatif yol (örn. "PDF Dosyası Seç" veya "Bildirim Merkezinden Takip Et") sunulur. |
