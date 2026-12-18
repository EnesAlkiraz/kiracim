# Kiracım — Tasarım Sistemi ve UI Kuralları

Kiracım arayüzü **sade, sakin, güven veren ve göz yormayan** bir görsel dil kullanır. Bu doküman tasarım token'larını, paylaşılan bileşenleri, erişilebilirlik, hareket, performans ve hassas veri kurallarını tanımlar.

> [!IMPORTANT]
> **Bağlayıcı Kural (Ham Değer Yasağı):** Ekran ve bileşen kodlarında (`.tsx` / `.jsx` / `.css`) **asla** ham hex renk kodu, sihirli boşluk/boyut sayısı, tek seferlik gölge veya yerel stil tanımlanmaz. Tüm görsel değerler yalnızca aşağıdaki token anahtarlarından okunur; CI aşamasında lint kuralıyla denetlenir.

---

## 1. Tasarım Token'ları

### 1.1 Renk Token'ları (Açık ve Koyu Tema — Tek Vurgu Rengi)

Tüm metin/arka plan çiftleri WCAG 2.1 AA (`>= 4.5:1`) kontrast eşiğinin üzerinde doğrulandı (`5.30:1 – 18.0:1`).

| Token                             | Açık Tema             | Koyu Tema             | Kullanım                                    |
| --------------------------------- | --------------------- | --------------------- | ------------------------------------------- |
| `color.bg.canvas`                 | `#F8FAFC`             | `#0B1120`             | Ana sayfa zemini                            |
| `color.bg.surface`                | `#FFFFFF`             | `#111827`             | Kartlar, alt menü, modal                    |
| `color.bg.subtle`                 | `#F1F5F9`             | `#1E293B`             | İkincil yüzey, giriş alanı zemini, skeleton |
| `color.border.default`            | `#CBD5E1`             | `#334155`             | İnce ayırıcılar ve form çerçeveleri         |
| `color.text.primary`              | `#0F172A`             | `#F8FAFC`             | Başlıklar, tutarlar, ana metin              |
| `color.text.secondary`            | `#475569`             | `#CBD5E1`             | Alt başlıklar, açıklamalar                  |
| `color.text.muted`                | `#526071`             | `#94A3B8`             | Yardımcı etiket, ikincil tarih              |
| `color.accent.primary`            | `#0F766E`             | `#2DD4BF`             | Tek vurgu rengi: birincil CTA, aktif sekme  |
| `color.accent.onPrimary`          | `#FFFFFF`             | `#042F2E`             | Vurgu rengi üzerindeki metin/ikon           |
| `color.accent.soft`               | `#E6F4F1`             | `#134E4A`             | Seçili filtre/kart vurgusu                  |
| `color.accent.onSoft`             | `#115E59`             | `#99F6E4`             | Yumuşak vurgu üstü metin                    |
| `color.status.success.fg` / `.bg` | `#166534` / `#DCFCE7` | `#86EFAC` / `#14532D` | Ödendi, aktif, doğrulandı                   |
| `color.status.warning.fg` / `.bg` | `#92400E` / `#FEF3C7` | `#FDE68A` / `#451A03` | Yaklaşan artış, tahmin, doğrulanmamış       |
| `color.status.danger.fg` / `.bg`  | `#B91C1C` / `#FEE2E2` | `#FCA5A5` / `#450A0A` | Geciken ödeme, hata, erken fesih            |
| `color.status.info.fg` / `.bg`    | `#1E40AF` / `#DBEAFE` | `#93C5FD` / `#1E3A8A` | Boş bölüm, bilgilendirme                    |

### 1.2 Tipografi (Tek Font Ailesi · Türkçe Tam Destek)

- **Font ailesi:** `Inter` _(Türkçe `İ ı Ş ş Ğ ğ Ü ü Ö ö Ç ç` tam destekli; sistem yedekleri: `-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto`)_.
- **Ağırlık sınırı:** Bir ekranda **en fazla 2 font ağırlığı** kullanılır: `400` (`regular`) ve `600` (`semibold`). Sayılarda hizalama için `font-variant-numeric: tabular-nums` zorunludur.

| Token          | Boyut / Satır   | Ağırlık | Kullanım                              |
| -------------- | --------------- | ------- | ------------------------------------- |
| `type.titleLg` | `22 pt / 28 pt` | `600`   | Ekran başlığı                         |
| `type.titleMd` | `17 pt / 24 pt` | `600`   | Bölüm ve kart başlıkları              |
| `type.body`    | `15 pt / 22 pt` | `400`   | Standart içerik, form girdisi         |
| `type.label`   | `14 pt / 20 pt` | `600`   | Buton, rozet, sekme etiketi           |
| `type.caption` | `12 pt / 16 pt` | `400`   | Yardımcı açıklama, alt bilgi          |
| `type.metric`  | `24 pt / 30 pt` | `600`   | Panel özet rakamları (`tabular-nums`) |

### 1.3 Boşluk (4/8 Grid), Köşe Yuvarlama (Radius) ve Gölge (Elevation)

- **Spacing:** `space.1` (`4`), `space.2` (`8`), `space.3` (`12`), `space.4` (`16`), `space.5` (`20`), `space.6` (`24`), `space.8` (`32`).
- **Radius:** `radius.sm` (`8` — input/rozet), `radius.md` (`12` — kart/buton), `radius.lg` (`16` — bottom sheet/dialog), `radius.pill` (`999` — filter chip).
- **Elevation / Gölge:**
  - `shadow.none`: Düz yüzey (varsayılan, çizgi `1px color.border.default` ile ayrım).
  - `shadow.sm`: `0 1px 3px rgba(15, 23, 42, 0.08)` (koyu temada gölge yerine `border.default` kenarlık).
  - `shadow.md`: `0 8px 24px rgba(15, 23, 42, 0.14)` (yalnızca `BottomSheet`, `Dialog`, `Toast`).
- **İkon seti:** Tek ikon ailesi (`Lucide` / `lucide-react-native` çizgisel `1.75 px` vuruş), dokunma hedefleri en az `44 × 44 pt`.

---

## 2. Paylaşılan Bileşen Kataloğu

Yeni bir bileşen yazmadan önce aşağıdaki **16 temel bileşen** kontrol edilir:

| Bileşen       | Sorumluluk ve Kural                                                                                                                                             |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Button`      | `primary`, `secondary`, `ghost`, `danger` varyantları; min yükseklik `48 pt`, yükleniyor kilidi.                                                                |
| `Card`        | `space.4` iç boşluk, `radius.md`, opsiyonel tıklanabilir başlık + durum rozeti.                                                                                 |
| `ListItem`    | Sanallaştırılmış liste satırı (`FlashList` uyumlu), sabit/hafif yükseklik, sağda tek eylem/rozet.                                                               |
| `StatusBadge` | **Renk + ikon/sembol + metin** birlikte (yalnızca renkle bilgi verilmez).                                                                                       |
| `Input`       | Etiket, yardımcı metin, doğrulama hatası ve ekran okuyucu `aria-describedby` bağı.                                                                              |
| `MoneyInput`  | Sağdan hizalı `tabular-nums`, `tr-TR` binlik/ondalık biçimi (`1.234,56`), ISO para birimi seçici (`TRY`, `USD`, `EUR`); sunucuya `integer minor unit` gönderir. |
| `DateField`   | `dd.MM.yyyy` (`tr-TR`) takvim seçici, `Europe/Istanbul` takvim günü (`date`), ay sonu (31 -> 28/29) uyarısı destekli.                                           |
| `SearchBar`   | `300 ms` debounce, temizle düğmesi, Türkçe `İ/ı` uyumlu arama ipucu.                                                                                            |
| `FilterChips` | Yatay kaydırılabilir `radius.pill` seçiciler; seçili durum vurgu + onay işaretiyle belirtilir.                                                                  |
| `EmptyState`  | Sakin ikon + kısa başlık + 1 cümle açıklama + tek birincil aksiyon.                                                                                             |
| `Skeleton`    | `color.bg.subtle` animasyonlu yer tutucu; `reduce-motion` açıkken statik opaklık.                                                                               |
| `Toast`       | Kısa geri bildirim (`3 sn`), ekran okuyucu `polite` duyuru, kapatılabilir.                                                                                      |
| `BottomSheet` | Hızlı ödeme durumu işaretleme, filtre ve aksiyon seçimi için tutamaçlı alt çekmece.                                                                             |
| `Dialog`      | Yıkıcı işlemler (hesap silme, erken fesih, veri sıfırlama) için çift adımlı onay kutusu.                                                                        |
| `PdfViewer`   | Salt-okunur sayfa gezintisi, yakınlaştırma, yükleme/hata durumu; aktif PDF içeriği sunucuda temizlenmiş sürüm açılır.                                           |
| `Timeline`    | Kiracılık, zeyilname, artış ve dönem geçmişini kronolojik (`dd.MM.yyyy`) gösterir.                                                                              |

---

## 3. Hareket İlkeleri (Motion)

- **Süre:** Mikro etkileşim ve sekme/çekmece geçişleri **`150–250 ms`**, `cubic-bezier(0.2, 0, 0, 1)` (60 fps, yalnızca `transform` ve `opacity`).
- **Hareketi Azalt (`Reduce Motion`):** İşletim sisteminde `prefers-reduced-motion` / "Hareketi Azalt" açıksa kayma animasyonları anlık (`0 ms`) veya hafif opaklık geçişine düşer; skeleton titreşimi durur.

---

## 4. Hassas Veri Sunumu ve Güvenlik Kararları

- **Kısmi maskeleme (Varsayılan):** Kiracı telefonları listede ve detay ilk açılışında maskelenir (`+90 532 *** ** 42`); kullanıcı dokunduğunda geçici olarak görünür.
- **Ham ID gizliliği:** Veritabanı `uuid` / dahili kayıt numaraları arayüzde asla gösterilmez.
- **Uygulama önizleme gizleme (App Switcher Privacy):** `Panel`, `Kiracılar`, `Sözleşme Detay`, `Raporlar` ve `Ayarlar` ekranlarında işletim sistemi görev değiştiricisinde içerik bulanıklaştırılır / kapak ekranı gösterilir (`FLAG_SECURE` / `blur overlay` — Faz 08'de native uygulanır).
- **Kilit ekranı bildirimi:** Push bildirimlerinde kiracı adı, adres veya kira tutarı yer almaz ("Kiracım: Bugün 2 yaklaşan kira işleminiz var").
- **Para birimi kuralı:** Farklı para birimleri (`TRY`, `USD`, `EUR`) otomatik kur çevrimi yapılmadan ayrı toplamlar halinde gösterilir.

---

## 5. Türkçe Mikro Metin Rehberi

- **Ton:** Kısa, nazik, doğrudan, hukuk veya yazılım jargonu içermez.
- **Örnek metinler:**
  - _Boş durum:_ `"Henüz mülk eklemediniz. İlk mülkünüzü 1 dakikada ekleyebilirsiniz."`
  - _Artış tahmini:_ `"Sözleşme kuralına göre tahmini yeni kira: 25.000,00 ₺. Bu hesaplama bilgi amaçlıdır; yasal uygunluğu doğruladıktan sonra onaylayın."`
  - _Güvenlik / giriş hatası (bilgi sızdırmaz):_ `"E-posta veya parola hatalı. Lütfen bilgilerinizi kontrol edip tekrar deneyin."` _(hesabın var olup olmadığını asla söylemez)_
  - _Sunucu / ağ hatası:_ `"Bilgiler şu anda yüklenemedi. Bağlantınızı kontrol edip yeniden deneyin."`

---

## 6. Erişilebilirlik ve Performans Bütçesi

- **Erişilebilirlik:**
  - Kontrast tüm metin ve kontrollerde `>= 4.5:1` (büyük başlık `>= 3:1`).
  - Tüm buton, chip, sekme ve liste eylemlerinde dokunma alanı `>= 44 × 44 pt`.
  - Her ikon butonunda anlamlı Türkçe ekran okuyucu etiketi (`accessibilityLabel`).
  - Dinamik yazı boyutuna (`1.0x – 1.5x+`) esneyen, metin kesmeyen satırlar.
  - Durumlar yalnızca renkle değil **ikon + metin** ile aktarılır.
- **Performans bütçesi:**
  - **Font:** En fazla `1` font ailesi, ekran başına en fazla `2` ağırlık (`400`, `600`).
  - **Görsel:** Uygulama içi ikonlar vektör (`SVG`); kapak/örnek görseller `< 100 KB` WebP; ilk açılışta PDF önizleme veya ağır rapor bileşeni yüklenmez (lazy load).
  - **Liste ve animasyon:** `1.000+` satırlı mülk/takvim listelerinde sanallaştırma (`FlashList`); satır içi ağır gölge ve karmaşık JS animasyonu yasaktır (hedef soğuk açılış `< 2 sn`, sabit `60 fps`).

---

## 7. Onay kaydı (lokal MVP / okul teslimi)

| Konu | Durum | Not |
| ---- | ----- | --- |
| Token ve bileşen listesi (Bölüm 1–2) | Onaylı | Ham hex/boşluk yasağı bağlayıcı kural olarak bu dokümanda (üst uyarı kutusu). Mobil `theme/tokens` ile hizalı. |
| Tıklanabilir prototip | Hazır | `docs/prototip/index.html` — tarayıcıda açılır, 6 kritik ekran akışı. |
| 3–5 kullanıcı kullanılabilirlik testi | Ertelendi | Okul teslimi lokal MVP; sentetik veriyle rehber `docs/kullanilabilirlik-testi.md` bırakıldı, canlı katılımcı oturumu zorunlu değil. |
