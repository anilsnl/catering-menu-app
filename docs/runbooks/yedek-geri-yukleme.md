# Yedek ve geri yükleme

Yedekleri `.github/workflows/backup.yml` alır. Workflow her gün 04:17'de (Türkiye) ve elle tetiklendiğinde çalışır. Her tenant için iki iş vardır:

- **Keep-alive:** `landing_content` RPC'sine bir istek gönderir. Ücretsiz Supabase projesi 7 gün hareketsiz kalırsa duraklar; bu istek bunu önler. Secret gerektirmez.
- **Yedek:** `supabase db dump` ile roller, şema ve veriyi alır. Sonucu `age` ile şifreler ve 30 gün saklanan bir GitHub artifact'ı olarak yükler (`yedek-<slug>-<zaman>`).

Repo public olduğu için yedekler **her zaman şifreli** tutulur. Şifreleme ayarı eksikse yedek işi başarısız olur ve workflow bir issue açar.

## Kurulum (tenant başına, bir kez)

1. Bir age anahtar çifti oluştur: `age-keygen -o aroma-yemek.age.key`. Gizli anahtar dosyası **repoya ve GitHub'a girmez**; müşteri ve sen ayrı ayrı güvenli bir yerde saklarsınız (şifre yöneticisi).
2. GitHub › Settings › Environments › `tenant-<slug>`:
   - Variable `BACKUP_AGE_RECIPIENT`: dosyadaki `# public key: age1…` satırının değeri.
   - Secret `SUPABASE_DB_URL`: Supabase dashboard › Connect › **Session pooler** bağlantı dizesi, şifre dahil.
3. Actions › "Yedekleme ve keep-alive" › Run workflow ile elle bir koşu başlat ve artifact'ın oluştuğunu gör.

## Geri yükleme

1. Actions'tan ilgili koşunun artifact'ını indir ve zip'i aç.
2. Şifreyi çöz: `age -d -i aroma-yemek.age.key yedek.tar.gz.age | tar -xzf - -C geri`
3. Hedef proje: boş bir Supabase projesi, ya da yerelde `npx supabase start`.
4. Bağlantı dizesini (session pooler, şifre dahil) `$DB` değişkenine koy. Ardından sırayla yükle:
   ```bash
   psql "$DB" -v ON_ERROR_STOP=1 -f geri/roles.sql
   psql "$DB" -v ON_ERROR_STOP=1 -f geri/schema.sql
   psql "$DB" -v ON_ERROR_STOP=1 -c "set session_replication_role = replica" -f geri/data.sql
   ```
   `session_replication_role = replica` veri yüklenirken trigger'ları (kontenjan, seçim kuralları) kapatır. Geçmiş veri o günün kurallarına takılmaz.
5. Kontrol: `select count(*) from public.selections;` ve son günün mutfak dökümü eski projeyle aynı olmalı.
6. Görseller veritabanında değil, Storage'dadır ve bu yedeğe dahil değildir. Görsel yedeği için #33'te ayrı bir adım açık.

## Tatbikat

Yılda bir kez, ayrıca her büyük şema değişikliğinden sonra: son yedeği yerel bir Supabase'e geri yükle ve yukarıdaki kontrolü yap. Sonucu `knowledge/wiki/log.md`'ye yaz.
