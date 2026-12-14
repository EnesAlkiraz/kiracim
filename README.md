git remote set-url origin https://github.com/EnesAlkiraz/kiracim.git# KİRACIM — Proje Yol Haritası (v2)

Kiracım; birden fazla konut ve ticari mülkü, kiracıları, kira bedellerini, sözleşme PDF'lerini ve sözleşmeye bağlı hatırlatmaları (ör. "6 ayda bir +5.000 ₺ artış") tek panelden yönetmek için tasarlanan, mobil öncelikli bir uygulamadır.

## Klasör yapısı

```
AGENTS.md                      Antigravity proje geneli çalışma protokolü
ILERLEME.md                    Faz durumu (ajanın ilk okuyacağı küçük dosya)
fazlar/                        Her faz ayrı TODO dosyası (FAZ-01 … FAZ-10)
.agents/rules/                 security · development (her zaman açık)
                               domain-rules · performance (model karar verir)
                               ui-design (yalnızca .tsx/.jsx dosyalarında)
.agents/workflows/             /faz-baslat · /faz-bitir
docs/DEGISIKLIK-NOTLARI.md     v1'e göre neyin düzeltildiği/eklendiği
```

Kurallar ve ajan talimatları İngilizce yazıldı (daha az token, daha tutarlı uygulama); ajan size Türkçe yanıt verir.

## Çalışma düzeni

1. Projeyi Antigravity'de aç; `AGENTS.md` ve `.agents/rules/` yüklendiğini kontrol et.
2. Ajana yaz: `/faz-baslat FAZ-01` → kısa plan + dosya listesi + güvenlik etkisi üretir; onayını bekler.
3. Onayla; uygulansın. İşi bitince `/faz-bitir` → test/kontrolleri çalıştırır, kabul kriterlerini doğrular, raporlar.
4. Kabul kriterleri sağlanmadan sonraki faza geçme. Her faz sonunda Git commit.
5. Bir oturumda tek faz; uzun oturumlarda yeni sohbet aç (bağlam küçük kalır, token tasarrufu).

## Fazlar ve takvim (tahmini, ~5 hafta)

| Faz | Konu                                            | Hafta   |
| --- | ----------------------------------------------- | ------- |
| 01  | Ürün tanımı, kapsam, mimari ve ADR'ler          | 1       |
| 02  | UX/UI ve tasarım sistemi                        | 1       |
| 03  | Altyapı, CI/CD, kimlik doğrulama                | 2       |
| 04  | Mülk, bölüm, kiracı, veri modeli                | 2       |
| 05  | Sözleşme PDF'i ve kira koşulları                | 3       |
| 06  | Kira takvimi, artış kuralı, hatırlatıcılar      | 3       |
| 07  | Panel, raporlar, arama                          | 3–4     |
| 08  | Mobil dayanıklılık, çevrimdışı, cihaz güvenliği | 4       |
| 09  | Güvenlik, performans, uyumluluk, yayın          | 5       |
| 10  | Yayın sonrası izleme ve bakım                   | sürekli |

Takvim bir tahmindir; gerçek süre ekip büyüklüğüne, teknik seçimlere ve test sonuçlarına göre değişir.

## Önemli ürün kararları

- İlk sürümde kira tahsilatı/ödeme altyapısı yoktur. Uygulama takip ve hatırlatma yapar; ödeme durumu kullanıcı tarafından kaydedilir.
- Sözleşme PDF'i orijinal belge olarak saklanır, değiştirilmez. Otomatik çıkarım/AI önerisi yapılırsa kullanıcı doğrulamadan kayıt kesinleşmez.
- Kira artışları hukuki kesinlik taşıyan karar değil, kullanıcının girdiği kurala göre **tahmin** ve hatırlatmadır. Yasal sınırlar koda gömülmez; hukuki uygunluk ayrıca doğrulanmalıdır (konut ve ticari kiralarda kurallar farklı olabilir).
- TCKN, kimlik fotokopisi, IBAN varsayılan olarak toplanmaz.
- Uygulama hiçbir zaman "tamamen güvenli" kabul edilmez; güvenlik sürekli test, izleme ve iyileştirmedir.

## Önerilen varsayılan teknoloji (Faz 01'de ADR ile onaylanır)

React Native + Expo + TypeScript · Node.js + TypeScript API · PostgreSQL (Row Level Security) · S3 uyumlu özel nesne depolama · pg-boss iş kuyruğu (ölçüm gerektirirse Redis) · FCM/APNs.
