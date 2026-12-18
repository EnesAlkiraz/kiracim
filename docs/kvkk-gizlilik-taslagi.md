# KVKK / Gizlilik metni — taslak (lokal okul projesi)

**Önemli:** Bu metin hukuki danışmanlık değildir. Uygulama mağazalarına veya canlı ortama **yayınlanmayacaktır**; yalnızca veri envanteri ve Faz 09 teslimi için özet taslaktır.

## Veri sorumlusu

[Okul / proje ekibi adı] — iletişim: [e-posta]

## İşlenen kişisel veriler

Mülk sahibi kimlik ve iletişim bilgileri, kiracı/kefil iletişim bilgileri, kira sözleşmesi ve koşulları, yüklenen sözleşme PDF’leri. Ayrıntılı sınıflandırma: `docs/veri-envanteri.md`.

## Amaç ve hukuki sebep

Kira ve mülk portföyünün dijital takibi; kimlik doğrulama ve güvenlik; yasal yükümlülüklerin yerine getirilmesi (KVKK m.5/2-c, m.5/2-f).

## Saklama

Veriler hesap aktif olduğu sürece tutulur. Hesap silme talebinde sunucu tarafı silme akışı (`POST /api/v1/account/delete`) ve yerel önbellek temizliği uygulanır.

## Veri sahibi hakları

Erişim, düzeltme, silme ve taşınabilirlik: `GET /api/v1/account/export` ile veri dışa aktarma. Başvuru kanalı: [e-posta] (canlı sistemde form/destek eklenir).

## Aktarım

Lokal MVP’de veriler geliştirici makinesindeki PostgreSQL ve isteğe bağlı yerel dosya depolamada kalır; yurt dışına aktarım yapılmaz.

## Güvenlik

Şifreler Argon2id ile özetlenir; oturumlar sunucuda; mobilde tokenlar SecureStore’da. Ayrıntı: `docs/tehdit-modeli.md`, `docs/faz-09-guvenlik-kontrol-notu.md`.

## VERBİS

Canlı ticari hizmet yok; VERBİS kaydı bu teslim kapsamında **değerlendirilmedi** (yayın dışı).