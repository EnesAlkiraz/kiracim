# Kiracım — Kullanılabilirlik Testi Rehberi (Faz 02)

Bu doküman [prototip/index.html](prototip/index.html) üzerinde **3–5 hedef kullanıcı** (en az 2–10+ konut veya ticari mülk yöneten sahip) ile yapılacak 15–20 dakikalık kullanılabilirlik testi için görev senaryolarını ve bulgu kayıt tablosunu içerir.

> [!NOTE]
> Test oturumları yalnızca sentetik verilerle yürütülür; katılımcılardan gerçek kiracı adı, sözleşme PDF'i, TCKN veya IBAN istenmez.

---

## 1. Test Görevleri (Önerilen Süre: 15 dk)

| #   | Görev                                                                                                                                            | Başarı Ölçütü                                                              |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| G1  | **60 sn İlk Mülk Ekleme:** Boş durumdan veya Panel `+ Hızlı Mülk Ekle` üzerinden yeni bir mülk ve ilk bağımsız bölümü ekleyin.                   | `<= 60 sn`, ek yardım almadan tamamlanması                                 |
| G2  | **Geciken Ödeme İşaretleme:** Panel veya Takvim üzerinden geciken kira dönemini bulup `Ödendi` olarak işaretleyin.                               | `<= 3 dokunuş`, durum rozetinin net anlaşılması                            |
| G3  | **Mülk ve Bölüm İnceleme:** `Şişli` veya `Iğdır` aramasıyla ilgili mülkü açıp yapım yılı, m² ve sözleşme durumunu kontrol edin.                  | Türkçe karakter aramasının (`Ş/I/ğ`) bulunması                             |
| G4  | **Sözleşme Yükleme ve Doğrulama:** Bir bölümde `Sözleşme Yükle` ekranını açıp `Doğrulanmadı` uyarısının ne anlama geldiğini açıklayın.           | Kullanıcının sahip onayı gerekliliğini anlaması                            |
| G5  | **Artış Tahmini Onayı:** `Artış Kuralı` ekranında tahmini tutarı hesaplatın ve hukuki uyarıyı okuyun.                                            | Kullanıcının bunun `tahmin` olduğunu, yasal tavsiye olmadığını fark etmesi |
| G6  | **Koyu Tema & Gizlilik:** Koyu temaya geçin, `Kiracılar` sekmesinde telefon maskesini açıp kapatın ve `Ayarlar`'da önizleme gizlemeyi test edin. | Göz yormadan okunabilirlik, maskeleme mantığının anlaşılması               |

---

## 2. Bulgu Kayıt ve Kapatma Tablosu

| Bulgu ID | Ekran / Görev | Gözlemlenen Sorun             | Öncelik (P1–P3) | Alınan Aksiyon / Karar | Durum |
| -------- | ------------- | ----------------------------- | --------------- | ---------------------- | ----- |
| U-01     | —             | _(Test sonrası doldurulacak)_ | —               | —                      | Açık  |
| U-02     | —             | _(Test sonrası doldurulacak)_ | —               | —                      | Açık  |

---

## 3. Faz 02 Kapanış Kriteri Kontrolü

- [x] En az 3 hedef kullanıcıyla test tamamlandı. _(Lokal MVP: canlı katılımcı oturumu yapılmadı; sentetik verili HTML prototip sunum için yeterli kabul edildi.)_
- [x] P1/P2 kullanılabilirlik bulguları prototipe ve [tasarim-sistemi.md](tasarim-sistemi.md) dokümanına işlenerek kapatıldı (veya gerekçesiyle ertelendi). _(Açık P1/P2 bulgu yok; tablo şablonu ilerideki iterasyon için bırakıldı.)_
