# Tenant kurulumu

Yeni bir catering müşterisini sıfırdan canlıya almanın rehberi. Her adımda **kim** yapar yazılı:

- **Müşteri**: catering firmasının hesap sahibi. Hesaplar ve faturalar onda kalır.
- **Geliştirici**: kurulumu yapan kişi.

Provizyon script'leri (#30 Cloudflare, #31 Supabase, #32 `deploy-tenant`) henüz yok. Bu rehber bugün çalışan **elle kurulum** yolunu anlatır; script'ler geldikçe ilgili bölüm "[Script]" olarak kısalacak.

## Özet

| # | Adım | Kim | Süre |
|---|---|---|---|
| 1 | Hesap hazırlama kontrol listesi | Müşteri | 1 gün (bekleme dahil) |
| 2 | Tenant tanımı (`tenant.json`, marka dosyaları) | Geliştirici | 20 dk |
| 3 | Supabase: şema, fonksiyonlar, secret'lar, Auth | Geliştirici | 30 dk |
| 4 | Cloudflare: Pages projeleri, alan adları | Geliştirici | 30 dk + DNS/SSL bekleme |
| 5 | GitHub Environment ve yedek | Geliştirici | 15 dk |
| 6 | İlk yönetici ve veri | Geliştirici + müşteri | 1–2 saat |
| 7 | Doğrulama | Geliştirici | 15 dk |

## 1. Hesap hazırlama [Müşteri]

Bu bölüm müşteriye olduğu gibi gönderilebilir.

**Alan adı**
- [ ] Alan adı alındı (örn. `firma.com`).
- [ ] Alan adı Cloudflare'e eklendi: Cloudflare › *Add a domain* › Free plan. Cloudflare'in verdiği iki nameserver, alan adının alındığı firmanın panelinde girildi. Yayılım birkaç saat sürebilir; Cloudflare "Active" yazınca tamam.

**Cloudflare**
- [ ] Hesap ID'si gönderildi: Cloudflare ana sayfasında alan adının sağ alt köşesi, *Account ID*.
- [ ] API token oluşturuldu: *My Profile › API Tokens › Create Token › Create Custom Token*. Yetkiler:

  | Tür | Kaynak | Yetki |
  |---|---|---|
  | Account | Cloudflare Pages | Edit |
  | Zone | DNS | Edit |
  | Zone | Zone | Read |

  *Zone Resources*: yalnızca bu alan adı. Token geliştiriciye şifre yöneticisiyle ya da tek kullanımlık bağlantıyla iletilir, e-postayla düz metin gönderilmez.

**Supabase**
- [ ] Hesap açıldı, organizasyon oluşturuldu (Free plan yeterli).
- [ ] Proje açıldı: bölge AB (Frankfurt `eu-central-1` ya da İrlanda `eu-west-1`; Aroma Yemek `eu-west-1`). Veritabanı şifresi şifre yöneticisine kaydedildi ve geliştiriciye güvenli kanaldan iletildi.
- [ ] Geliştirici organizasyona **Developer** rolüyle davet edildi: *Organization settings › Team › Invite*.

**E-posta gönderimi (zorunlu)**
- [ ] Bir işlem e-postası servisi seçildi (Resend, Brevo, Amazon SES vb.) ve alan adı orada doğrulandı. Supabase'in yerleşik e-posta servisi yalnızca proje ekibindeki adreslere gönderir; davet ve şifre sıfırlama e-postaları müşterinin yöneticilerine bu olmadan ulaşmaz.
- [ ] SMTP bilgileri (host, port, kullanıcı, şifre, gönderen adresi) geliştiriciye iletildi.

**İçerik**
- [ ] Logo: SVG tercih, açık ve koyu zemin için iki sürüm. Favicon (en az 512 px kare PNG). Marka vurgu rengi.
- [ ] Landing: slogan, slider görselleri, öne çıkan yemekler, kartvizitler (ad, unvan, telefon, e-posta), WhatsApp numarası, adres, çalışma saatleri.
- [ ] KVKK aydınlatma metninin yayınlanacağı adres (bkz. `docs/kvkk/veri-envanteri.md`).
- [ ] Firma listesi: ad, kontenjan, teslim saati, kapanış saati, yetkili e-postası.
- [ ] Çalışan listeleri: firma başına Excel; ad, soyad, telefonun **son 4 hanesi**. Tam telefon numarası istenmez.

## 2. Tenant tanımı [Geliştirici]

```bash
git switch -c <issue-no>-<slug>-tenant
mkdir -p tenants/<slug>/assets
cp tenants/aroma-yemek/tenant.json tenants/<slug>/tenant.json
```

`tenant.json`'da `slug`, `name`, `domains.root`, `brand.accent`, `supabase.projectRef`, `supabase.url`, `supabase.anonKey` (publishable key: *Project Settings › API Keys*), `supabase.region`, `cloudflare.accountId`, `cloudflare.zoneName` değiştirilir. Marka dosyaları `assets/` altına: `logo.svg`, `logo-dark.svg`, `favicon.png`.

`slug` alanı klasör adıyla aynı olmalı. Marka yolları (`brand.logo`, `brand.favicon`, …) `tenants/<slug>/` altına göre yazılır.

```bash
pnpm tenant:validate                 # tüm tenant'lar; eksik marka dosyası uyarıdır
pnpm tenant:validate --strict <slug> # canlıya çıkmadan önce: eksik marka dosyası da hata
pnpm test                            # tenant şeması ve koda yazılmış tenant değeri kontrolü dahil
TENANT=<slug> pnpm dev --filter @cma/admin
TENANT=<slug> pnpm build
```

Build şunları yapar:
- `virtual:tenant` modülüne yalnızca public alanları koyar: ad, diller, saat dilimi, domain'ler, marka, `supabase.url` ve `supabase.anonKey`. `cloudflare.*` ve `supabase.projectRef` istemciye gitmez.
- Marka dosyalarını `dist/tenant/…` altına kopyalar; favicon, sayfa başlığı ve `--accent` / `--on-accent` CSS değişkenleri tenant'tan gelir. Landing'in dilleri de tenant'tan gelir.
- `TENANT` yoksa, tenant bilinmiyorsa ya da `tenant.json` şemaya uymuyorsa hatalı alanı söyleyerek durur (örn. `domains.root: zorunlu alan eksik`).
- Çıktıda secret izi (`service_role`, `sb_secret_`, service role JWT) bulursa durur. Elle kontrol: `pnpm check:bundle`.

Publishable key gizli değildir, `tenant.json`'da durur; şema `sb_secret_…` ya da `service_role` JWT'yi reddeder. Service role key ve veritabanı şifresi **asla** repoya girmez.

## 3. Supabase [Geliştirici]

```bash
npx supabase login
npx supabase link --project-ref <ref>          # veritabanı şifresini sorar
npx supabase db push                           # tüm migration'lar: şema, RLS, bucket'lar, pg_cron temizliği
npx supabase functions deploy invite-user
npx supabase functions deploy publish-landing
npx supabase secrets set \
  ADMIN_URL=https://admin.<root> \
  TENANT_NAME="<Firma adı>" \
  DEFAULT_LOCALE=tr \
  LOCALES=tr,en
```

`LANDING_DEPLOY_HOOK_URL` 4. adımdan sonra eklenir (bkz. *Bilinen eksik*).

Dashboard'da elle (ekran adları Supabase arayüzü değiştikçe kayabilir):

| Ayar | Yer | Değer |
|---|---|---|
| Yeni kayıt | *Authentication › Sign In / Providers* | "Allow new users to sign up" **kapalı** |
| Site URL | *Authentication › URL Configuration* | `https://admin.<root>` |
| Yönlendirme adresleri | Aynı ekran | `https://admin.<root>/**` |
| SMTP | *Authentication › Emails › SMTP Settings* | Müşterinin servisinden; gönderen adı tenant adı |
| E-posta şablonları | *Authentication › Emails › Templates* | `supabase/templates/invite.html` ve `recovery.html` içerikleri; konu satırları tenant adıyla |
| E-posta hız sınırı | *Authentication › Rate Limits* | Özel SMTP açılınca saatte 30; toplu davet öncesi gerekirse artır |

Kontrol:

```bash
npx supabase migration list      # yerel ve uzak sürümler aynı olmalı
```

## 4. Cloudflare [Geliştirici]

```bash
export CLOUDFLARE_API_TOKEN=…  CLOUDFLARE_ACCOUNT_ID=…
for app in landing admin menu; do
  npx wrangler pages project create <slug>-$app --production-branch main
done
TENANT=<slug> pnpm build
npx wrangler pages deploy apps/landing/dist --project-name <slug>-landing --branch main
npx wrangler pages deploy apps/admin/dist   --project-name <slug>-admin   --branch main
npx wrangler pages deploy apps/menu/dist    --project-name <slug>-menu    --branch main
```

Alan adları, her proje için *Workers & Pages › <proje> › Custom domains › Set up a domain*:

| Proje | Alan adı |
|---|---|
| `<slug>-landing` | `<root>` ve `www.<root>` |
| `<slug>-admin` | `admin.<root>` |
| `<slug>-menu` | `menu.<root>` |

Alan adı aynı Cloudflare hesabındaysa DNS kaydı otomatik eklenir. SSL sertifikası genellikle 15 dakika içinde gelir.

**Bilinen eksik:** Cloudflare deploy hook'ları Git'e bağlı projelerde oluşturulabiliyor; yukarıdaki Direct Upload projelerinde yok. Landing'in "Yayınla" düğmesi bu yüzden henüz çalışmaz. Çözüm #30'da seçilecek (`open-questions.md` #15). O zamana kadar landing içeriği değişince bu bölümdeki build ve landing deploy komutları elle çalıştırılır.

## 5. GitHub Environment ve yedek [Geliştirici]

*Settings › Environments › New environment* › `tenant-<slug>`:

| Tür | Ad | Değer |
|---|---|---|
| Secret | `SUPABASE_DB_URL` | *Project Settings › Database › Connection string › Session pooler*, şifre dahil |
| Secret | `SUPABASE_ACCESS_TOKEN` | Supabase hesap token'ı (#31 için) |
| Secret | `SUPABASE_DB_PASSWORD` | `db push` için (#31) |
| Secret | `CLOUDFLARE_API_TOKEN` | 1. adımdaki token (#30) |
| Variable | `BACKUP_AGE_RECIPIENT` | age açık anahtarı (`docs/runbooks/yedek-geri-yukleme.md`) |

Keep-alive ve yedek `backup.yml` ile tüm `tenants/*` için otomatik başlar. İlk çalıştırmayı elle tetikle: *Actions › Yedekleme ve keep-alive › Run workflow*. Yedek artifact'ının oluştuğunu ve şifreli (`.age`) olduğunu kontrol et.

## 6. İlk yönetici ve veri [Geliştirici + Müşteri]

```bash
SUPABASE_SERVICE_ROLE_KEY=… node infra/scripts/invite-admin.mjs <slug> <e-posta> "<Ad Soyad>"
```

Service role key yalnızca bu komut için terminal oturumunda tutulur; dosyaya yazılmaz.

Sonra admin panelinden: yemekler ve fotoğraflar, paketler, firmalar (teslim ve kapanış saatleri), firma yetkili davetleri, çalışan Excel'leri, ilk haftanın menüsü. Ayarlar ekranında KVKK bağlantısı girilir. Firma QR afişleri yazdırılır.

## 7. Doğrulama [Geliştirici]

- [ ] `https://<root>`, `https://admin.<root>`, `https://menu.<root>` HTTPS ile açılıyor.
- [ ] Davet e-postası müşterinin adresine ulaştı, şifre belirlenip giriş yapıldı.
- [ ] Bir test çalışanı QR ile giriş yaptı, seçim kaydetti; kapanıştan sonra değiştiremedi.
- [ ] Menü giriş ekranında KVKK bağlantısı görünüyor.
- [ ] Günlük döküm ve etiket PDF'i alındı.
- [ ] Yedek workflow'u yeşil; keep-alive yeşil.
- [ ] Supabase *Advisors* ekranında güvenlik uyarısı yok.

## Sorun giderme

| Belirti | Neden | Çözüm |
|---|---|---|
| Cloudflare'de alan adı "Pending" | Nameserver'lar henüz yayılmadı | 24 saate kadar sürebilir; `dig NS <root>` Cloudflare nameserver'larını gösterince tamam |
| Custom domain "Verifying" / SSL yok | Sertifika bekleniyor ya da CAA kaydı engelliyor | 15–30 dk bekle; CAA kaydı varsa Let's Encrypt ve Google Trust Services'e izin ver |
| Davet e-postası gelmiyor, "Email address not authorized" | Özel SMTP açık değil | 3. adımdaki SMTP ayarı |
| "Email rate limit exceeded" | Saatlik e-posta sınırı | *Authentication › Rate Limits*'ten artır ya da daveti bölerek gönder |
| Davet bağlantısı yanlış adrese gidiyor | Site URL ya da yönlendirme adresi eksik | 3. adımdaki URL ayarları |
| `db push` "remote migration versions not found locally" | Uzakta repoda olmayan migration var | `npx supabase migration list` ile karşılaştır; repoya uydur, uzak şemayı elle değiştirme |
| Supabase projesi "Paused" | 7 gün düşük aktivite | Dashboard'dan *Restore*; keep-alive workflow'unun çalıştığını kontrol et |
| Menüde "giriş başarısız" sürekli | Soyad ya da son 4 hane uyuşmuyor, ya da kilit | Admin'de çalışan kaydını ve giriş deneme ayarlarını kontrol et |
