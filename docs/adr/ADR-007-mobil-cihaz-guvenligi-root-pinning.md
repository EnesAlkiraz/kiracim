# ADR-007: Mobil Cihaz Güvenliği (Kilit, Root, Pinning)

- **Durum:** Kabul Edildi (Lokal MVP — kontrol listesi, tam zorunluluk değil)
- **Tarih:** 2026-12-18

## Bağlam

Kira ve sözleşme verileri cihazda hassastır. Mağaza yayını olmayan okul projesinde en yüksek riskli kontrolleri dokümante edip temel korumaları uygulamak yeterlidir.

## Kararlar

| Konu | Karar |
| ---- | ----- |
| **Uygulama kilidi** | İsteğe bağlı PIN (SecureStore) ve desteklenen cihazlarda `expo-local-authentication` biyometrik; arka plandan dönüşte yapılandırılabilir süre (varsayılan 5 dk) sonra yeniden kilitleme. |
| **App switcher** | Hassas ekranlarda tam maskeleme SDK’sı MVP’de yok; **karar:** üretimde `FLAG_SECURE` (Android) / blur overlay değerlendirilir; MVP’de hesap ve sözleşme detayında minimal içerik gösterimi + kilit ekranı. |
| **Anahtarlar** | Oturum belirteçleri ve PIN `expo-secure-store`; çıkışta belirteç + önbellek temizliği. |
| **Root / jailbreak** | **MVP’de zorunlu engel yok**; kullanıcıya tek seferlik uyarı ve risk notu (`docs/faz-08-masvs-kontrol-notu.md`). Üretimde isteğe bağlı tespit + kısıtlı mod. |
| **Sertifika sabitleme (pinning)** | **MVP’de uygulanmaz** (localhost / geliştirme API); üretimde API TLS pinning ayrı ADR ile; yedek plan: pinning başarısızsa bağlantıyı kes, kullanıcıyı bilgilendir. |

## Sonuçlar

- Kilit açık olmadan oturumlu içerik gösterilmez (PIN/biyometrik kapalıysa kilit devre dışı).
- Root/pinning mağaza sertifikasyonu gerektirdiğinden lokal teslimde dokümantasyon yeterli kabul edilir.