# Tenant kurulumu

Yeni bir catering müşterisini sıfırdan canlıya almanın rehberi. Her adımda **kim** yapar yazılı:

- **Müşteri**: catering firmasının hesap sahibi. Hesaplar ve faturalar onda kalır.
- **Geliştirici**: kurulumu yapan kişi.

Provizyon script'leri geldikçe ilgili bölüm "[Script]" olarak kısalır. Hazır olan: Cloudflare (#30, `pnpm provision:cloudflare`). Henüz elle: Supabase (#31), deploy (#32 `deploy-tenant`).

## Özet

| # | Adım | Kim | Süre |
|---|---|---|---|
| 1 | Hesap hazırlama kontrol listesi | Müşteri | 1 gün (bekleme dahil) |
| 2 | Tenant tanımı (`tenant.json`, marka dosyaları) | Geliştirici | 20 dk |
| 3 | Supabase: şema, fonksiyonlar, secret'lar, Auth | Geliştirici | 30 dk |
| 4 | Cloudflare: Pages projeleri, alan adları [Script] | Geliştirici | 5 dk + DNS/SSL bekleme |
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
- [ ] İki API token'ı oluşturuldu: *My Profile › API Tokens › Create Token › Create Custom Token*. *Zone Resources*: yalnızca bu alan adı; *Account Resources*: yalnızca bu hesap.

  | Token | Tür | Kaynak | Yetki |
  |---|---|---|---|
  | **Provizyon** (bir kez, geliştiricinin bilgisayarında) | Account | Cloudflare Pages | Edit |
  | | Zone | Zone | Read |
  | | Zone | DNS | Edit |
  | | Zone | Zone Settings | Edit |
  | | Zone | Single Redirect | Edit |
  | **Deploy** (GitHub Environment'ta durur) | Account | Cloudflare Pages | Edit |

  Deploy token'ı ayrı ve dar: GitHub'dan sızarsa DNS ve alan adı ayarlarına dokunamaz. Provizyon token'ı kurulumdan sonra silinebilir (yeniden provizyon gerekirse yenisi oluşturulur). Token'lar geliştiriciye şifre yöneticisiyle ya da tek kullanımlık bağlantıyla iletilir, e-postayla düz metin gönderilmez.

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

Landing "Yayınla" için function secret'ları (5. adımdaki token):

```bash
npx supabase secrets set TENANT_SLUG=<slug> PUBLISH_GITHUB_REPO=<owner>/<repo>
read -rs PUBLISH_GITHUB_TOKEN && npx supabase secrets set PUBLISH_GITHUB_TOKEN="$PUBLISH_GITHUB_TOKEN"
```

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

## 4. Cloudflare [Geliştirici] [Script]

Ön koşul: alan adı Cloudflare'de (1. adım, nameserver), `tenant.json › cloudflare.accountId` ve `cloudflare.zoneName` dolu.

```bash
read -rs CLOUDFLARE_API_TOKEN && export CLOUDFLARE_API_TOKEN   # provizyon token'ı; kabuk geçmişine girmez
pnpm provision:cloudflare <slug> --dry-run                    # plan: ne oluşturulacak/değişecek, hiçbir şey yazılmaz
pnpm provision:cloudflare <slug>
unset CLOUDFLARE_API_TOKEN
```

Script (`infra/scripts/provision-cloudflare.ts`) şunları kurar; tekrar çalıştırılabilir, ikinci çalıştırma yalnızca okur:

| Kaynak | Değer |
|---|---|
| Pages projeleri (direct upload, production branch `main`) | `<slug>-landing`, `<slug>-admin`, `<slug>-menu` |
| Custom domain + proxied CNAME | `<root>` → landing, `admin.<root>` → admin, `menu.<root>` → menu (önekler `tenant.json`'dan) |
| `www.<root>` | proxied A `192.0.2.1` + Single Redirect kuralı: 301 → `https://<root>/<yol>` (müşterinin diğer kurallarına dokunulmaz) |
| Zone ayarları | Always Use HTTPS açık, minimum TLS 1.2, HSTS 1 yıl (yalnızca daha zayıfsa yükseltilir) |

- Token'da eksik yetki varsa hangilerinin eksik olduğunu yazar ve hiçbir şey yapmaz (çıkış kodu 2).
- Aynı host için başka bir DNS kaydı varsa (ör. eski sitenin A kaydı) durur, kaydı gösterir ve hiçbir şey yapmaz (çıkış kodu 3). Kaydı Cloudflare › DNS'ten silip tekrar çalıştırın.
- Sonda alan adlarının durumunu yazar. SSL genellikle 15 dakika içinde gelir; zone "Pending" ise nameserver yayılımı beklenir.

Landing "Yayınla" yolu: Direct Upload projelerinde Cloudflare deploy hook'u yok; "Yayınla" GitHub `repository_dispatch` ile `deploy-tenant` workflow'unu yalnızca landing için çalıştırır (karar: `open-questions.md` 15). Token ve secret'lar 5. adımda.

**İlk deploy (`deploy-tenant` gelene kadar, #32):**

```bash
TENANT=<slug> pnpm build
read -rs CLOUDFLARE_API_TOKEN && export CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID=<account-id>
npx wrangler pages deploy apps/landing/dist --project-name <slug>-landing --branch main
npx wrangler pages deploy apps/admin/dist   --project-name <slug>-admin   --branch main
npx wrangler pages deploy apps/menu/dist    --project-name <slug>-menu    --branch main
```

## 5. GitHub Environment ve yedek [Geliştirici]

*Settings › Environments › New environment* › `tenant-<slug>`:

| Tür | Ad | Değer |
|---|---|---|
| Secret | `SUPABASE_DB_URL` | *Project Settings › Database › Connection string › Session pooler*, şifre dahil |
| Secret | `SUPABASE_ACCESS_TOKEN` | Supabase hesap token'ı (#31 için) |
| Secret | `SUPABASE_DB_PASSWORD` | `db push` için (#31) |
| Secret | `CLOUDFLARE_API_TOKEN` | 1. adımdaki **deploy** token'ı (yalnızca Pages Edit; #32) |
| Secret | `PUBLISH_GITHUB_TOKEN` | Landing "Yayınla" için GitHub token'ı (aşağıda); Supabase function secret'ına da yazılır |
| Variable | `BACKUP_AGE_RECIPIENT` | age açık anahtarı (`docs/runbooks/yedek-geri-yukleme.md`) |

**Yayınla token'ı (`PUBLISH_GITHUB_TOKEN`)**: GitHub › *Settings › Developer settings › Fine-grained tokens › Generate new token*. *Repository access*: yalnızca bu repo. İzin, seçilen yola göre:

| `PUBLISH_GITHUB_EVENT` (function secret) | Gereken izin | Not |
|---|---|---|
| `repository_dispatch` (varsayılan, karar) | *Contents: Read and write* | GitHub'da dispatch'e özel izin yok; bu izin repoya yazmayı da kapsar. `main` için branch koruması (PR zorunlu, bypass kapalı) ve environment'ta *Deployment branches: main* şart |
| `workflow_dispatch` | *Actions: Read and write* | Daha dar: koda yazamaz; workflow'ları çalıştırabilir/iptal edebilir, artifact silebilir |

Token müşterinin Supabase projesinde secret olarak durur; proje sahibi okuyabilir. Son kullanma tarihi verin (en fazla 1 yıl) ve takvime yenileme notu düşün.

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
| `provision:cloudflare` "eksik yetki" (çıkış 2) | Provizyon token'ında listelenen yetki yok ya da zone/hesap kapsamı yanlış | Token'ı düzenleyip yetkiyi ekle (1. adımdaki tablo), tekrar çalıştır |
| `provision:cloudflare` "DNS çakışması" (çıkış 3) | Host'ta başka kayıt var (ör. eski sitenin A kaydı) | Kaydı Cloudflare › DNS'ten sil, tekrar çalıştır; script mevcut kayıtları değiştirmez |
| Custom domain "Verifying" / SSL yok | Sertifika bekleniyor ya da CAA kaydı engelliyor | 15–30 dk bekle; CAA kaydı varsa Let's Encrypt ve Google Trust Services'e izin ver |
| Davet e-postası gelmiyor, "Email address not authorized" | Özel SMTP açık değil | 3. adımdaki SMTP ayarı |
| "Email rate limit exceeded" | Saatlik e-posta sınırı | *Authentication › Rate Limits*'ten artır ya da daveti bölerek gönder |
| Davet bağlantısı yanlış adrese gidiyor | Site URL ya da yönlendirme adresi eksik | 3. adımdaki URL ayarları |
| `db push` "remote migration versions not found locally" | Uzakta repoda olmayan migration var | `npx supabase migration list` ile karşılaştır; repoya uydur, uzak şemayı elle değiştirme |
| Supabase projesi "Paused" | 7 gün düşük aktivite | Dashboard'dan *Restore*; keep-alive workflow'unun çalıştığını kontrol et |
| Menüde "giriş başarısız" sürekli | Soyad ya da son 4 hane uyuşmuyor, ya da kilit | Admin'de çalışan kaydını ve giriş deneme ayarlarını kontrol et |
