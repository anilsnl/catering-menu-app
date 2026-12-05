# Tenant kurulumu

Yeni bir catering müşterisini sıfırdan canlıya almanın rehberi. Her adımda **kim** yapar yazılı:

- **Müşteri**: catering firmasının hesap sahibi. Hesaplar ve faturalar onda kalır.
- **Geliştirici**: kurulumu yapan kişi.

Kurulum ve güncelleme script'lerle yapılır: Supabase (#31, `pnpm provision:supabase`), Cloudflare (#30, `pnpm provision:cloudflare`), deploy (#32, GitHub Actions `Tenant deploy`). "[Script]" yazan adımlarda elle iş yalnızca token ve secret girmektir.

## Özet

| # | Adım | Kim | Süre |
|---|---|---|---|
| 1 | Hesap hazırlama kontrol listesi | Müşteri | 1 gün (bekleme dahil) |
| 2 | Tenant tanımı (`tenant.json`, marka dosyaları) | Geliştirici | 20 dk |
| 3 | Supabase: şema, fonksiyonlar, secret'lar, Auth, ilk yönetici [Script] | Geliştirici | 10 dk |
| 4 | Cloudflare: Pages projeleri, alan adları [Script] | Geliştirici | 5 dk + DNS/SSL bekleme |
| 5 | GitHub Environment, ilk deploy ve yedek [Script] | Geliştirici | 15 dk |
| 6 | İlk yönetici ve veri | Geliştirici + müşteri | 1–2 saat |
| 7 | Doğrulama | Geliştirici | 15 dk |

### Elle kalanlar (script'lerin yapamadıkları)

1. Alan adının Cloudflare'e eklenmesi ve nameserver değişikliği (müşteri, 1. adım).
2. Token'ların oluşturulması: Cloudflare provizyon ve deploy token'ları (müşteri, 1. adım), Supabase erişim token'ı, GitHub "Yayınla" token'ı (geliştirici, 5. adım).
3. Supabase projesinin açılması, geliştiricinin üyeliği, SMTP ve e-posta hız sınırı (müşteri ve geliştirici, 1. ve 3. adım).
4. `tenant.json`: `cloudflare.accountId`, `cloudflare.zoneName`, `supabase.*` (geliştirici, 2. adım).
5. GitHub Environment `tenant-<slug>`: secret'ların girilmesi ve koruma kuralı (geliştirici, 5. adım).
6. SSL'in gelmesini beklemek ve 7. adımdaki doğrulama.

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
- [ ] Logo: SVG tercih, açık ve koyu zemin için iki sürüm. Favicon (en az 512 px kare PNG). Marka vurgu rengi. Uygulama ikonu (kare SVG; ana ekran için PNG'leri geliştirici üretir).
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

PWA icons (`brand.appIcons`, #24) are rendered from `app-icon.svg` and `app-icon-maskable.svg`:

```bash
cd tenants/<slug>/assets
# app-icon.svg: icon with rounded corners; app-icon-maskable.svg: the same drawing on a full-bleed square,
# symbol inside the central 80% circle (Android applies the mask itself)
rsvg-convert -w 192 -h 192 app-icon.svg -o app-icon-192.png
rsvg-convert -w 512 -h 512 app-icon.svg -o app-icon-512.png
rsvg-convert -w 512 -h 512 app-icon-maskable.svg -o app-icon-maskable-512.png
# iOS: 180 px, square and opaque (iOS rounds the corners itself and renders transparent pixels black)
rsvg-convert -w 180 -h 180 -b "<background color>" app-icon-maskable.svg -o apple-touch-icon.png
```

The build and `pnpm tenant:validate` check the sizes.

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

Yeni tenant `.github/workflows/deploy-tenant.yml › on.workflow_dispatch.inputs.tenant.options` listesine de eklenir (eksikse `pnpm test` düşer).

Publishable key gizli değildir, `tenant.json`'da durur; şema `sb_secret_…` ya da `service_role` JWT'yi reddeder. Service role key ve veritabanı şifresi **asla** repoya girmez.

## 3. Supabase [Geliştirici] [Script]

**Önce Dashboard'da elle** (ilk yönetici davetinin ulaşması için; ekran adları Supabase arayüzü değiştikçe kayabilir):

| Ayar | Yer | Değer |
|---|---|---|
| SMTP | *Authentication › Emails › SMTP Settings* | Müşterinin servisinden; gönderen adı tenant adı |
| E-posta hız sınırı | *Authentication › Rate Limits* | Özel SMTP açılınca saatte 30; toplu davet öncesi gerekirse artır |

**Sonra script** (Supabase CLI 3.5.0'ı `npx` ile kendisi çalıştırır; kurulu CLI için `SUPABASE_BIN=supabase`):

```bash
read -rs SUPABASE_ACCESS_TOKEN && export SUPABASE_ACCESS_TOKEN   # Supabase › Account › Access Tokens
read -rs SUPABASE_DB_PASSWORD && export SUPABASE_DB_PASSWORD     # 1. adımdaki veritabanı şifresi
read -rs PUBLISH_GITHUB_TOKEN && export PUBLISH_GITHUB_TOKEN     # 5. adımdaki Yayınla token'ı (hazırsa)
pnpm provision:supabase <slug> --dry-run                         # plan: hiçbir şey yazılmaz, CLI çağrılmaz
pnpm provision:supabase <slug> --admin-email=<e-posta> --admin-name="<Ad Soyad>"
unset SUPABASE_ACCESS_TOKEN SUPABASE_DB_PASSWORD PUBLISH_GITHUB_TOKEN
```

Script (`infra/scripts/provision-supabase.ts`) sırayla:

| Adım (`--steps`) | Ne yapar |
|---|---|
| `migrations` | Uzak migration geçmişini repoyla karşılaştırır; yalnızca bekleyenleri `supabase link` + `db push --remote` ile uygular. Bekleyen yoksa CLI çağrılmaz. Uzakta repoda olmayan sürüm varsa hiçbir şey yapmadan durur (çıkış 3) |
| `storage` | Migration'daki bucket'ların (`dishes`, `packages`, `landing`, `brand`, `firm-logos`) var ve herkese açık olduğunu doğrular; politikalar migration'la gelir |
| `auth` | Site URL `https://admin.<root>`, izinli yönlendirme `https://admin.<root>/**` (mevcutlar korunur), kayıt kapalı, anonim giriş kapalı, minimum şifre 10, davet ve şifre sıfırlama şablonları (`supabase/templates/`) ve tenant adıyla konu satırları (`subjects.json`, tenant'ın varsayılan dilinde). Yalnızca farklı alanlar yazılır |
| `secrets` | Function secret'ları: `ADMIN_URL`, `TENANT_NAME`, `TENANT_SLUG`, `DEFAULT_LOCALE`, `LOCALES` (tenant.json'dan); `PUBLISH_GITHUB_TOKEN` + `PUBLISH_GITHUB_REPO` (ortam değişkeni, `GITHUB_REPOSITORY` ya da `git remote`); isteğe bağlı `PUBLISH_GITHUB_EVENT`, `LANDING_DEPLOY_HOOK_URL`. Özetle karşılaştırılır, yalnızca değişen yazılır; değerler log'a yazılmaz |
| `functions` | `supabase/functions/*` deploy (`--use-api`, Docker gerekmez); her çalıştırmada |
| `admin` | Hiç catering yöneticisi yoksa `--admin-email`'i davet eder ve profilini yazar; varsa atlar |

- Secret'lar yalnızca ortam değişkeninden okunur, CLI'ya ortamla geçer; çıktının her satırı maskelenir. Servis anahtarı gerekirse Management API'den okunur, log'a yazılmaz.
- İkinci çalıştırma yalnızca yeni migration'ları uygular; secret, Auth ve yönetici tarafında değişiklik yoksa yazmaz.
- Tek adım: `pnpm provision:supabase <slug> --steps=secrets` (ör. Yayınla token'ı sonradan geldiğinde).

Kontrol:

```bash
npx supabase@3.5.0 migration list --remote   # yerel ve uzak sürümler aynı olmalı (önce supabase link <ref>)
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

Landing "Yayınla" yolu: Direct Upload projelerinde Cloudflare deploy hook'u yok; "Yayınla" GitHub `workflow_dispatch` ile `deploy-tenant` workflow'unu yalnızca landing için (`targets=landing`) çalıştırır (karar: `open-questions.md` 15). Token ve secret'lar 5. adımda.

İlk deploy 5. adımda, `Tenant deploy` workflow'uyla.

## 5. GitHub Environment, ilk deploy ve yedek [Geliştirici] [Script]

*Settings › Environments › New environment* › `tenant-<slug>`:

- *Deployment branches and tags*: **Selected branches → `main`**. Başka daldaki kod bu secret'lara ulaşamaz.
- *Required reviewers* isteğe bağlı: açılırsa her deploy, landing "Yayınla" dahil, onay bekler.
- Secret'lar **yalnızca** environment'ta; repo düzeyinde secret tanımlanmaz (her tenant'ın işi yalnızca kendi environment'ını görür).

| Tür | Ad | Değer |
|---|---|---|
| Secret | `SUPABASE_DB_URL` | *Project Settings › Database › Connection string › Session pooler*, şifre dahil (yedek) |
| Secret | `SUPABASE_ACCESS_TOKEN` | Supabase hesap token'ı (#31, #32). Token hesabın bütün organizasyonlarına erişir: süreli oluşturun, yalnızca bu environment'ta tutun |
| Secret | `SUPABASE_DB_PASSWORD` | `db push` için (#31, #32) |
| Secret | `CLOUDFLARE_API_TOKEN` | 1. adımdaki **deploy** token'ı (yalnızca Pages Edit; #32) |
| Secret | `PUBLISH_GITHUB_TOKEN` | Landing "Yayınla" için GitHub token'ı (aşağıda); deploy sırasında Supabase function secret'ına yazılır |
| Secret | `LANDING_DEPLOY_HOOK_URL` | İsteğe bağlı; yalnızca Git'e bağlı Pages projesi kullanılırsa |
| Variable | `PUBLISH_GITHUB_EVENT` | İsteğe bağlı; boşsa `workflow_dispatch` (karar, #95). `repository_dispatch` yalnızca token *Contents: write* ile oluşturulduysa |
| Variable | `BACKUP_AGE_RECIPIENT` | age açık anahtarı (`docs/runbooks/yedek-geri-yukleme.md`) |

**Yayınla token'ı (`PUBLISH_GITHUB_TOKEN`)**: GitHub › *Settings › Developer settings › Fine-grained tokens › Generate new token*. *Repository access*: yalnızca bu repo. İzin, seçilen yola göre:

| `PUBLISH_GITHUB_EVENT` (function secret) | Gereken izin | Not |
|---|---|---|
| `workflow_dispatch` (varsayılan, karar #95) | *Actions: Read and write* | Koda yazamaz. Sızarsa workflow çalıştırılabilir/iptal edilebilir ve artifact (yedekler dahil) silinebilir; bu yüzden süreli oluşturulur ve yedekler ayrıca saklanır (`docs/runbooks/yedek-geri-yukleme.md`). Environment'ta *Deployment branches: main* |
| `repository_dispatch` (isteğe bağlı) | *Contents: Read and write* | GitHub'da dispatch'e özel izin yok; bu izin repoya yazmayı da kapsar. Seçilirse `main` için branch koruması (PR zorunlu, bypass kapalı) şart |

Token müşterinin Supabase projesinde secret olarak durur; proje sahibi okuyabilir. Son kullanma tarihi verin (en fazla 1 yıl) ve takvime yenileme notu düşün.

**İlk deploy**: *Actions › Tenant deploy › Run workflow* › tenant `<slug>`, hedefler varsayılan (hepsi). Önce **dry run** açık: plan, bekleyen migration'lar ve değişecek secret/Auth alanları listelenir, üç site build edilir, hiçbir yere yazılmaz. Sonra dry run kapalı. Özet sayfasında sürüm (git sha), iş sonuçları ve adresler görünür.

Keep-alive ve yedek `backup.yml` ile tüm `tenants/*` için otomatik başlar. İlk çalıştırmayı elle tetikle: *Actions › Yedekleme ve keep-alive › Run workflow*. Yedek artifact'ının oluştuğunu ve şifreli (`.age`) olduğunu kontrol et.

## 6. İlk yönetici ve veri [Geliştirici + Müşteri]

İlk catering yöneticisi 3. adımda davet edilir (`--admin-email`, `--admin-name`). Sonradan: `pnpm provision:supabase <slug> --steps=admin --admin-email=… --admin-name="…"` (yalnızca hiç catering yöneticisi yoksa davet eder; sonrakiler panelden, Yöneticiler ekranı).

Sonra admin panelinden: yemekler ve fotoğraflar, paketler, firmalar (teslim ve kapanış saatleri), firma yetkili davetleri, çalışan Excel'leri, ilk haftanın menüsü. Ayarlar ekranında KVKK bağlantısı girilir. Firma QR afişleri yazdırılır.

## 7. Doğrulama [Geliştirici]

- [ ] `https://<root>`, `https://admin.<root>`, `https://menu.<root>` HTTPS ile açılıyor.
- [ ] Davet e-postası müşterinin adresine ulaştı, şifre belirlenip giriş yapıldı.
- [ ] Bir test çalışanı QR ile giriş yaptı, seçim kaydetti; kapanıştan sonra değiştiremedi.
- [ ] Menü giriş ekranında KVKK bağlantısı görünüyor.
- [ ] Günlük döküm ve etiket PDF'i alındı.
- [ ] Yedek workflow'u yeşil; keep-alive yeşil.
- [ ] Supabase *Advisors* ekranında güvenlik uyarısı yok.

## 8. Güncelleme [Script]

*Actions › Tenant deploy › Run workflow* (yalnızca `main`; başka dalda yalnızca dry run):

| Girdi | Değer |
|---|---|
| `tenant` | `tenants/` altındaki tenant |
| `targets` | `db`, `functions`, `landing`, `admin`, `menu` (virgülle; varsayılan hepsi) |
| `dry_run` | Planla ve build et, hiçbir yere yazma |

Sıra: plan ve `tenant.json` şeması → `db` (yalnızca bekleyen migration'lar, bucket kontrolü, Auth) → `functions` (secret'lar, deploy) → build (`TENANT=<slug>`, `check:bundle`) → Cloudflare Pages deploy (wrangler) → özet. Bir adım başarısızsa sonrakiler çalışmaz: başarısız migration'da site deploy'u yapılmaz. Seçilmeyen hedefe dokunulmaz.

Landing "Yayınla": admin'deki düğme `publish-landing` fonksiyonu üzerinden `deploy-tenant` workflow'unu `targets=landing` ile tetikler (`workflow_dispatch`); workflow yalnızca landing'i build edip deploy eder.

## Sorun giderme

| Belirti | Neden | Çözüm |
|---|---|---|
| Cloudflare'de alan adı "Pending" | Nameserver'lar henüz yayılmadı | 24 saate kadar sürebilir; `dig NS <root>` Cloudflare nameserver'larını gösterince tamam |
| `provision:cloudflare` "eksik yetki" (çıkış 2) | Provizyon token'ında listelenen yetki yok ya da zone/hesap kapsamı yanlış | Token'ı düzenleyip yetkiyi ekle (1. adımdaki tablo), tekrar çalıştır |
| `provision:cloudflare` "DNS çakışması" (çıkış 3) | Host'ta başka kayıt var (ör. eski sitenin A kaydı) | Kaydı Cloudflare › DNS'ten sil, tekrar çalıştır; script mevcut kayıtları değiştirmez |
| Custom domain "Verifying" / SSL yok | Sertifika bekleniyor ya da CAA kaydı engelliyor | 15–30 dk bekle; CAA kaydı varsa Let's Encrypt ve Google Trust Services'e izin ver |
| Davet e-postası gelmiyor, "Email address not authorized" | Özel SMTP açık değil | 3. adımdaki SMTP ayarı |
| "Email rate limit exceeded" | Saatlik e-posta sınırı | *Authentication › Rate Limits*'ten artır ya da daveti bölerek gönder |
| Davet bağlantısı yanlış adrese gidiyor | Site URL ya da yönlendirme adresi eksik | `pnpm provision:supabase <slug> --steps=auth` |
| `provision:supabase` "Uzakta repoda olmayan migration var" (çıkış 3) | Uzak veritabanına repoda olmayan bir migration uygulanmış (ör. dashboard ya da MCP ile) | Sürümü repodaki dosyayla eşle (`supabase migration repair`); uzak şemayı elle değiştirme |
| `provision:supabase` "yetkisi yok" (çıkış 2) | Token'ın organizasyondaki rolü yetmiyor (Auth ayarları ve API anahtarları Owner/Administrator isteyebilir) | Müşteriden rol yükseltmesi ya da adımı Dashboard'dan elle yap |
| `db push` "remote migration versions not found locally" | Uzakta repoda olmayan migration var | `npx supabase migration list` ile karşılaştır; repoya uydur, uzak şemayı elle değiştirme |
| `Tenant deploy` plan adımında "cloudflare.accountId geçerli değil" | `tenant.json`'da hesap ID'si yok | 2. adım; site hedefleri olmadan (`db,functions`) çalışır |
| `Tenant deploy` "Deploy yalnızca main dalından" | Workflow başka dalda çalıştırıldı | `main`'den çalıştır ya da dry run kullan |
| `Tenant deploy` işi environment'ta bekliyor | Environment'ta *Required reviewers* açık | Onayla ya da kuralı kaldır (Yayınla da bekler) |
| Supabase projesi "Paused" | 7 gün düşük aktivite | Dashboard'dan *Restore*; keep-alive workflow'unun çalıştığını kontrol et |
| Menüde "giriş başarısız" sürekli | Soyad ya da son 4 hane uyuşmuyor, ya da kilit | Admin'de çalışan kaydını ve giriş deneme ayarlarını kontrol et |
