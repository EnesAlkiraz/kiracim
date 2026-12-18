# Lokal MVP — yedekleme ve geri alma

Bu proje yalnızca yerel geliştirme ve okul teslimi içindir; bulut yedekleme veya otomatik DR yoktur.

## PostgreSQL

1. **Yedek:** Docker veya kurulu PostgreSQL için `kiracim_local` veritabanını düz metin dökümüyle alın:

   ```bash
   pg_dump -Fc -f kiracim_local_$(date +%Y%m%d).dump "postgresql://kiracim_admin:PAROLA@localhost:5432/kiracim_local"
   ```

2. **Geri yükleme:** Boş bir veritabanına `pg_restore -d kiracim_local kiracim_local_YYYYMMDD.dump` veya sıfırdan `npm run db:migrate` + `npm run db:seed`.

3. **Migration rollback:** Her migration tek yönlüdür. Geri almak için ilgili `.sql` dosyasındaki değişiklikleri elle tersine çevirin veya son dökümden geri yükleyin.

## Nesne depolama (sözleşme PDF)

`OBJECT_STORAGE_DRIVER=local` kullanıyorsanız `OBJECT_STORAGE_DIR` klasörünü yedekleyin. `memory` sürücüsünde veri API yeniden başlayınca silinir.

## Uygulama sürümü

Kritik bir değişiklikten önce `git commit` veya `git stash` ile çalışma kopyasını kaydedin. API/mobil ayrı süreçler olduğu için geri alma genelde `git checkout` + `npm run build` ile yapılır.

## Bağlantı havuzu

`apps/api/src/db/pool.ts`: `max: 20`, `idleTimeoutMillis: 30_000`, `connectionTimeoutMillis: 5_000`. Tek geliştirici makinesi için yeterlidir.