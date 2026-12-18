# Faz 08 — PDF geçici önbellek (MVP)

- Dosya gövdesi API’den imzalı URL ile alınır; mobilde yalnızca **metadata** (`contractId`, `fileName`, `cachedAt`) SecureStore’da tutulur.
- Geçici dosya yazımı tam uygulama mağaza sürümünde `expo-file-system` cache dizini + şifreli disk (iOS Data Protection) ile tamamlanacaktır.
- **Temizlik:** `logout` / `clearAllLocalSensitiveData` çağrısında metadata silinir; dosya silme aynı akışa bağlanır.
- Maksimum yaş: 24 saat (üretim); MVP’de manuel çıkış yeterli.