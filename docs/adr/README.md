# Mimari Karar Kayıtları (ADR) Dizini

Bu klasör Kiracım projesinin Faz 01 mimari ve teknik standart kararlarını içerir. Herhangi bir ADR onaylanmadan veya değiştirilmeden yeni bağımlılık ya da servis eklenmez.

| No                                                     | Başlık                                                       | Durum                         | Açık Kalan Nokta                                                                        |
| ------------------------------------------------------ | ------------------------------------------------------------ | ----------------------------- | --------------------------------------------------------------------------------------- |
| [ADR-001](ADR-001-teknoloji-yigini-ve-mimari.md)       | Teknoloji Yığını, Modüler Monolit ve Altyapı                 | Önerildi (Faz 01 Varsayılanı) | API çatısı (Fastify/NestJS), hosting bölgesi (TR/AB), AI/OCR ve çevrimdışı yazma kararı |
| [ADR-002](ADR-002-cok-kiracili-veri-izolasyonu-rls.md) | Çok Kiracılı Veri İzolasyonu (`account_id` + PostgreSQL RLS) | Kabul Edildi (Çekirdek Kural) | —                                                                                       |
| [ADR-003](ADR-003-para-tarih-saat-ve-turkce-metin.md)  | Para, Tarih/Saat ve Türkçe Metin Standartları                | Kabul Edildi (Çekirdek Kural) | —                                                                                       |
| [ADR-004](ADR-004-hedef-metrikler-repo-ve-ortamlar.md) | Hedef Metrikler, Repo Yapısı, Süreç ve Ortamlar              | Önerildi (Faz 01 Varsayılanı) | Monorepo vs çoklu repo son onayı                                                        |
| [ADR-006](ADR-006-cevrimdisi-onbellek-kapsami.md)       | Çevrimdışı salt-okunur önbellek (MVP)                        | Kabul Edildi                  | Çevrimdışı yazma kuyruğu ertelendi                                                      |
| [ADR-007](ADR-007-mobil-cihaz-guvenligi-root-pinning.md) | Uygulama kilidi, root ve TLS pinning                         | Kabul Edildi (lokal MVP)      | Pinning ve jailbreak engeli üretim fazı                                                   |
