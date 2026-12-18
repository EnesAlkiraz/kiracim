# Faz 08 — Mobil performans (lokal MVP)

## Uygulanan

- Mülk ve kiracı listeleri `FlatList` (`initialNumToRender`, `windowSize`, `maxToRenderPerBatch`, `removeClippedSubviews`).
- Ekranlar oturum sonrası tembel yüklenir (sekme seçilince mount).
- Çökme raporlama / Sentry: **MVP dışı** (okul projesi, mağaza yok).

## Ölçüm notu

Soğuk açılış &lt; 2 sn ve paket boyutu bütçesi CI regresyonu **MVP dışı**. Manuel ölçüm önerisi: geliştirme build’inde Expo dev menüsü kapalıyken uygulama açılış süresini kronometre ile not alın.

## Ertelenen

- `@shopify/flash-list` (gerekirse 500+ satır listelerde)
- Cihaz matrisi test planı (Faz 09 / kullanılabilirlik dokümanı)