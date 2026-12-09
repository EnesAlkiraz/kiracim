# v1 → v2 Değişiklik Notları

## Düzeltilen hatalar

- Faz dosyalarında satır sonları gerçek satır yerine düz `\n` metni olarak yazılmıştı; tüm dosyalar düzgün Markdown'a çevrildi.
- Checkbox'larda `-` eksikti (`[ ]`); `- [ ]` biçimine düzeltildi, artık işaretlenebilir liste olarak görünür.
- "Yaz saati" testi kaldırıldı/yerine ay sonu ve 29 Şubat testleri eklendi: Türkiye sabit UTC+3 kullanıyor; yine de saat dilimi sabit kodlanmaz.
- Her faz dosyasında tekrarlanan uzun "Antigravity notu" tek satıra indi (protokol AGENTS.md'de); bu, her oturumda harcanan token'ı azaltır.

## Antigravity uyumu

- Kurallara `trigger` türleri verildi: `always_on` (security, development), `model_decision` (domain-rules, performance), `glob` (ui-design). Böylece her istekte gereksiz kural yüklenmez.
- `/faz-baslat` ve `/faz-bitir` workflow'ları eklendi; `ILERLEME.md` ile ajan önce küçük bir dosyayı okur.
- AGENTS.md'ye eklendi: paket doğrulama (uydurma kütüphane yasağı), durma koşulları, dil kuralı, rapor uzunluğu sınırı, varsayılan teknoloji önerisi.

## Eklenen eksikler (v1'de yoktu)

- Veri: çoklu kiracı/kefil, zeyilname, depozito, boş dönem, döviz cinsi kira, toplu içe aktarma, çakışan kiracılık kısıtı, iyimser kilit, RLS.
- Sözleşme: dosya özeti (SHA-256), PDF aktif içerik etkisizleştirme, doğrudan depolamaya imzalı yükleme, belge tarama, fesih/yenileme bildirim tarihleri, AI kullanımı için KVKK/maliyet sınırları.
- Hatırlatma: ertele, özet bildirim, sessiz saatler, push token yaşam döngüsü, kilit ekranı gizliliği, izin reddi yedeği.
- Mobil: çevrimdışı, uygulama kilidi, MASVS, sertifika sabitleme kararı, force update, cihaz matrisi, i18n (yeni Faz 08).
- Güvenlik: MFA, sızmış parola kontrolü, CSV formül enjeksiyonu, TCKN/IBAN toplamama kararı, olay müdahale planı.
- Uyumluluk: mağazalarda uygulama içi hesap silme, Apple gizlilik etiketleri/Play Data Safety, VERBİS değerlendirmesi, kullanım şartları.
- Operasyon: CI secret scan, SBOM, bağımlılık güncelleme otomasyonu, RPO/RTO, feature flag, maliyet alarmı, yayın sonrası bakım (yeni Faz 10).
- Türkçe: İ/ı arama sorunu, tr-TR formatları, sabit kural dosyası.

## Dikkat: sizin vermeniz gereken kararlar

1. Konut kiralarında artış sıklığı/oranı yasal sınırlara tabi olabilir; "6 ayda bir +5.000 ₺" gibi kuralları uygulama hesaplar ama uygunluğunu doğrulamaz. Avukat/uzman görüşü alın.
2. KVKK: aydınlatma metni, VERBİS ve yurt dışı sunucu/AI sağlayıcı kullanımı için uzman incelemesi gerekir.
3. İş modeli (ücretsiz/abonelik) ve çevrimdışı yazma desteği Faz 01 ADR'lerinde karara bağlanmalı.
