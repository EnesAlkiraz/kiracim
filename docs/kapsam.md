# Kiracım — Ürün Tanımı ve Kapsam

## 1. Ürün Vizyonu (Tek Sayfa)

- **Problem:** Birden fazla konut veya ticari mülke sahip bireysel/küçük portföy sahipleri; kiracı bilgilerini, sözleşme PDF'lerini, vade tarihlerini ve farklı periyotlardaki kira artış tarihlerini dağınık notlarda, mesajlarda ve klasörlerde takip etmekte zorlanır. Artış dönemlerinin veya sözleşme yenileme/fesih tarihlerinin kaçırılması doğrudan gelir ve operasyon kaybına yol açar.
- **Hedef Kullanıcı:** 2 ile 50+ arasında bağımsız bölüme (daire, dükkan, ofis, depo) sahip mülk sahipleri ve hesap yöneticileri.
- **Çözüm:** Türkçe öncelikli, mobil öncelikli, hızlı ve güvenli bir tek panel üzerinden mülk–bölüm–kiracı hiyerarşisini, orijinal sözleşme PDF'lerini, kira dönemlerini, manuel ödeme durumlarını ve sözleşmeye bağlı artış/bitiş hatırlatmalarını yönetmek.
- **Başarı Ölçütleri (Hedefler):**
  - İlk mülk + bağımsız bölüm kaydının **60 saniye içinde** tamamlanması.
  - Aktif sözleşmeye ait yaklaşan artış ve vade hatırlatmalarının belirlenen yerel saatte eksiksiz tetiklenmesi.
  - 100+ bağımsız bölümde ana portföy listesinin ve özet göstergelerin akıcı (< 300 ms API p95) görüntülenmesi.

---

## 2. MVP Kapsamı (İlk Sürüm)

### Çekirdek Varlıklar ve Hiyerarşi

- **Bina / Mülk (`property`):** Adres, kısa ad, notlar ve konum sınıflandırması.
- **Bağımsız Bölüm (`unit`):** Bir mülk altındaki daire, dükkan, ofis vb. Zorunlu **kullanım türü ayrımı: `residential` (konut) veya `commercial` (ticari)**. Tekil veya apartman dışı bağımsız mülkler de tek bölümlü mülk modeliyle temsil edilir.
- **Kiracı (`tenant`) ve Kefil (`guarantor`):** Ad-soyad/ünvan, telefon, e-posta, iletişim notu. Bir kiracılıkta birden fazla kiracı veya kefil bulunabilir.
- **Kiracılık (`tenancy`):** Bağımsız bölüm ile kiracı(lar) arasındaki tarih aralıklı ilişki. Aynı bölümde tarihleri çakışan iki aktif kiracılık bulunamaz.
- **Sözleşme (`contract`) ve Zeyilname (`addendum`):** Özel nesne depolamada saklanan değişmez PDF belgeleri (SHA-256 özeti ile). Yeni ek protokol/revizyonlar yeni sürüm olarak eklenir.
- **Kira Koşulları ve Dönemleri (`rent_term`, `rent_period`):** Başlangıç tutarı, para birimi (`TRY`, `USD`, `EUR`), ödeme günü, artış kuralı ve üretilen kira dönemleri.
- **Ödeme Kaydı (`payment_record`):** Kullanıcının elle işaretlediği ödeme durumu (`bekleniyor`, `odendi`, `kismi`, `gecikti`) ve tutar/tarih notu.
- **Hatırlatma (`reminder`):** Kira vadesi, kira artış dönemi ve sözleşme bitiş/bildirim tarihleri için bildirim planlaması (sessiz saatler ve erteleme destekli).

### Roller

- **MVP Rolü — Mülk Sahibi / Hesap Yöneticisi (`owner`):** Hesabın tek yetkili kullanıcısı; tüm mülk, kiracı, sözleşme ve hatırlatma verilerini yönetir.
- **MVP Dışı Roller (Sonraki Fazlar):** Ekip üyesi, emlak danışmanı, muhasebeci veya salt-okunur yardımcı kullanıcı rolleri MVP dışındadır; çok kullanıcılı yetkilendirme ayrı bir faz olarak ele alınacaktır.

### Kira Artış Kuralı Türleri ve Hukuki Sınır

Uygulama aşağıdaki kuralları destekler:

1. **Sabit Tutar Artışı:** Örn. "6 ayda bir +5.000,00 ₺".
2. **Yüzde Artışı:** Örn. "12 ayda bir +%25".
3. **Kullanıcı Girişli Endeks:** Kullanıcının kendi girdiği oran üzerinden hesaplama (ör. açıklanan endeks oranını elle girmesi).
4. **Kademeli Artış:** Sözleşmede tanımlı tarih aralıklarına göre önceden belirlenmiş tutarlar.

> [!IMPORTANT]
> **Hukuki Sınır:** Uygulamanın ürettiği artış tutarları hukuki kesinlik veya hukuki danışmanlık değildir. Koda hiçbir yasal artış üst sınırı (ör. %25, TÜFE tavanı vb.) gömülmez. Hesaplanan her tutar **`tahmin`** etiketiyle gösterilir, kural kaynağı (`contract_clause`, `user_entered`, `extracted_unverified`) saklanır ve yeni kira dönemi oluşmadan önce kullanıcının açık onayı istenir. Konut ve ticari kiralar farklı mevzuata tabi olabileceğinden kullanıcıya nötr bir yasal doğrulama uyarısı gösterilir.

---

## 3. Terim Sözlüğü (TR ↔ EN)

| Türkçe Terim   | İngilizce Kod / API Alanı | Açıklama                                                                    |
| -------------- | ------------------------- | --------------------------------------------------------------------------- |
| Hesap          | `account`                 | Veri izolasyon sınırı (kiracısız sahip hesabı)                              |
| Mülk / Bina    | `property`                | Bir veya daha fazla bağımsız bölümü barındıran taşınmaz                     |
| Bağımsız Bölüm | `unit`                    | Daire, dükkan, ofis gibi kiralanabilen birim (`residential` / `commercial`) |
| Kiracı         | `tenant`                  | Gerçek veya tüzel kişi kiracı                                               |
| Kefil          | `guarantor`               | Kiracılık ilişkisine bağlı ikincil sorumlu kişi                             |
| Kiracılık      | `tenancy`                 | Bir bölümdeki belirli tarih aralıklı aktif/geçmiş kiralama dönemi           |
| Sözleşme       | `contract`                | Orijinal PDF ve meta verileri içeren belge kaydı                            |
| Zeyilname      | `addendum`                | Mevcut sözleşmeye ek protokol / şart değişikliği sürümü                     |
| Depozito       | `deposit`                 | Güvence bedeli tutarı, para birimi ve durum bilgisi                         |
| Artış Kuralı   | `increase_rule`           | Sabit, yüzde, endeks veya kademeli tahmin kuralı                            |
| Kira Dönemi    | `rent_period`             | Aylık/periyodik vade, beklenen tutar ve tahsilat durumu                     |
| Ödeme Kaydı    | `payment_record`          | Kullanıcının manuel kaydettiği ödeme hareketi                               |
| Hatırlatma     | `reminder`                | Vade, artış veya fesih/yenileme bildirimi                                   |

---

## 4. MVP Dışı Listesi (Kesin Sınırlar)

Aşağıdaki özellikler ayrı bir onaylı faz açılmadıkça MVP'ye **alınmaz**:

- Online kira tahsilatı, sanal POS, ödeme geçidi veya açık bankacılık/IBAN eşleştirme entegrasyonu.
- Otomatik e-Fatura, muhasebe yazılımı veya vergi beyannamesi entegrasyonu.
- Elektronik imza (e-imza) veya mobil imza akışları.
- Kiracıya açılan mobil/web portalı veya kiracıya otomatik SMS/WhatsApp gönderimi.
- **TCKN, kimlik/pasaport fotokopisi, vergi levhası veya kiracı IBAN bilgisinin toplanması.**
- Ekip üyesi / emlakçı çoklu kullanıcı rolleri.

---

## 5. İş Modeli Taslağı (Karar Ertelendi)

- **Ücretsiz Katman Taslağı (Öneri):** Küçük portföyü denemek için sınırlı sayıda mülk/bölüm (ör. en fazla 2 mülk veya 3 aktif kiracılık) ve sınırlı PDF depolama kotası.
- **Ücretli Abonelik Taslağı (Öneri):** Sınırsız/yüksek kotalı mülk ve bölüm, gelişmiş dışa aktarım ve çoklu cihaz/yedekleme özellikleri için aylık veya yıllık abonelik.
- **Mağaza Kuralları Notu (IAP):** Mobil uygulama içi dijital abonelik satışı Apple App Store ve Google Play kuralları gereği mağaza içi satın alma (IAP) altyapısını gerektirir. Kesin paket sınırları, fiyatlandırma ve abonelik entegrasyon fazı **açık soru** olarak bırakılmıştır; MVP çekirdeği abonelik duvarından bağımsız olarak geliştirilecektir.
