# Faz 08 — OWASP MASVS özet kontrol (lokal MVP)

Mağaza yayını yok; aşağıdaki maddeler kodda veya ADR’de karşılanır, kalanlar **MVP dışı** olarak işaretlenir.

| MASVS (özet) | MVP durumu |
| ------------ | ---------- |
| M1/M2 — depolama, Keychain | `expo-secure-store`, çıkışta temizlik |
| M3 — iletişim | TLS varsayılan; pinning ADR-007 ile ertelendi |
| M4/M5 — kimlik doğrulama | Sunucu oturumu + isteğe bağlı uygulama kilidi |
| M6 — gizlilik | Önbellek salt okunur; PII log yok |
| M7 — dayanıklılık | Ağ göstergesi, retry, boş/hata UI |
| M8/M9 — tersine mühendislik / manipülasyon | Root uyarısı dokümante; jailbreak engeli yok |
| M10 — güncelleme | Force update **MVP dışı** (mağaza yok) |

Tam denetim raporu Faz 09 kapsamında genişletilebilir.