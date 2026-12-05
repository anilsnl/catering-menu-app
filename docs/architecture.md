# Mimari

## Dağıtım modeli: tenant başına tek kurulum

Bu bir SaaS değil. Her müşteri kendi kurulumunu alır:

- **Supabase projesi** müşterinin hesabında. Müşteri, geliştiriciye üyelik ve erişim token'ı verir.
- **Cloudflare hesabı ve alan adı** müşterinin. Geliştiriciye kapsamı daraltılmış bir API token'ı verilir.
- **Kod** bu repoda ortak. Müşteriye özel ayarlar `tenants/<slug>/tenant.json` içinde. Gizli bilgiler GitHub'da tenant başına ayrı **Environment** (`tenant-<slug>`) secret'larında tutulur.

```
GitHub Actions › Tenant deploy (workflow_dispatch: tenant, targets, dry_run; "Yayınla" da bunu targets=landing ile çağırır | repository_dispatch: publish-landing, isteğe bağlı)
   plan (girdi + tenant.json doğrulama, secret yok)
   │  Environment: tenant-<slug>  (SUPABASE_*, CLOUDFLARE_API_TOKEN, PUBLISH_GITHUB_TOKEN)
   ├─► db: bekleyen migration'lar, bucket kontrolü, Auth      → müşterinin Supabase projesi
   ├─► functions: secret'lar + deploy                          → müşterinin Supabase projesi
   ├─► build (TENANT=<slug>, secret yok) → wrangler pages deploy → müşterinin Cloudflare Pages projeleri
   │                                                             domain.com · admin.domain.com · menu.domain.com
   └─► özet: sürüm (git sha), iş sonuçları, adresler
```

`.github/workflows/deploy-tenant.yml` (#32): bir iş başarısızsa sonrakiler çalışmaz (başarısız migration'da site deploy'u yok); secret'lar yalnızca environment'lı işlerde ve yalnızca kullanan adımın `env`'inde; aksiyonlar commit SHA'sına, Supabase CLI ve wrangler sürüme sabit; `permissions` iş başına en dar; girdiler betiğe değil `env`'e yazılır ve `infra/scripts/deploy-plan.ts` ile doğrulanır; deploy yalnızca `main`'den. Kurulum script'leri: `infra/scripts/provision-*.ts` (aşağıda).

All workflows (`ci.yml`, `backup.yml`, `deploy-tenant.yml`) follow the same supply-chain rules (#146), enforced by
`infra/scripts/lib/workflows.test.ts`: actions pinned to a full commit SHA with a `# vX.Y.Z` comment and kept current by
Dependabot (`.github/dependabot.yml`, weekly, 7-day cooldown, also npm); `persist-credentials: false` on every
checkout; `permissions: {}` at workflow level and the narrowest set per job; secrets reach steps only through `env`; no
shared cache (`actions/cache`, `setup-node` `cache:`) in a job that can read secrets; the backup hands the database
password to the Supabase CLI through `PGPASSWORD` (masked), never on a command line.

## Alan adları

| Host | Pages projesi | Not |
|---|---|---|
| `domain.com` (+ `www` → 301 kök) | `<slug>-landing` | Statik; içerik admin'den "Yayınla" ile yeniden build edilir (GitHub `workflow_dispatch` → `deploy-tenant`, yalnızca landing; token *Actions: write*, #95) |
| `admin.domain.com` | `<slug>-admin` | SPA (`/* /index.html 200`) |
| `menu.domain.com` | `<slug>-menu` | SPA; `/:firmSlug` QR'ın gösterdiği adres |

Alt alan adı önekleri `tenant.json` içinden değiştirilebilir; varsayılanlar `admin` ve `menu`.

Supabase tarafı `infra/scripts/provision-supabase.ts` (#31): bekleyen migration'lar (uzak geçmişle karşılaştırma, `db push --remote`), bucket doğrulaması, Auth ayarları (site URL, yönlendirmeler, kayıt kapalı, şifre ≥ 10, tenant adı ve diliyle şablonlar), function secret'ları (özetle karşılaştırma), Edge Function deploy'u, ilk catering yöneticisi. Cloudflare tarafı `infra/scripts/provision-cloudflare.ts` (#30): Pages projeleri (direct upload), custom domain'ler, proxied CNAME'ler, `www` için proxied A + Single Redirect kuralı, zone ayarları (Always Use HTTPS, min TLS 1.2, HSTS). Idempotent; çakışan DNS kaydında hiçbir şey yapmadan durur; token'da eksik yetkiyi adıyla söyler. Direct Upload projelerinde deploy hook olmadığı için "Yayınla" GitHub üzerinden gider (open-questions 15).

## Roller

| Rol | Nerede | Yetki |
|---|---|---|
| `catering_admin` | admin | Her şey: menü, yemekler, paketler, firmalar, çalışanlar, raporlar, landing içeriği |
| `firm_admin` | admin (kısıtlı görünüm, kendi e-posta + şifre kullanıcısı) | Yalnızca yetkili olduğu firmaların (bir ya da birkaç) çalışanları (kontenjan kadar) ve mutabakat raporu |
| `employee` | menu | Kendi firmasının paketindeki bu haftanın menüsünden, her gün kendi kapanış saatine kadar seçim yapar |

Yetkiler ön yüzde menü gizleyerek değil, **RLS politikaları ve Postgres fonksiyonlarıyla** veritabanında uygulanır.

### Uygulama (#6)

- Rol `profiles.role`'de, firma bağı `firm_admins`'te. Yardımcılar API'ye açık olmayan `app` şemasında: `app.is_catering_admin()`, `app.firm_ids()` (security definer). Politikalarda `(select …)` ile çağrılır, sorgu başına bir kez hesaplanır.
- İşlem başına tek politika. Yazma yalnızca catering admin'e açık; tek istisna `employees`: firma yetkilisi kendi firmasında ekler ve günceller (çıkarma = pasife alma), başka firmaya taşıyamaz, silemez.
- Firma yetkilisi kendi firmasını, kendi profilini ve kendi firmasının seçimlerini okur (mutabakat raporları security invoker olduğu için bu okuma gerekir). Kategoriler, servis günleri ve tenant ayarları her oturum açmış kullanıcıya okunur.
- `anon` hiçbir tabloyu okuyamaz. Landing yalnızca `landing_content()` RPC'sini kullanır (yayınlanacak alanlar; müşteri logoları yalnızca `show_client_logos` açıksa).
- Kullanıcılar yalnızca davetle oluşur (kayıt kapalı). Davet: Edge Function `invite-user` (yalnızca catering admin); ilk admin: `infra/scripts/provision-supabase.ts --steps=admin` (#31; elle alternatif `invite-admin.mjs`). E-posta şablonları `supabase/templates/`, tenant adı ve dili `user_metadata`'dan.
- Testler: `supabase/tests/database/rls.test.sql` (anon, profilsiz kullanıcı, firma yetkilisi, catering admin).

### Yönetici yönetimi (#70)

Catering firmasının birden fazla yöneticisi, her firmanın birden fazla yetkilisi olabilir; bir kişi birden fazla firmada yetkilidir. `firm_admins` çoktan çoğa; RLS ve RPC'ler zaten `app.firm_ids()` dizisiyle çalıştığı için çoklu firma ek kural istemez.

- `profiles` ve `firm_admins`'e API'den doğrudan yazılmaz (yetki geri alındı). Yazma yolları:
  - `grant_admin(email, rol, firma?, ad?)`: hesabı olan kişiyi ekler. Firma yetkilisini başka firmaya bağlar (`linked`), yetkisi kaldırılmış hesabı yeniden açar (`restored`). Hesap yoksa `invite_required` döner; istemci `invite-user`'ı çağırır. Var olan hesap için davet e-postası gitmez.
  - `revoke_firm_admin(kişi, firma)`: tek firma bağını kaldırır; kişinin profili durur.
  - `remove_admin(kişi)`: profil ve tüm firma bağları silinir. Auth hesabı kalır ama hiçbir veriyi göremez; aynı e-posta `grant_admin` ile yeniden açılır.
  - `register_invited_admin(...)`: yalnızca `service_role`; `invite-user` yeni kullanıcının profilini ve bağını tek işlemde yazar, daveti yapanı kayda geçirir.
  - `admin_users()`: liste (e-posta, firmalar, son giriş, `pending` = henüz hiç giriş yapmadı).
  - Hepsi yalnızca catering yöneticisi (42501); firma yetkilisi başka yetkili ekleyemez (open-questions #18).
- Korumalar trigger'da, her yoldan geçerli (auth.users silinmesi dahil): son catering yöneticisi silinemez ya da rolü düşürülemez (`last_catering_admin`, danışma kilidiyle eşzamanlı silmeye karşı); kişi kendini kaldıramaz (`self`); firma bağı yalnızca `firm_admin` profiline kurulur (`not_firm_admin`).
- Rol tek değer: catering yöneticisi zaten bütün firmaları gördüğü için firma bağı almaz (`is_catering_admin`). Firma yetkilisini catering yöneticisi yapmak için önce `remove_admin`, sonra `grant_admin` (`role_conflict`).
- Kayıt: her ekleme, çıkarma ve rol değişikliği `settings_audit`'e yazılır (`table_name` = `profiles` | `firm_admins`, `row_key` = kişi, `actor` = yapan). Service role yolunda yapan `app.actor` ile verilir.
- Kaldırılan yetkili bir sonraki istekte yetkisizdir: RLS profili ve bağları her istekte okur, oturumu sonlandırmak gerekmez.
- Testler: `supabase/tests/database/admin_management.test.sql`.

## Admin kabuğu (#11)

- Rota tablosu `apps/admin/src/navigation.ts`: yol, sözlük anahtarı, renk, roller. Kenar menü, rol ana sayfası ve rota koruması buradan türetilir.
- Rol `profiles.role`'den okunur; firma yetkilisinin firmaları `firms`'ten (RLS yalnızca kendi satırlarını verir). Profili olmayan hesap panele giremez.
- Auth state (#158, `apps/admin/src/auth/state.ts`): a failed profile or firms request (network, 5xx) is `status: "error"`, never `signedOut`; the session is still valid. The shell, the sign-in page and "/" show a retry screen (`AuthErrorScreen`: retry and sign out) in place, keeping the address. The error is not cached: retry, `SIGNED_IN` (also a sign-in in another tab) and `USER_UPDATED` request a fresh load and show "loading" until it settles; a failed background reload keeps a good state of the same user. Signing out forgets the loaded profile. The set-password page needs only the session, so it keeps the form when only the profile failed.
- Error boundaries (#158, `apps/admin/src/errors/`): each feature page sits in a route-level boundary inside its `Suspense` (`App.tsx`). A render error replaces only the page with the section title and the "error + retry" card; the shell stays usable, and navigating to another address clears the error. An app-level boundary (`main.tsx`) catches the rest (shell, sign-in screens) and offers a page reload. Stale lazy chunks after a deploy are still reloaded by `reloadOnStaleChunk()` in production.
- Rol dışı bölüm: sayfa bileşeni hiç bağlanmadan 403 çizilir, veri isteği gitmez. Bu yalnızca deneyimdir; yetki RLS'dedir.
- Davet ve şifre sıfırlama bağlantıları `/auth/set-password`'e döner. Şifre en az 10 karakter: arayüz ve Supabase Auth `minimum_password_length` (yerelde `supabase/config.jsonc`, uzakta Dashboard › Authentication).
- "Şifremi unuttum" hesabın var olup olmadığını söylemez.
- Telefon genişliğinde kenar menü yerine üst çubuk ve alttan açılan menü.
- Rotada `linkedRoles`: menüde görünmeden açılabilen roller (catering yöneticisi → `/mutabakat`, #26).
- Birden fazla firması olan firma yetkilisi (#70): kenar menüde (telefonda menü sayfasında) firma seçici; tek firması olana gösterilmez. Seçim adreste `?firma=<id>`; bölüm bağlantıları seçimi taşır, yoksa ya da geçersiz/yetkisizse adres ilk firmaya düzeltilir. Ekranlar seçili firmayı `useSelectedFirm()` (`apps/admin/src/layout/useSelectedFirm.ts`) ile okur. Yetki yine RLS'de.
- Firma yetkilisinin bölümleri: Çalışanlarım, Günlük mutabakat, QR afişi (#77; firma logosu da burada, #23).
- Yöneticiler (`/yoneticiler`, #70, yalnızca catering yöneticisi): ekleme önce `grant_admin`; `invite_required` ise `invite-user`; davet 409 `user_exists` dönerse `grant_admin` bir kez daha. `?firma=<id>` firma yetkililerini süzer (firma detayı #15 buraya bu filtreyle bağlanacak). Hata ipuçları `admin.admins.errors.<hint>` metnine eşlenir. Veri kuralları: › Yönetici yönetimi (#72).
- Çalışanlar (`/calisanlar`, #16, catering yöneticisi) ve Çalışanlarım (`/calisanlarim`, #25, firma yetkilisi): aynı ekran (`features/employees/EmployeesScreen.tsx`), bir seferde tek firma. Catering yöneticisinde firma seçici başlıkta (`?firma=<id>`; firma detayı #15 buraya bu bağlantıyla gelebilir), yetkilide kabuktaki seçici (`useSelectedFirm`). Liste, kontenjan halkası, çakışma bandı (`employee_login_conflicts`, "Düzelt" düzenlemeyi açar), son seçim (`employee_last_selection`), ekle/düzenle (ad, soyad, **son 4 hane**; tam telefon alanı yok), pasife al (onaylı) / aktif et; KVKK anonimleştirme yalnızca catering yöneticisinde. Kontenjan doluysa "Ekle" `aria-disabled` ve nedeni yazılı; sunucu `quota_exceeded` ile reddeder, arayüz anlaşılır mesaj gösterip kontenjanı yeniden okur. Excel: › Excel (#17).
- **Tüm firmalar araması (#101, open-questions 27):** `search_employees(sorgu, sınır=50, atla=0)` firmalar arası ad/soyad araması; sonuçta firma adı. Eşleşme `normalize_name` ile (Türkçe harf ve büyük/küçük harf duyarsız) başından: soyad, ad, "ad soyad", "soyad ad"; en az 2 karakter, LIKE joker karakterleri metin, anonimleştirilmiş çalışan yok, sınır en çok 100. Yetki kapsamı RLS ile aynı ve açıkça uygulanır (security definer: RLS altında LIKE indekse inmiyordu; 20 bin çalışanda ~10 ms, eskisi ~550 ms). İndeksler: `last_name_key` ve `normalize_name(first_name)` üzerinde `text_pattern_ops`.
- **All firms screen (#101):** the catering admin's firm picker has an "All firms" option (`?firma=tumu`, `features/employees/AllFirmsSearch.tsx`). It swaps the per-firm list for a server-side search: the query is sent after a 300 ms typing pause and from 2 normalized characters (hint under the field), kept in the URL (`&ara=`), 50 rows per request with "Load more" (`p_offset`), and loading, empty and error (retry) states. No firm's full list is downloaded in this mode. `Page.tsx` renders the header and the firm picker once and swaps only the content below, so the picker keeps focus when it changes the mode (WCAG 3.2.2); the change is announced in a status region. Coming back to the results (Back, reload) focuses the results heading; a "Load more" page focuses its first row unless the user has moved on. A result shows the firm name and links to `?firma=<firm>&calisan=<employee>`: the firm's list opens filtered to that employee with the edit panel open, and the one-shot `calisan` parameter is then dropped. If the employee is no longer in that firm, the list opens with a message instead. The firm admin's "My employees" screen has no such mode.

### Ortak yardımcılar (#73)

Birden fazla ekranın kullandığı kod ekran klasörlerinde değil, tek yerde:

| Ne | Nerede | Kullanan |
|---|---|---|
| Görsel yükleme (kırpma, boyutlar, biçim, anahtar, Storage) | `apps/admin/src/shared/images` | Yemekler, Paketler, firma logosu (#23); landing (#28) |
| Paket kuralı → menü uyarısı | `apps/admin/src/shared/menuRules.ts` | Haftalık menü |
| Metin kancası (`t`, `lang`, `text`, `fmt`, dil adları) | `@cma/i18n/react › useLocaleText`; admin'de tenant'a bağlı `shared/useText.ts`, menüde `menu/useText.ts` | Tüm ekranlar; ekrana özel biçimler (gün adları vb.) bunun üstüne kurulur |
| Telefon genişliği | `@cma/ui › useNarrow` / `useMediaQuery` (720 px, kabukla aynı) | Yemekler, Paketler, Yöneticiler |
| Web Storage that never throws (in-memory fallback when blocked, #166) | `@cma/config/storage › safeStorage` | Menu (session, QR token, install offer, stale-chunk reload), admin and menu locale preference |
| Render-safe image attributes (`src`, and `srcSet` + `sizes` when `sizes` is given); `{}` for a missing or invalid key, never throws (#158) | `@cma/supabase/images › safeImageProps`, `isImageKey` | Every admin and menu image rendered from a stored key; landing content validation. `imageUrl` throws and is not called while rendering |

## Menü girişi (#20)

- Adres `menu.<alan-adı>/<firma-slug>?q=<qr_token>`. QR token adresten silinir ve cihazda firma için saklanır.
- Firma adresi (slug) ilk kayıttan sonra değişmez (#99, open-questions 26): basılı QR'lar ve afişler bu adrese bağlı. `firms_slug_lock` trigger'ı reddeder (`slug_readonly`); bakım `app.bypass_slug_lock` (yalnızca postgres/service_role). Firma adı değişse de adres aynı kalır.
- Girişten önce `firm_login_info(slug, qr)`: firma adı, logo, aydınlatma metni bağlantısı. Yalnızca https bağlantı gösterilir.
- Menü uygulaması supabase-js kullanmaz. `@cma/supabase/rpc` ile `fetch` → `/rest/v1/rpc/*`. Publishable key yalnızca `apikey` başlığında gider, çerez gönderilmez.
- Oturum token'ı: "beni hatırla" açıksa `localStorage`, değilse `sessionStorage`. Çıkış sunucuda oturumu siler.
- Blocked storage (#166): with "Block all cookies" (Safari, Chrome) or a managed-device policy, reading `localStorage`/`sessionStorage` throws. Every storage access goes through `@cma/config/storage › safeStorage("local" | "session")`, which falls back to memory for the page's lifetime. Sign-in and selections still work. "Remember me" is disabled and sent as `false`; a note under it (also the submit button's description) says that closing or reloading the page loses the sign-in and how to allow site data. After a reload the firm must be verified again (QR or firm code, with a variant text saying why). The install offer is not shown (nothing could be remembered), and a stale chunk after a release offers the reload through the update notice instead of reloading by itself (the "reload once" guard cannot persist).
- No QR token on the device (first launch of an iOS home screen app, cleared storage): the page asks for the firm code instead of calling `firm_login_info`; an invalid token shows the firm code form under the error. The token resolved from the code is stored and never put into the address (#24, › PWA).
- Hata mesajı tek: yanlış soyad, yanlış hane, pasif çalışan ve çakışma ayırt edilmez (ADR 0003). Kilitte `retry_after`'dan geri sayım.
- İlk yük JS bütçesi: menü 120 KB, admin 200 KB gzip (`pnpm check:budget`, CI).

### Co-branding (#23)

- Catering ana markadır: giriş ekranlarının hepsinde (`components/MenuLayout.tsx`) ve seçim ekranının başlığında logo. Menü koyu zeminli: `brand.logoDark` olduğu gibi; yalnızca `brand.logo` (açık zemin sürümü) varsa açık kapsülde; logo yoksa tenant adı. Kural `apps/menu/src/coBranding.ts › cateringMark`.
- Abone firma küçük "<Firma> için" rozetinde (`components/Brand.tsx › FirmBadge`): logo varsa logo + ad, yoksa ya da yüklenemezse yalnızca ad. Girişte onay işaretiyle (QR bu firmanın), seçim ekranında işaretsiz. Logo `firm_login_info` / `employee_login` dönüşündeki `logo_path`'ten; seçim ekranı oturumdaki firmayı kullanır (logo değişirse yeni girişte görünür, açık soru 32).
- Koyu zeminde okunmayan firma logosu (anahtarda `_light`, › Görseller) açık kapsülde.
- `tenant.json › features.coBranding: false` → rozet hiç render edilmez; admin'de logo bölümü ve afişteki firma logosu da gösterilmez. `features` istemciye açık (`PublicTenant`, gizli değil).
- Testler: `apps/menu/e2e/co-branding.spec.ts` (kapalı özellik build'i, paketteki anahtar çevrilerek taklit edilir), `coBranding.test.ts`.

### Firma kodu (#77)

QR okutamayan cihazlar için afişin altında elle yazılan kısa kod (`7Q4-X9M`).

- `firms.short_code`: 6 hane, Crockford base32 (0-9 ve I, L, O, U dışındaki harfler; 0/O ve 1/I/L karışmaz), büyük harf ve tiresiz saklanır, benzersiz. Eklemede sunucu üretir.
- Kod QR token'ına bağlıdır: token hangi yoldan değişirse değişsin (`rotate_firm_qr` ya da doğrudan update) trigger kodu da yeniler; eski QR ve eski kod hemen geçersizdir. Kod tek başına değiştirilemez (`short_code_readonly`).
- `rotate_firm_qr(firm)`: catering admin only (42501); returns the new token (128 bits) and the new code. Rotating the QR also ends every employee session of the firm (#144, owner decision of 2026-12-05): employees sign in again with the new poster. See "Session revocation" below.
- `firm_code_login(code)` needs no session. Input is normalized: case, hyphens, spaces and the long dash are ignored; `O` → `0`; `I`, `L`, `ı`, `İ` → `1`. It returns `{ok, slug, qr_token}`, with the same errors as `firm_login_info` (`invalid`, or `inactive` plus the firm name). The code has 30 bits, so failures are limited per IP bucket (4 × `login_max_attempts` per `login_lock_minutes`; 20 × for requests without a client IP) and tenant-wide (25 ×), answered with `locked` and `retry_after`; see Login throttling below. Failed attempts stay in `app.firm_code_attempts` (IP bucket hash) for two days, then the nightly purge counts them per day and deletes them (#143).
- Menü: açılış ekranında "Firma kodunu gir" ve `/k/<kod>`; ikisi de `/<slug>?q=<qr_token>` giriş ekranına gider. İstemci normalize'ı `@cma/supabase/firm-code` (sunucuyla aynı kural, Vitest uyumu denetler).
- Okuma yetkisi değişmedi: `firms` RLS'i firma yetkilisine yalnızca kendi firmalarının satırını (QR token ve kod dahil) verir; afiş buradan çizilir.
- Testler: `supabase/tests/database/firm_short_code.test.sql`.

## Seçim ekranı (#21, #22)

- `/<slug>/menu?gun=…&yemek=…`: haftanın açık servis günleri, kategoriler, yatay kartlar, yemek detayı (alt sayfa). `/<slug>/menu/onay?gun=…`: özet.
- Seçim penceresi: içinde bulunulan hafta, her gün kendi kapanış saatine kadar (sunucu: `validate_selection`, `not_open_yet`).
- Seçim iyimser uygulanır, sunucu reddederse geri alınır; istekler sırayla gider.
- Keeping the week current (#167, `apps/menu/src/weekRefresh.ts`): the page can stay open for days (a "remember me" tab, a restored tab, the installed app). The week is refetched when the tenant's day changes (checked every 30 s; a new day also covers Sunday → Monday), on `visibilitychange` → visible (unless the data is younger than 30 s), on `pageshow` from the back/forward cache, on `online`, after a service worker update (`sw-client › onUpdated`), and on focus when the data is older than 5 minutes. One request at a time, given up after 15 s so a stalled request cannot block later refetches; no refetch while a selection is being saved (it runs once the selection settles), and an answer requested before a selection started is discarded and requested again. A background refetch keeps the shown week, scroll and focus; a failed one keeps the old data.
- Lost answer to `employee_select` (network error): the choice stays on screen with a neutral status ("Seçimin kontrol ediliyor…") while the week is refetched. If the server saved it, nothing else happens; if not, the selection reverts and the "not saved" error is shown; if the check fails too, the screen returns to the state before the tap with an "unconfirmed" error (`menu-week-refresh` dictionary).
- Alerjenler anahtar olarak saklanır (`gluten`, `milk`, … AB'nin 14 alerjeni); etiketler sözlükte (`menu.allergens.*`).

## Selections when their basis changes (#151)

Owner decisions of 2026-12-05 (open questions 39–42, `knowledge/raw/2026-12-05-security-and-design-decisions.md`;
later answers in `knowledge/raw/2026-12-05-owner-answers-sessions-and-days.md`).
Migration `selection_basis_changes`; plan `docs/plans/2026-12-05-selection-basis-changes.md`.

- **Open and final.** A selection is *open* until its firm's cutoff for that day (`selection_deadline`). After that it
  is *final* (printed and delivered) and nothing below changes it; past days are final too.
- **Counted selection** (one rule, `app.counted_selection_keys(from, to, firm?, employee?)`, keys per package, firm,
  day, category and dish): a selection counts when, on a service day, its dish is on the *published* menu of the
  package it was chosen from, and that firm day is not recorded as missed while the week was a draft
  (`app.weekly_menu_missed_days`). `selections.package_id` records that package (`validate_selection` sets it from
  the firm, like `firm_id`); without it a package change would rewrite the firm's history. Selections whose package
  does not exist count as stored: a deleted package, or `app.legacy_package_id()` (below). Every reader uses the
  rule: `daily_portions`, `firm_participation`, `monthly_reconciliation`, `print_firms`, `print_portions`,
  `print_selections` and `employee_week › selections`; `dish_future_usage` counts by `selections.package_id`.
  `employee_week` passes the employee and `monthly_reconciliation` the firm, so they build only the keys they join.
  The rule is security invoker and must only run for a caller who can read the menu and the packages: for anyone
  else every selection would look like history and count. So `monthly_reconciliation` is security definer (its scope
  check is the gate, a null firm is rejected) because firm admins cannot read the menu, and `daily_portions`,
  `firm_participation` and `print_*` are catering admin only (42501 otherwise).
- **Final selections keep their menu.** `menu_edit_deadline(package, day)`, and so the menu item and week locks, also
  takes the cutoffs of the firms that have selections of that package that day. A firm moved to another package or
  deactivated after its cutoff keeps the day locked, so a dish cannot be removed and the week cannot be reverted or
  deleted under its final selections.
- **Rows made before #151.** The migration rebuilds `package_id` from the firm's package history in `settings_audit`
  at the time of the choice (`app.firm_package_at`, `app.backfill_selection_package`). A final row whose package's
  published menu does not list the dish (removed before #151) gets `app.legacy_package_id()`, an id no package can
  have (`packages_id_not_legacy`), so it keeps counting exactly as before; no other package is guessed. Open rows
  the triggers would already have removed are removed once (`app.remove_stale_open_selections`), with a notice where
  the employee can choose again, including rows whose package has no week for that day. The migration header holds a
  read-only query that counts these rows before applying, and the migration reports the number (`RAISE NOTICE`).
  Tests: `selection_package_backfill.test.sql`.
- **Concurrency.** `validate_selection` holds the employee and firm rows `FOR SHARE` until the choice commits, so a
  concurrent deactivation, move or package change waits and its trigger sees the choice. A choice waits while an
  Excel import holds the firm row. A firm-row writer and the firm's new choices therefore wait for each other: an Excel import (or its dry run) holds the firm row `FOR UPDATE` for its whole call, so a slow import delays that firm's menu choices rather than failing them; it is not a menu outage.
- **Per case** (after triggers, so every path behaves the same; final selections are never touched):

  | Change | Selections | Notice |
  |---|---|---|
  | Employee deactivated (also anonymized) or moved to another firm | Open ones deleted | No |
  | Firm deactivated | Open ones deleted | No |
  | Dish removed from, or moved within, a published week (also `deactivate_dish` "remove") | Open ones of that dish and day deleted; other categories of the day stay (a partial day is delivered as chosen) | Yes |
  | Published week back to draft | Kept, not counted while draft | No |
  | Week published again | Count again for dishes still on the menu, except a firm's day whose cutoff passed while the week was a draft; open ones whose dish left the menu deleted | Yes |
  | Published week deleted (no day locked) | Open ones deleted | Yes |
  | Service day closed | Kept, not counted while closed; reopening restores them (undo, #125) | No |
  | Firm's package changed | Open ones chosen under the old package deleted; final ones keep counting under it | Yes |

  A firm's day whose cutoff passed while the week was a draft is not counted after republishing: the kitchen never
  got that list (owner decision). `weekly_menus.unpublished_at` records when the week last went back to draft
  (server-owned; maintenance may set it with `app.bypass_menu_lock`). On republishing, the firm days with selections
  whose cutoff fell between `unpublished_at` and the new `published_at` (`app.cutoff_passed_while_draft`) are
  written to `app.weekly_menu_missed_days`; the decision is not recomputed later, so a cutoff or package change
  cannot bring such a day back. Deleting a week that went back to draft removes the open selections it kept, with
  a notice.
- **Day lock at the first cutoff** (owner decision): a day's open/closed state cannot change once its first cutoff
  has passed (`app.service_day_lock_time(day)`: the earlier of the tenant default cutoff and the earliest cutoff of
  an active firm or of a firm with selections that day, the moment `menu_edit_deadline` uses, across all packages).
  The lock is monotonic: before a firm's cutoff or activity changes or the firm is deleted, or the tenant's default
  cutoff or time zone changes,
  today's lock is recorded in `app.service_day_locks` if it has passed (`app.service_day_locked` checks both). The past-day trigger rejects it with
  hint `day_locked` (past days keep `past_day`); Settings › calendar and the weekly menu map it to a dictionary
  message. A default workdays change freezes today too once its first cutoff has passed
  (`app.freeze_past_service_days`). Maintenance bypass as for past days (`app.bypass_past_day`). So closing a day
  never hides selections that were already printed.
- **Notice** (`app.selection_notices`, one row per employee, day and category; not exposed to the API). The menu reads
  it from `employee_week › days[].removed_selections`: `[{ category_id, dish: { id, name_i18n }, removed_at }]`
  (`EmployeeRemovedSelection` in `@cma/supabase`). It is returned until the employee chooses again in that category
  or clears it (`employee_select` with `p_dish_id = null` dismisses it), and never after the day's cutoff. The nightly
  purge drops past days. Anonymization and firm deactivation delete the notices directly (trigger), whatever the
  employee's state. The menu screen for it is a follow-up.
- **Previews** for confirm dialogs (read-only; 42501 for other roles):

  | Function | Who | Returns |
  |---|---|---|
  | `employee_selection_impact(employee)` | Catering admin; firm admin for their employees (another firm's employee returns 0) | Open selections removed by deactivating or moving the employee |
  | `firm_selection_impact(firm)` | Catering admin | Open selections removed by deactivating the firm or changing its package |
  | `menu_item_selection_impact(menu_item)` | Catering admin | Open selections removed by removing or moving the item (0 in a draft week) |
  | `weekly_menu_selection_impact(weekly_menu)` | Catering admin | `on_menu`: selections on the week's menu on service days (stop counting when reverted, count again when published, except firm days whose cutoff passed while it was a draft); `off_menu`: open selections no longer on the menu (removed with a notice when published) |
  | `service_day_selection_impact(day)` | Catering admin | Selections that closing the day stops counting (and reopening restores) |

- `daily_portions` and `firm_participation` are catering admin only (`app.require_catering_admin`, as `print_*`).
- Tests: `supabase/tests/database/selection_basis.test.sql`, `selection_package_backfill.test.sql`.

## Firmalar (#15)

- Admin `/firmalar`: liste (baş harf, paket, aktif çalışan / kontenjan çubuğu, durum) ve detay (masaüstünde sağda, telefonda alt sayfa). İstekler: `firms`, `packages`, `tenant_settings.default_cutoff_time`, `admin_users()` (firma yetkilileri), aktif çalışan sayısı `firm_participation(bugün)` (yalnızca aktif firmalar) + pasif firmalar için `employees` HEAD `count=exact` (satır çekilmez).
- Kontenjan aktif çalışan sayısının altına indirilemez: arayüz uyarır ve göndermez; sunucu da reddeder (`quota_below_active`). Kapanış saati boşsa tenant varsayılanı; teslim saatinden önce olmalı (`firms_cutoff_before_delivery`).
- Address (slug): derived from the name for a new firm (Turkish letters are simplified) and editable until the first save. After that it is locked (#99): printed QR codes and posters point to it. The edit form shows it as read-only text with that reason, and an update never sends `slug` (`firmUpdateValues`); a change is rejected by the server with `slug_readonly`, mapped to `admin.firms.errors.slug_readonly`. Renaming a firm keeps its address.
- QR: `https://menu.<alan-adı>/<slug>?q=<qr_token>`, `uqr` ile (tembel yüklenir), hata düzeltme H, ortada tenant ikonu (`brand.favicon`, genişliğin %22'si). PNG canvas ile (~1200 px, sessiz bölge 4 modül). "QR'ı yenile" onaylı, `rotate_firm_qr`.
- Firma yetkilileri: Yöneticiler ekranının formu (`features/admins/AddForm`) firma seçili açılır; `/yoneticiler?firma=<id>` bağlantısı.
- Firma logosu (#23, `features/firms/FirmLogo.tsx`; firma yetkilisi aynı bölümü QR afişi sayfasında kullanır): seç → önizleme (menüdeki rozet ve kâğıt) → biçim ("Olduğu gibi": kaynağın oranı 1:2–4:1 arası, ya da "Kare") → kaydet. Ortak görsel modülüyle tek boyut 400 px, WebP (üretilemezse PNG), `firm-logos/<firma>/<anahtar>/400.<uzantı>`; ardından `set_firm_logo(firma, anahtar)`. Kaldırma `set_firm_logo(firma, null)` (dosyalar `unused_images` ile temizlenir). Yetki veritabanında: Storage politikası yetkiliye yalnızca kendi firmasının klasörünü, `set_firm_logo` yalnızca kendi firmasını açar. Koyu/açık zemin hesabı: › Görseller.

### QR afişi (#15, #77)

- `features/firms/poster/`: A4 dikey, açık zemin (koyu tema kâğıtta mürekkep harcar). Tenant logosu (açık zemin sürümü `brand.logo`), firma logosu (#23; co-branding açıksa, açık zeminde okunmayan logo koyu kapsülde), firma adı, 95 mm QR (≥ 8 cm), üç adım, alt bilgi `menu.<alan-adı>` + `XXX-XXX`. Afiş dili tenant dillerinden seçilir (`i18n.getFixedT`), arayüz dilinden bağımsız. Renkler palet/tema token'larından.
- Ölçüler `em`: baskıda 1em = 4 mm, ekranda kapsayıcı genişliğine göre (`cqi`).
- "Yazdır / PDF olarak kaydet" tarayıcı yazdırmasıdır. Kâğıda giden kopya `body` altında ayrı durur; baskı stili (`@page A4, margin 0`, uygulamanın gizlenmesi) yalnızca afiş açıkken `<link>` ile bağlanır, başka ekranların yazdırmasını etkilemez (CSP: satır içi `<style>` yok).
- Firma yetkilisi: `/qr-afisi` (`navigation.ts › qrPoster`), seçili firma `useSelectedFirm()`, satır RLS'ten.
- Testler: `apps/admin/e2e/firms.spec.ts`, `qrPoster.spec.ts` (baskı emülasyonu: `#root` gizli, QR ≥ 8 cm, `page.pdf()` tek sayfa).

## Paketler (#13)

- Admin `/paketler`: kapaklı paket kartları; seçilen paketin ayarları masaüstünde sağdaki panelde, telefonda alt sayfada. Tek istek: `packages` + gömülü `package_rules` ve `firms(id, name)`.
- Kurallar kategori başına `option_count` (0–10; 0 = kategori pakette sunulmaz, kural satırı silinir). `pick_count` her zaman 1. Kaydetme: paket `update`/`insert`, kurallar `upsert (package_id, category_id)` + 0 olanların silinmesi.
- **Kural → uyarı:** `apps/admin/src/shared/menuRules.ts › menuWarnings(rules, items, days)` tek saf fonksiyon (#73; önce paketlerde `checkDay`, haftalık menüde ayrı kopya vardı). Gün ve kategori bazında `missing` | `extra` uyarısı, gerçek ve beklenen sayıyla; aynı gün ve kategoride aynı yemek bir kez sayılır, kuralı olmayan kategorideki yemek fazladır (beklenen 0), paketin hiç kuralı yoksa uyarı yok. Haftalık menü ekranı (#14) kullanır.
- **Silme:** `firms.package_id on delete restrict` → firması olan paket sunucuda silinemez (23503, sözlükte `admin.packages.errors.inUse`). Firması kalmayan paket silinince haftalık menüleri ve kuralları gider; seçimler menüye değil firma/gün/yemeğe bağlı olduğundan mutabakat ve porsiyon raporları değişmez (`supabase/tests/database/packages.test.sql`).
- **Kapak:** ortak görsel modülüyle (› Görseller) 4:3 ortadan kırpılır, `packages/<anahtar>/<boyut>.<uzantı>` olarak hemen yüklenir; anahtar paket kaydedilince `cover_path` olur. WebP üretemeyen tarayıcıda (Safari) JPEG.

## Haftalık menü (#14)

- `/haftalik-menu?hafta=<pazartesi>&paket=<id>`; varsayılan bu hafta (#79) ve ilk aktif paket. Kolonlar haftanın servis günleri: varsayılan iş günleri her zaman (kapatılmışsa soluk "Kapalı"), diğer günler yalnızca açıldıysa. Gün başlığındaki menüden `service_days` yazılır.
- Kategoriler ve boş yuvalar paket kuralından (`package_rules.option_count`); eksik/fazla uyarıları gün ve kategori adıyla, uyarı varken yayın onay ister. Sürükle-bırak yok; her satırda klavyeyle kullanılabilen işlem menüsü (yukarı/aşağı, başka güne taşı, çıkar).
- **Menü kapanışı** `menu_edit_deadline(paket, gün)`: paketi kullanan aktif firmaların en erken kapanışı ile tenant varsayılanının küçüğü. Yayındaki haftada bu an geçmiş günün `menu_items` satırı eklenemez, değiştirilemez, silinemez; kilitli günü olan yayındaki hafta taslağa alınamaz, silinemez (`menu_locked`). Taslak serbest. Yayın zamanı (`published_at`) trigger'da yazılır. Bakım: `app.bypass_menu_lock` (yalnızca postgres/service_role).
  - Amendment (#151): the minimum also includes the cutoffs of the firms with selections of that package that day, so a firm that moved package or was deactivated keeps its final selections' menu locked.
- **Önceki haftayı kopyala** `copy_week(paket, kaynak, hedef)`: yalnızca catering admin, tek işlem; hedef taslak ve boş olmalı (`menu_published`, `week_not_empty`, `source_empty`); pasif yemekleri ve hedefte kapalı günleri atlar.
- **Dish deactivation (#80):** `dish_future_usage(dish)` lists the dish's menu days from today on, whether each is locked, and how many employees chose the dish that day (by the package the selection was chosen from, #151). `deactivate_dish(dish, remove_from_menus)` deactivates the dish in one transaction. With "remove" it also deletes the menu items of days that are not locked; the menu triggers then remove the open selections of published days with a notice and the employee chooses again (› Selections when their basis changes). A draft day keeps its selections until the week is published again. Locked days and the past are not touched. Catering admin only. Decision: open questions 24.
  - **UI** (Dishes form, `features/dishes/DeactivateDialog.tsx`): saving an active dish as inactive first reads `dish_future_usage`. With no upcoming usage the dish is saved directly (`dishes` PATCH, `is_active: false`). Otherwise a dialog lists the affected menu days (date, package, published/draft, locked, employee choices), the total number of choices and the two options; focus starts on the safe option ("Keep on menus") and each option's consequence is its accessible description (`aria-describedby`). On a choice the other fields are saved first (without `is_active`), then `deactivate_dish(dish, remove)` runs; the result sentence is announced through the page's `role="status"` region ("Sütlaç pasife alındı. 2 menü satırı ve 2 çalışan seçimi kaldırıldı; kilitli 1 gün değişmedi.") and focus moves to the dish card, now in the inactive section. Dismissing the dialog saves nothing and returns focus to "Save". Errors stay in the dialog (`role="alert"`) and can be retried; the `not_found` hint maps to its own message.
  - The dialog is a `GlassPanel` nested inside the edit panel. The inner `<dialog>`'s `close` event also reaches the outer panel's `onClose` through the React tree; `GlassPanel` ignores a `close` event while its own dialog is still open (#97), so the edit panel stays open.

## Günlük seçimler ve çıktılar (#18, #41)

- Admin `/gunluk-secimler` (Özet) ve aynı bölümde `/gunluk-secimler/ciktilar` (Çıktılar) sekmesi; ayrı menü satırı yok. Tam boy önizleme `/ciktilar/dokum` ve `/ciktilar/etiket`: yazdırılan sayfanın kendisi. Gün ve seçenekler adreste (`gun`, `kapsam` = `kapananlar` | `tumu` | `secili` + `firma`, `baslangic`, `ayirici`, `ozet`, `paket`, `alerjen`); varsayılan kapsam kapanan firmalar (dalga dalga basım).
- **Özet** sayıları `daily_portions` ve `firm_participation`'dan olduğu gibi; teslim edilecek porsiyon = Σ seçen, seçmeyen = Σ aktif − Σ seçen. Firma kendi kapanışında "kesinleşti"; tüm firmalar kapanınca liste "kesinleşti". Kesinleşmemiş gün açıkken 30 sn'de bir sessiz yenileme. Excel: "Mutfak listesi" + "Firma × yemek" (`print_portions`).
- **Çıktılar** `print_firms` (sunucu saatiyle `is_closed`), `print_portions`, `print_selections`; kapsamda açık firma varsa ekranda ve çıktıda "kesinleşmedi" uyarısı, kapsam dışında kalan açık firma dökümde not olarak yazılır.
- **Yazdırma** tarayıcıdan, ek kütüphane yok ("PDF" = yazdırma penceresinde "PDF olarak kaydet"). Adlı sayfalar: `@page cma-labels` (A4, kenar 0) ve `@page cma-kitchen` (A4, 12 mm; sayfa no kenar kutusunda). Önizleme yazdırılırken kabuk gizlenir: belgenin ataları `data-print-ancestor` ile işaretlenir, yazdırma CSS'i yalnızca bu yolu bırakır ve sayfa zeminini beyaz yapar.
- **Mutfak dökümü:** sayfa 1 üretim özeti (yemek × firma, ara toplamlar, alerjenler yemek adının altında, "hazır" kutuları); sayfa 2+ paketleme listesi. Tablolar akışlı; firma satırı ve sütun başlıkları `thead`'de, sayfa bölününce tekrar basılır. Siyah-beyaz yazıcıya göre: renge anlam yok.
- **Kutu etiketleri:** `features/selections/labels.ts › LABEL_TEMPLATE` (2×10, 105×29,7 mm, 3,5 mm güvenli alan); sayfalar açıkça çizilir, sayfa sayısı kesin. Başlangıç konumundan önceki hücreler boş; firma ayırıcı yeni satırın solundan başlar. Ad "SOYAD Ad", sığmazsa adlar baş harfe, sonra küçük punto, son çare "…". Yemek adları ve etiket tarihi tenant'ın varsayılan dilinde; alerjen yok. Sonraki basımın başlangıcı bu tarayıcıda saklanır (`localStorage`); basım geçmişi tutulmuyor (açık soru 26). Şablonun ayarlardan değiştirilmesi #19.

## Ayarlar ekranı (#19)

- `/ayarlar?ay=YYYY-MM`, yalnızca catering yöneticisi. Ekran `apps/admin/src/features/settings/`.
- **Servis takvimi** `service_calendar(ay)`'dan. Güne dokununca istek hemen gider (iyimser, hata olursa geri alınır): yeni durum varsayılan iş günüyle aynıysa `service_days` satırı silinir, değilse `upsert`. Böylece varsayılan iş günleri sonradan değişince eski satırlar günü sabitlemez. Varsayılandan farklı gün turuncu çerçeveli; not ve "varsayılana döndür" takvimin altındaki istisnalar listesinde. Geçmiş günler değiştirilemez; kural sunucuda (#100, open-questions 31): geçmiş gün için `service_days` satırı eklenemez, açık/kapalı değeri değiştirilemez, silinemez, başka güne taşınamaz (`past_day`); not serbest. Varsayılan iş günleri değişince durumu değişecek geçmiş günler eski kurala göre `service_days` satırı olarak sabitlenir (ilk kullanım ayının başından düne, seçim saklama süresiyle sınırlı); böylece geçmiş mutabakat değişmez. Bakım: `app.bypass_past_day` (yalnızca postgres/service_role).
  - Amendment (#151): once a day's first cutoff has passed it is locked the same way (hint `day_locked`, message `admin.settings.calendar.lockedError`), and a default workdays change freezes it like a past day (› Selections when their basis changes). The calendar does not disable such a day yet; the server rejects the change and the optimistic update is rolled back with that message.
- **Varsayılanlar** (iş günleri, kapanış saati, hatalı giriş sınırı, kilit süresi) ve **KVKK** (aydınlatma metni bağlantısı yalnızca `https://`, seçim saklama süresi): `tenant_settings`'e yalnızca değişen kolonlar yazılır. Kapanış saati ve servis günü kuralları her çağrıda okunur (`selection_deadline`, `is_service_day`); menü uygulamasının geri sayımı ve sunucu kontrolü yeni değeri hemen kullanır (`settings_rules.test.sql`).
- **Değişiklik kaydı** `settings_audit`, sayfa başı 20 (`id < son`). Kişi adları `admin_users()`'tan, kaldırılmış kişinin adı kaydın kendi `profiles` satırından; yapan boşsa "Sistem". `profiles` ve `firm_admins` satırları cümleye çevrilir ("Serap Aksoy, Nova Yazılım firmasına yetkili olarak eklendi"), firma ve paket adları `firms` / `packages`'tan. Çeviri: `features/settings/audit.ts`.

## Günlük mutabakat ekranı (#26)

- `/mutabakat?ay=YYYY-MM&firma=<id>`. Firma yetkilisi seçili firmasını kabuktan (`useSelectedFirm`) alır; catering yöneticisi bölümü menüde görmez ama açabilir (`navigation.ts › linkedRoles`), sayfadaki firma seçiciyle her firmanın raporunu görür. Firmalar / Günlük Seçimler ekranları bu adrese bağlanır.
- Satırlar `monthly_reconciliation`'dan, bugün ve öncesi (ileri günlerdeki önceden seçimler gösterilmez). Toplam ve ortalama yalnızca kapanmış günlerden; katılım = seçen / (seçen + seçmeyen). Açık gün "Açık · <firmanın kapanış saati>".
- Excel (`@cma/excel`, tembel): Firma, Tarih, Gün, Seçim yapan, Seçmeyen, Teslim edilen porsiyon, Durum; son satır ekrandaki toplamla aynı. Hesap `features/reconciliation/report.ts`.

## Landing content screen (#28)

- `/landing`, catering admin only. The screen lives in `apps/admin/src/features/landing/` (lazy-loaded). Schema: the `landing_*` tables with RLS `catering_admin_all`; details in `docs/plans/2026-12-05-landing-content-management.md`.
- A saved change stays in the database; the site is rebuilt only by **Publish**. After every save `landing_status()` is read: the header shows "Unpublished changes" / "All changes are live" / "Not published yet" and the last publish time.
- The content locale comes from the header's segmented control; `*_i18n` fields are edited in the selected locale and empty locales are not written.
- Slider 16:9 (at most 6), custom featured image 4:3 (at most 8; a library dish takes its name and image from the dish), business cards at most 6. Ordering with "Move earlier / Move later" (keyboard); only rows whose position changed are written.
- Phones are converted to E.164 (`features/landing/phone.ts`): a single leading 0 or 10 digits without a country code are treated as Turkish, international numbers use `+`/`00`. WhatsApp link: `https://wa.me/<number without plus>?text=<encoded message>`.
- Publish: a POST without a body to `publish-landing` (session JWT). 429 shows `retry_after` seconds, 502/500 show a clear error. The token and hook URL are function secrets only; e2e checks that the browser talks only to its own origin and Supabase and that no response carries a trace of them.
- Not built yet (follow-ups): draft **preview** and **social media** links (see the plan).

## Landing site (#29)

`apps/landing` (Astro, static, no SSR). Plan: `docs/plans/2026-12-05-landing-astro.md`.

- **Content** comes at build time only from the `landing_content()` RPC (publishable key, `@cma/supabase/rpc`) and only from the published snapshot (see the landing publishing entry under the data model). The source is selected with environment variables (`src/lib/content.ts`):

  | Variable | Behaviour |
  |---|---|
  | (unset) | Supabase; when unreachable, a warning and **empty content** (CI, offline machine). The build does not fail |
  | `LANDING_CONTENT=live` | Supabase; the build fails when it is unreachable |
  | `LANDING_CONTENT=empty` | Empty content without network access |
  | `LANDING_CONTENT_FILE=<path>` | JSON fixture without network access (`apps/landing/src/fixtures/content.json`; tests and local development) |

  In the tenant deploy workflow (`GITHUB_WORKFLOW_REF` → `deploy-tenant.yml`) an unset variable behaves like `live`, so a transient error never overwrites the live site with empty content. With empty content the page is still complete: the default hero (plate background, title from the dictionary) and "How it works"; featured dishes, contact, the bottom bar and vCards are not written. The response is read defensively: a non-https map link, a non-E.164 phone or an invalid image key never reaches the page.
- **Locales:** `/` is the default locale, `/en/` English; content falls back to the default locale via `localized`. Texts come from the `landing-*` feature dictionaries (`@cma/i18n/features/landing`) and are written into the HTML at build time.
- **Sections** (canvas `Landing`, `LandingMobil`): glass top navigation (locale, "Employee sign-in" → `https://<menuSubdomain>.<root>/`), slider, how it works, featured dishes, business cards (WhatsApp · Call · Add to contacts), visit card (address, opening hours, map), client logos, footer; a fixed bottom bar on phones (Call · WhatsApp) and a floating WhatsApp button on desktop.
- **Slider** (WAI-ARIA carousel): without JS the first slide and its image are visible, the others are `hidden` and the controls are hidden. With JS: previous/next, dots, pause/play, arrow keys; rotation every 6 s only when `prefers-reduced-motion` is not `reduce`; keyboard focus pauses it, hovering suspends it; `aria-live="off"` while rotating, `polite` when stopped. State in `src/lib/slider.ts` (Vitest), binding in `src/scripts/slider.ts` (the only script on first load, ~1 KB gzip; budget 10 KB).
- **Images:** from Supabase via `imageUrl` / `imageSrcSet` (400/800/1200 with `sizes`); the first slide is `eager` + `fetchpriority=high`, the rest `lazy`. Slides are 16:9, featured cards 4:3 (`object-fit: cover`).
- **vCard:** one `/vcard/<name>.vcf` per contact at build time (other locales `/<locale>/vcard/…`, job title in that locale). vCard 3.0, UTF-8, CRLF, folding at 75 bytes; N (last word is the family name), FN, ORG, TITLE, TEL (+905… is mobile), EMAIL, ADR, URL. `_headers`: `Content-Type: text/vcard`.
- **SEO:** title and description (slogan + dictionary), canonical, `hreflang` (tr, en, x-default), Open Graph (first slide image, `og:locale`), `schema.org/LocalBusiness` JSON-LD (name, address, phone, map, languages, contact points; `</script>` escaped), `sitemap.xml` (locale versions linked with `xhtml:link`), `robots.txt`.
- **Headers:** `_headers` at the end of the build (`src/lib/headers.ts`): the same security headers as admin/menu; the CSP style hash is computed from the actual `<style>` in the output and an inline script fails the build (JSON-LD is a data block). `_astro/*` is `immutable` for a year.
- **Tests:** Vitest for the pure modules (`content`, `view`, `vcard`, `seo`, `slider`, `headers`) and `test/build.test.ts` (real Astro builds with the fixture and with empty content: hreflang, JSON-LD, content, links, srcset/lazy, first slide without JS, reduced motion, vCard fields, CSP).

## Güvenlik başlıkları

The Vite SPA builds write `_headers` and `_redirects` for Cloudflare Pages (`@cma/config/headers`, `tenantPlugin`); the landing writes the same headers with its own integration (› Landing site):

| Başlık | Değer |
|---|---|
| Content-Security-Policy | `default-src 'self'`; `script-src 'self'`; `connect-src` only the tenant's Supabase origin (https + wss); `img-src` self, data, blob, Supabase; `style-src 'self'` + the sha256 of the accent style; `style-src-attr 'unsafe-inline'` (React `style`); `manifest-src 'self'` (menu: `'self' blob:` for the per-firm manifest, › PWA); `worker-src 'self'`; `frame-ancestors`, `frame-src`, `object-src`, `base-uri` `'none'`; `form-action 'self'` |
| Diğer | `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, HSTS (1 yıl), `Permissions-Policy` (kamera, mikrofon, konum, ödeme kapalı), `Cross-Origin-Opener-Policy: same-origin`, `X-Frame-Options: DENY` |
| `/sw.js`, `/manifest.webmanifest` | `Cache-Control: no-cache` (revalidated on every request; #24) |

Tarayıcı testleri build çıktısını bu CSP ile çalıştırır; bir ihlal testi düşürür.

Secret denetimi üç katmanlı: tenant.json şeması publishable olmayan anahtarı reddeder; build çıktısı taranır (`tenantPlugin`); CI'da `pnpm check:bundle`. Tarama gerçek anahtar biçimini arar (önek + en az 8 karakter); supabase-js'deki `startsWith("sb_secret_")` gibi yalnız önek eşleşmez.

## PWA (#24)

The employee menu and the admin panel (tablets) can be installed to the home screen. No app store: everything is generated from `tenant.json` at build time and at runtime. Lighthouse no longer has a PWA category ([Chrome](https://developer.chrome.com/blog/update-install-criteria)); e2e tests verify installability with Chrome's own check (`Page.getInstallabilityErrors`, persistent profile) and a real `beforeinstallprompt` event.

### Manifest and icons (build)

- `tenant.json › brand.appIcons`: `any192`, `any512`, `maskable512` (full-bleed square, content inside the central 80% circle), `appleTouch` (180, opaque). Sizes are read from the PNG header; a wrong size fails the build and `pnpm tenant:validate`.
- `tenantPlugin({ pwa })` (`@cma/config/vite`, helpers in `pwa.ts` and `manifest.ts`) emits `dist/manifest.webmanifest` (`display: standalone`, `theme_color` / `background_color` = `--bg`, `lang` = tenant default) and adds `manifest`, `theme-color`, `apple-touch-icon`, `apple-mobile-web-app-title` and `apple-mobile-web-app-status-bar-style: black` (dark UI; content starts below the bar) to `index.html`. The menu is named after the tenant; the admin is "<tenant> Yönetim", short name "Yönetim" (from the dictionary).
- Chrome's install criteria: name, 192 and 512 icons, `start_url`, `display`; the prompt (`beforeinstallprompt`) also needs a service worker with a `fetch` handler ([web.dev](https://web.dev/articles/install-criteria), [Chrome](https://developer.chrome.com/blog/update-install-criteria)).

### Firm-bound install (menu)

- The installed app opens the sign-in page of the firm it was installed from. On firm pages (`/<slug>…`) the manifest is generated at runtime (`src/pwa/manifest.ts`) with `id = start_url = scope = <origin>/<slug>`. Other pages (`/`, `/k/<code>`) use the build manifest (`start_url = /`).
- **The QR token is never in the manifest.** The manifest leaves the page: on Android, Chrome sends it to the WebAPK minting service, and every platform keeps `start_url` for the lifetime of the install. The token stays where › Menu sign-in puts it: device storage, per firm. The service worker never caches a URL with a query string, and the in-app browser hand-off links (› Install experience) carry only `/<slug>`.
- **First launch without a token.** iOS home screen apps do not share Safari's storage, by design ([WebKit #181849](https://bugs.webkit.org/show_bug.cgi?id=181849)); the only way to carry data over is the start URL, which is ruled out above. When `/<slug>` opens with no token on the device, the sign-in page asks for the firm code (#77) once ("Firmanı doğrula"); the code resolves to the token, which is stored and never enters the address. Sign-in follows; with "Bu cihazda beni hatırla" the session (`localStorage`, 30 days) persists in the installed app. On Android, Chrome and the installed app share storage, so the token from the QR scan is already there.
- **QR renewed.** The stored token becomes invalid and the sign-in page shows "Bu QR kodu geçersiz" with the firm code form below it, in the browser and in the installed app alike. The new code replaces the stored token.
- **Why a `blob:` URL:** Pages is static (no SSR, ADR 0001), so the firm is unknown at build time. Options:
  - *Generate on a server* (Pages Function or a separate endpoint): a new runtime and cost; rejected.
  - *Serve it from the service worker at a same-origin URL* (CSP would stay `'self'`): on the first visit the page is not controlled yet when the browser reads the manifest, and iOS does not document routing manifest requests through the service worker. Install would depend on the service worker; rejected.
  - *A `data:` URL*: opaque origin, not supported everywhere ("We don't support data: urls for manifests", [W3C discussion](https://lists.w3.org/Archives/Public/public-webapps-github/2021Feb/1106.html)); `data:` in the CSP opens the directive to any injected markup.
  - *A `blob:` URL* (chosen): only the page's own script can create one (`script-src 'self'`), and its origin is the page's. Chrome re-reads the manifest when `<link rel=manifest>` changes and uses the latest one ([Chromium tests](https://chromium.googlesource.com/chromium/src/+/main/content/browser/manifest/manifest_browsertest.cc): `DynamicManifest`, `ManifestUrlChangedDuringFetch`); reported to work on Android and iOS ([Limehome](https://medium.com/limehome-engineering/create-a-pwa-app-manifest-dynamically-spa-angular-1627260e0390)). iOS uses the manifest's `start_url` for Add to Home Screen ([GitLab #427560](https://gitlab.com/gitlab-org/gitlab/-/issues/427560)); if it ignored the manifest it would use the current address, which is also `/<slug>` once the token is stripped. In e2e, Chrome reads this manifest without errors, counts the page as installable and fires `beforeinstallprompt`.
  - A `blob:` URL cannot resolve relative URLs, so every URL in it is absolute ([spec](https://w3.org/TR/appmanifest): `start_url` resolves against the manifest URL and must be same-origin with the document). The CSP stays as narrow as possible: `manifest-src 'self' blob:` in the menu, `'self'` in the admin.
- **Known limits (to verify on real devices):** Chrome recommends a stable manifest URL for updating installed apps ([web.dev](https://web.dev/articles/manifest-updates)), and the `blob:` URL changes on every load. The identity is stable through `id`; when icon or name changes reach an installed app is not documented. iOS keeps the manifest from install time and never updates it.

### Service worker

- `packages/config/src/sw.js` is hand-written (no dependencies). The build prepends `const VERSION` (a digest of the output) and `const PRECACHE` (the file list) and emits `dist/sw.js`. The menu precaches the whole build; the admin precaches the shell and initial load (other `/assets/*` on use).
- Only same-origin GET requests without a query string are handled (navigations aside). Supabase (API, RPC, Auth, Storage) and other origins are never handled: the browser goes straight to the network, so session tokens and personal data never reach the cache (Vitest and e2e: no cache entry holds a token, the QR token or menu data, and no cache key has a query string; Supabase responses never come from the service worker). Dish images already live in the `immutable` HTTP cache (› Images); the menu cannot be shown offline, so the service worker does not keep them.
- Navigations go to the network; offline, the cached shell (`/`) is served. Navigation responses are never cached. Build files come from the cache (`ignoreVary`: module scripts are requested with an `Origin` header and `Vary: Origin` must not break the match). HTML and failed responses are never cached under an asset URL (Pages answers a missing file with `index.html`).
- **Offline:** the menu's "Bağlantı yok" screen is a native modal `<dialog>`; the app beneath is inert, so nothing can be selected; it closes by itself when the connection returns. Selections are validated on the server anyway.
- **Updates** (`@cma/config/sw-client`): a new version activates once installed and deletes older caches. After activation, if the page's entry script is not in the new cache the page is stale: "Yeni sürüm hazır · Yenile". The menu reloads by itself when it goes to the background (there is no unsaved work); the admin does not (an open form may have unsaved changes). Every activated new version is also reported (`onUpdated`); the menu then refetches its week (#167). An installed app returning from the background does not reload the page, so the client checks for updates at most every 30 minutes. If an old chunk fails to load (`vite:preloadError`) the page reloads once.

### Install experience (menu)

- When: after a successful sign-in or the first successful selection in a page load. The card is shown once; "Şimdi değil" or dismissing the system prompt hides it for 14 days (`cma.install.snoozeUntil`); never again once installed (`appinstalled` or accepted); never in `display-mode: standalone`. The rule lives in `src/pwa/policy.ts`.
- Chromium: `beforeinstallprompt` is captured on first load (the card replaces Chrome's own bar); "Yükle" opens the system prompt with one tap.
- iOS (Safari and other iOS browsers): no programmatic install. "Yükle" opens a two-step guide: Share → "Ana Ekrana Ekle" (on iOS 26 under the ••• menu, [MacRumors](https://www.macrumors.com/how-to/save-safari-bookmark-web-app-iphone-home-screen/); since iOS 26 an added site opens as a web app by default, [heise](https://heise.de/-10749652)). The illustrations are this project's own SVG/CSS.
- In-app browsers (Instagram, Facebook, WKWebView, Android WebView; detected from the user agent): on Android an `intent://…;package=com.android.chrome` link to `/<slug>` ("Chrome'da aç"; the same URL without Chrome), on iOS an explanation of "••• → Safari'de aç" and a copy-link button. The links never carry the QR token; the other browser asks for the firm code once.
- The card and the guide are a lazy chunk (`src/pwa/install/`); the initial load holds only the event capture, the manifest and the offline screen.
- Tests: `apps/menu/e2e/pwa.spec.ts`, `apps/admin/e2e/pwa.spec.ts`. Service workers run only in these files; other tests use `serviceWorkers: "block"` so that CSP enforcement through `page.route` keeps working.

## Çalışan girişi

1. QR → `menu.domain.com/<firmSlug>`
2. Soyad + telefonun son 4 hanesi + QR token'ı → RPC `employee_login`
3. Fonksiyon deneme sınırını uygular, eşleşmeyi doğrular, denemeyi kaydeder ve opak bir oturum token'ı döner (14 saat; "hatırla" ile 30 gün). Veritabanında token'ın yalnızca sha256 özeti durur.
4. Menü okuma ve seçim token'la `employee_week` / `employee_select` RPC'lerinden geçer. Kapanış saati, servis günü ve menüde olma kontrolü veritabanında yapılır, istemciye güvenilmez.

Ayrıntı ve gerekçe: ADR 0003 (özel JWT yerine veritabanı RPC'leri).

Session revocation (#144):

- An employee's sessions are deleted when the employee is deactivated or their `last_name`, `phone_last4` or `firm_id` changes (trigger `employees_revoke_sessions`), and a firm's sessions when the firm is deactivated or its QR is rotated, i.e. any change of `qr_token`, through `rotate_firm_qr` or directly (`firms_revoke_sessions`; owner decision of 2026-12-05). The rows are gone, so reactivation does not revive old tokens. `employee_login` holds the matched employee row `FOR SHARE` until it commits (#142), so a change made while a login is in flight either waits for it and then revokes the new session, or commits first and the login fails.
- `sign_out_employee(id)` deletes every session of one employee and returns how many. Scope as the employees RLS policy: catering admin any employee, firm admin employees of their own firms. Errors: 42501 `forbidden` (no admin role), `not_found` (no such employee in the caller's scope; another firm's employee is not distinguished from a missing one). The admin "Sign out" action is a separate UI change.
- `settings_audit` entries per employee (`table_name` = `employees`, `row_key` = employee id, `action` = `update`, actor from `app.current_actor()` as in admin management), written by trigger `employees_audit` and by `sign_out_employee`:
  - credential change: `firm_id` with old and new value; `last_name` and `phone_last4` as `{}` (changed, value withheld: the old values are credentials, and the audit holds no names or digits);
  - admin sign-out that ended sessions: `{"sessions": {"old": <count>, "new": 0}}`;
  - anonymization: `{"anonymized_at": {"old": null, "new": <time>}}`.
- QR rotations are recorded per firm (`table_name` = `firms`, `row_key` = firm id, trigger `firms_audit_qr_rotation`) as `{"qr_token": {}}`: who and when, never the token. `firms_audit` still leaves `qr_token` out.
- Retention (KVKK): the entries link an employee id to firms and dates, so `anonymize_employee` deletes them and only the anonymization entry (who, when) remains. Until the UI change, the Settings change log shows these entries in its generic form.

Soyad + 4 hane tahmin edilebilir bir anahtar. Bu yüzden firma, soyad ve IP başına deneme sınırı ile geçici kilit zorunludur.

Login throttling (#143; rationale and trade-offs in ADR 0003, amendment #143):

- Client IP: only `cf-connecting-ip` from PostgREST's `request.headers` (set by Cloudflare in front of Supabase's API). X-Forwarded-For, X-Real-IP and CF-Connecting-IPv6 are never read. `app.request_ip_hash()` buckets IPv4 by address and IPv6 by /64, and puts a missing or malformed address into one shared bucket. That bucket has the firm budget (20N), not 4N, so a lost header cannot lock the whole tenant out after a few typos. The nightly purge reports its recent failures as `missing_ip_failures`. The bucket is stored as a salted sha256 hash. After deploy, check the API gateway logs (`cf_connecting_ip` present, IPv6 clients shown as IPv6); see ADR 0003, amendment #143.
- Failure budgets, with N = `login_max_attempts` and W = `login_lock_minutes`: `employee_login` per (firm, last name) N per W and 4N per 24 hours, per IP bucket 4N, per firm 20N and tenant-wide 50N per W. `firm_code_login` per IP bucket 4N and tenant-wide 25N per W. Only failures count. While a budget is exhausted every attempt in its scope gets `locked` with `retry_after`, the seconds until the oldest counted failure leaves the window. Refused attempts are not stored. `employee_login` matches the employee first and then serializes calls against a known firm with an advisory lock (wrong links take none); `firm_code_login` serializes with its own lock. The lock-out cost of the shared budgets is low; it is accepted for now, and a device-cookie exemption and alerting are planned (ADR 0003, amendment #143).
- Storage: `login_attempts` holds only failures against a known firm: no successes, no wrong firm links. The nightly purge keeps raw attempts for two days, then adds them to `app.login_failure_daily` (day, source, firm, count; 90 days) and deletes them.
- Sessions: a login keeps at most five active sessions per employee (it deletes all but the newest four before adding its own).
- Tests: `supabase/tests/database/login_throttling.test.sql`, `login_lockout.test.sql`, `employee_auth.test.sql`.

## Veri modeli

Kaynak: `supabase/migrations/` (ilk şema: `20261204142112_init_schema.sql`). Tipler: `packages/supabase/src/database.types.ts`.

| Alan | Tablolar |
|---|---|
| Ayarlar | `tenant_settings` (tek satır: saat dilimi, varsayılan kapanış saati, varsayılan servis günleri, giriş deneme sınırı, KVKK bağlantısı), `service_days` (gün bazında açık/kapalı istisnası) |
| Menü içeriği | `categories` (soup, main, side, dessert), `dishes`, `packages`, `package_rules` (kategori başına seçenek sayısı) |
| Firmalar ve kişiler | `firms` (paket, kontenjan, teslim saati, isteğe bağlı kapanış saati — teslimden önce olmalı, QR token, firma kodu), `profiles` (catering_admin / firm_admin), `firm_admins`, `employees` (soyad + `phone_last4`; tam telefon yok), `login_attempts` |
| Menu and selection | `weekly_menus` (package × week, draft/published), `menu_items`, `selections` (unique per employee × day × category; records the package it was chosen from, #151), `app.selection_notices` (choices removed by a menu change, #151) |
| Landing | `landing_settings`, `landing_slides`, `landing_featured` (yemek ya da özel görsel), `landing_contacts` |

İş kuralları veritabanında (trigger ve fonksiyonlar):

- **Kontenjan:** Aktif çalışan sayısı `firms.quota`'yı aşamaz; kontenjan aktif sayının altına indirilemez.
- **Teslim ve kapanış:** Her firmanın teslim saati ve kapanış saati ayrı girilir; sabit bir fark kuralı yoktur. Kapanış boşsa tenant varsayılanı. Firmalar farklı saatlerde kapandığı için mutfak dökümü ve etiketler dalga dalga basılır; sıra teslim saatine göredir.
- **Seçim:** Yalnızca aktif çalışan, servis gününde, firmanın kapanış saatinden önce ve yayındaki menüde olan yemeği seçebilir. Bakım için `app.bypass_selection_rules` ayarıyla, yalnızca postgres/service_role atlayabilir.
- **Menü satırı:** Haftanın içinde olmalı, yemeğin kategorisiyle aynı kategoride durmalı; pasif yemek menüye eklenemez (`dish_inactive`). Pasife alma silme değildir: geçmiş menü satırları ve seçimler kalır, çalışan geçmiş menüde yemeği görmeye devam eder.
- **Yardımcılar:** `effective_cutoff(firm)`, `is_service_day(day)`, `selection_deadline(firm, day)`, `normalize_name(text)`. Soyad karşılaştırma anahtarı Türkçe karakterden bağımsız.
- **Reports** (they count only counted selections, › Selections when their basis changes): `daily_portions(day)` and `firm_participation(day)` (security invoker, catering admin only), `monthly_reconciliation(firm, month)` (security definer with an explicit scope check; #26: per service day, employees who chose = portions delivered, active, not chosen, closed or not; catering admin any firm, firm admin only their own); views: `employee_login_conflicts`, `employee_last_selection` (time of each employee's last selection action; employee list, #16), `dish_last_used` (the last day the dish was on a menu; dish library cards).
- **Çalışan içe aktarma** (#17): Excel tarayıcıda okunur. Telefonun son 4 hanesi istemcide ayrılır (`phoneLast4`); tam numara sunucuya hiç gitmez ve `phone` alanı içeren satır reddedilir. `import_employees(firma, satırlar, dry_run)` önce rapor döner (insert / reactivate / exists / duplicate / invalid / quota_exceeded, gerekirse login_conflict uyarısı). Onaydan sonra aynı satırlar tek çağrıda, tek transaction'da yazılır. Catering admin her firmaya, firma yetkilisi yalnızca kendi firmasına aktarır.
- **Ayarlar** (#19): `service_calendar(ay)` ayın her günü için açık/kapalı durumunu, kaynağını (varsayılan iş günü ya da gün bazında istisna) ve notu döner; `is_service_day` ile aynı kuralı kullanır. `tenant_settings`, `service_days` ve firmaların ayar kolonlarındaki her değişiklik `settings_audit`'e yazılır: kim, ne zaman, hangi kolon eski/yeni. Kayıt yalnızca catering admin'e okunur, elle yazılamaz. QR token değeri kayda girmez.
- **Landing publishing** (#28): every change to the landing tables, deletes included, updates `landing_settings.content_changed_at` through a trigger; so does a change to a featured dish's name or image. `landing_status()` returns the last publish time and whether there are unpublished changes. The Publish button calls the Edge Function `publish-landing`: catering admin check, at least 60 s between publishes, build trigger (`trigger.ts`: GitHub `repository_dispatch` `publish-landing`; `PUBLISH_GITHUB_EVENT=workflow_dispatch` for a narrower-permission path; a deploy hook for a Git-connected project; token and URL are function secrets only), then `mark_landing_published()` (service role only): it writes a snapshot of the content to `landing_settings.published_content` together with the publish time; if that fails the function returns 500 `publish_failed` (#29). **Drafts never reach the build** (#29): `landing_content()` (anon) returns only this snapshot, or empty content if nothing was ever published (when the migration ran, an installation that had already published took its current content as the snapshot); the draft `app.landing_draft_content()` is not exposed to the API. Client logos are not part of the snapshot: when the published `show_client_logos` is on, every build reads the currently active firms that have a logo. A featured item carries its image bucket (`image_bucket`: custom image `landing`, library dish `dishes`). `unused_images()` treats images of the published snapshot as in use. Tests: `landing_snapshot.test.sql`.
- **Çıktılar** (#18, #41; yalnızca catering admin): `print_firms(day)` teslim sırası, kapanış durumu ve kutu sayısı; `print_portions(day, firmalar)` mutfak dökümü için yemek × firma; `print_selections(day, firmalar)` paketleme listesi ve kutu etiketi için kişi başına bir satır. Sıra: teslim saati → soyad (Türk alfabesi, `tr-x-icu`). `firmalar` dalga dalga basım içindir; null ise tümü.
- Hata ipuçları (`hint`): `quota_exceeded`, `quota_below_active`, `day_outside_week`, `category_mismatch`, `dish_inactive`, `inactive`, `closed_day`, `cutoff_passed`, `not_on_menu`, `menu_locked`, `menu_published`, `week_not_empty`, `source_empty`, `short_code_readonly`. Arayüz bunları çeviri anahtarına eşler.

Tüm tablolarda RLS açık; politikalar yukarıda, Roller › Uygulama bölümünde. `login_attempts` hiçbir API rolüne açık değildir.

`*_i18n` kolonları `jsonb`'dir (`{"tr": "…", "en": "…"}`) ve eksik dilde varsayılan dile düşer.

## Excel (#17)

`@cma/excel` (`read-excel-file`, `write-excel-file`; ikisi de MIT, yalnızca `fflate` ve XML ayrıştırıcıya bağlı): `writeWorkbook(sayfalar)` → `.xlsx` Blob, `readFirstSheet(dosya)` → satırlar, `downloadBlob`, `toSafeFileName`. Her şey tarayıcıda; dosya sunucuya gitmez.

- Ekranlar paketi **tembel yükler** (`await import("@cma/excel")`), ilk yüke girmez (`pnpm check:budget`).
- Başlıklar sözlükten (tenant'ın dili), ilk satır kalın. Metin hücresi her zaman metin yazılır: `=`, `+`, `-`, `@` ile başlayan değer formüle dönüşmez (formül enjeksiyonu yok). Türkçe karakterler korunur (test).
- İçe aktarmada satırlar istemcide ayrıştırılıp RPC'ye gönderilir; tam telefon numarası istemcide son 4 haneye indirilir (ADR 0002).
- **Çalışan Excel'i** (`features/employees/excel.ts`, `excelIo.ts`; her iki çalışan ekranında):
  - Şablon: Ad, Soyad, Telefon; başlıklar **tenant'ın varsayılan dilinde** (`i18n.getFixedT(defaultLocale)`), arayüz dili ne olursa olsun.
  - Reading: the header row is searched in the first 10 rows (headers in every tenant language plus the dictionary's synonyms, case and Turkish-letter insensitive); columns can be in any order; at most 2,000 rows. When first and last name share one column ("Ad Soyad"), the last word is taken as the last name and the admin reviews the split before anything is sent (#101, open-questions 28): every row has editable first/last name fields; rows with more than two words, one word or an empty cell are flagged first (50 rendered, the rest on request), the other rows sit in a collapsed group; the panel body scrolls above the footer so a focused field is never covered; and the corrected rows are what the dry run checks and the write sends. From the preview, "Edit first and last names" goes back with the corrections kept.
  - Sunucuya yalnızca `{ first_name, last_name, last4 }` gider. Önce `import_employees(dry_run = true)` → önizleme (eklenecek, yeniden aktif, zaten kayıtlı, dosyada tekrar, hatalı, kontenjan dışı ayrı liste, giriş çakışması uyarısı) → onay → aynı satırlar tek çağrıda yazılır. Eklenmeyen satırlar `.xlsx` rapor olarak indirilir.
  - Dışa aktarma: görünen liste (Ad, Soyad, Son 4 hane, Durum), tenant dilinde; yeniden içe aktarılabilir.
  - Haftalık menü şablonu ve menü içe aktarma henüz yok (#17'nin menü kısmı).

## Çok dil

Varsayılan `tr`, ikinci dil `en`; tenant bazında `tenant.json › i18n.locales`. Arayüz metinleri `packages/i18n` sözlüklerinden gelir (React: i18next, landing: Astro i18n yönlendirmesi `/en/…`). Ayrıntı: `knowledge/wiki/i18n.md`.

## Görseller

Supabase Storage, herkese açık bucket'lar (#8): `dishes`, `packages`, `landing`, `brand`, `firm-logos`. Okuma public URL ve Smart CDN üzerinden yapılır.

- **Yazma:** Yalnızca catering admin yazar. Firma yetkilisi yalnızca `firm-logos/<kendi firma id>/...` altına yükler ve logoyu `set_firm_logo(firma, anahtar)` ile seçer.
- **Sınırlar:** Boyut ve tür sınırı bucket'ta. Fotoğraf bucket'ları (`dishes`, `packages`, `landing`) WebP ve JPEG; `brand` WebP, PNG, SVG; `firm-logos` WebP ve PNG. Firma logosunda SVG yok, çünkü SVG betik taşıyabilir.
- **Anahtar:** Görsel anahtarı bir klasördür: `dishes/<içerik hash'i>/{400,800,1200}.webp`. `*_path` kolonları yalnızca anahtarı tutar (`<hash>`). Biçim WebP değilse anahtarın sonundadır (#73): `<hash>-jpg` → `…/400.jpg`, `<hash>-png` → `…/400.png`. Adresi `@cma/supabase/images › imageUrl / imageSrcSet` anahtardan üretir; kolon, RLS, `set_firm_logo` ve `unused_images` değişmedi, eski anahtarlar WebP sayılır. İçerik değişirse hash, dolayısıyla anahtar da değişir; bu yüzden `immutable` önbellek güvenlidir.
- **Yükleme (#73):** Ortak modül `apps/admin/src/shared/images`; yalnızca admin yükler, menü ve landing yalnızca adres üretir (yükleme kodu menü paketine girmez). Akış: `readImage(dosya, { minSide })` (görsel türü, SVG yok, ≤ 15 MB, EXIF yönü) → `prepareImage(kaynak, { bucket, aspect, crop?, folder?, sizes? })` → `uploadImage(hazır)` anahtarı döner. Oran parametre: yemek 1 (kullanıcı kırpar), paket kapağı 4:3, landing 16:9; firma logosu `{ bucket: "firm-logos", folder: firmaId, aspect: <kaynağın oranı 1:2–4:1 ya da 1>, sizes: [400] }`. Üç boyut: 400 px küçük (≤ 30 KB), 800 px telefon detayı (≤ 100 KB), 1200 px landing/admin (≤ 250 KB); kalite hedefe inene kadar düşürülür (0,85 → 0,3), inmezse en küçüğü bucket sınırını aşmıyorsa yüklenir. Anahtar en büyük boyutun SHA-256 özetinin ilk 32 hanesi (kırpma ve biçim dahil). Ekranlar `srcset` ile uygun boyutu ister. Hata metinleri ortak sözlükte (`admin.images.errors.*`, `describeImageError`). Ölçüm (Chrome, 4000×3000, 6 MB JPEG): WebP 239 / 94 / 28 KB, JPEG yedeği 234 / 94 / 26 KB (1200 / 800 / 400).
- **WebP üretemeyen tarayıcı (Safari; open-questions 19):** WebKit canvas'tan WebP kodlamaz, `toBlob("image/webp")` PNG döner. Modül bunu bir kez dener; WebP yoksa bucket'ın yedek biçimini kullanır: fotoğraf bucket'larında JPEG (saydam pikseller beyaz), `brand` ve `firm-logos`'ta PNG (saydamlık; bu bucket'larda zaten izinliydi). Bayt hedefleri aynı; JPEG aynı bütçede biraz daha düşük kalitededir. Migration `image_jpeg_fallback` yalnızca `allowed_mime_types`'a JPEG ekler. Seçilmeyen yollar: tembel yüklenen WASM WebP kodlayıcı (yeni bağımlılık ve admin CSP'sine `'wasm-unsafe-eval'` gerekir) ve sunucuda dönüştürme (Edge Function CPU sınırı, görsel iki kez taşınır).
- **Firma logosunun zemini (#23):** yüklemede logo 96 px'e küçültülüp piksellerinden hesaplanır (`features/firms/logo.ts › needsBackdrop`): kendi zemini olan (opak) logo her yerde okunur; saydam logonun çiziminin %80'i koyu zemine (palette-gray-6) ya da beyaza karşı 3:1'i (WCAG 1.4.11) geçmiyorsa gereken zemin anahtara, biçim ekinden önce yazılır: `<hash>_light` (koyu ekranda açık kapsül), `<hash>_dark` (kâğıtta koyu kapsül). Yardımcılar `@cma/supabase/images › withLogoBackdrop / logoBackdrop`; anahtar `set_firm_logo` biçimine uyar, kolon değişmez. Menü hesap yapmaz (Storage'dan CORS gerekmez).
- **Önbellek başlığı:** Yükleme ham bayt gövdeyle ve `cache-control: public, max-age=31536000, immutable` başlığıyla yapılır (`uploadImage`). Storage ikili yüklemede bu başlığı olduğu gibi saklar ve dosya istendiğinde aynen döner (supabase/storage: `uploader.ts` ikili gövdede `request.headers['cache-control']`, `renderer.ts` nesnenin `cacheControl` değeri; sunucu `stale-while-revalidate` gibi yönergeleri yanına ekleyebilir). supabase-js'in `cacheControl` seçeneği ve Blob/FormData yolu yalnızca `max-age=<sn>` yazar; bu yüzden başlık `headers` ile verilir. Canlı doğrulama (deploy sonrası): `curl -sI <public adres> | grep -i cache-control`. Supabase başlığı değiştirirse çözüm Cloudflare tarafındadır: `*.supabase.co` tenant'ın Cloudflare bölgesinde olmadığından kural doğrudan uygulanamaz; görseller `img.<alan-adı>` üzerinden bir Worker (ya da Transform Rule'lu proxy) ile sunulup `Cache-Control` orada yazılır.
- **Temizlik:** `unused_images()` hiçbir kayıttan başvurulmayan anahtarları listeler. Dosyalar Storage API ile silinir; `storage.objects`'ten doğrudan silmeyi Supabase engeller.

### Trafik tahmini (ücretsiz plan: 5 GB önbelleksiz + 5 GB önbellekli / ay)

Varsayım: 600 aktif çalışan, 22 iş günü, günde 9 seçenek (3 ana + 3 kategori × 2). Ayda yaklaşık 60 farklı yemek dönüyor. Çalışan günde bir yemeğin detayını açıyor.

| Senaryo | Hesap | Aylık |
|---|---|---|
| Önbellek yok (en kötü) | 600 × 22 × (9 × 30 KB + 1 × 100 KB) | ~4,9 GB |
| Tarayıcı önbelleği (immutable) | cihaz başına (60 × 30 KB + 22 × 100 KB) ≈ 4 MB × 600 | ~2,4 GB |
| Bunun önbelleksiz kısmı | CDN'e ilk istek: ~100 görsel × ~130 KB × birkaç edge | < 0,1 GB |
| Veritabanı (RPC JSON) | `employee_week` ~8 KB × 2/gün × 600 × 22 | ~0,2 GB |

Sonuç: yaklaşık 2,4 GB önbellekli + 0,3 GB önbelleksiz trafik; ikisi de kotanın içinde. Safari'deki JPEG yedeği aynı bayt hedeflerini kullandığı için tahmin değişmez; `immutable` başlığı sayesinde sayfa yenilemede yeniden doğrulama isteği (304) de gitmez. Risk telefonların önbelleği silmesi; o durumda en kötü satıra yaklaşılır. Önlemler, sırayla: küçük görseli 320 px'e indirmek, menüde yalnızca seçili kategorinin görselini yüklemek, gerekirse görselleri Cloudflare R2'ye taşımak (çıkış ücretsiz).

## Ücretsiz plan riskleri ve önlemler

| Risk | Önlem |
|---|---|
| Supabase ücretsiz projesi 7 gün düşük aktivitede duraklar | Günlük keep-alive (`backup.yml`, secret'sız) |
| Ücretsiz planda otomatik yedek yok | Günlük `supabase db dump` → age ile şifreli GitHub artifact, 30 gün (repo public); bkz. `docs/runbooks/yedek-geri-yukleme.md` |
| Görsel trafiği 5 + 5 GB/ay | WebP, üç boyut, içerik hash'li immutable cache, Smart CDN; tahmin ~2,7 GB (bkz. Görseller); gerekirse R2 |
| Cloudflare Workers ücretsiz: 10 ms CPU / 3 MB | SSR yok; siteler statik/SPA (bkz. ADR 0001) |

## Kişisel veri ve saklama (#10)

Envanter `docs/kvkk/veri-envanteri.md`, kararlar ADR 0002 ve ADR 0004.

- `app.purge_old_data()` runs nightly with pg_cron: it adds login and firm code attempts older than two days to per-day failure counts (`app.login_failure_daily`, kept 90 days), deletes them and reports `missing_ip_failures` (#143), deletes expired sessions, selections older than `selection_retention_months` (default 24) and removed-choice notices of past days (#151).
- `anonymize_employee(id)`: catering admin only. First name, last name and last 4 digits are erased and the employee is deactivated. Final selections stay, so daily counts do not change; open ones are removed like on any deactivation (#151).
- Only `anonymize_employee` writes `anonymized_at` (#152). API roles have no INSERT or UPDATE privilege on that column (employees uses per-column grants for `anon`/`authenticated`; a new client-writable column needs its own grant). The `employees_anonymized_guard` trigger (BEFORE INSERT and UPDATE, hint `anonymized_readonly`) rejects any other role that sets it, such as `service_role`, and keeps anonymized rows frozen for everyone. Only the owner roles (`postgres`, `supabase_admin`) may insert an anonymized row, which a backup restore needs; on an anonymized row their only allowed change is completing its erasure (`app.repair_anonymized_employees()`, run by the migration and safe after a restore). Clients cannot upsert employees (`id` is insertable, not updatable); bulk writes go through `import_employees`. In `database.types.ts` the columns clients cannot write are `never` for Insert/Update, edited by hand; `database.types.test.ts` fails `pnpm typecheck` if a regeneration drops them.
- `public_settings()`: oturumsuz çağrılır, menü giriş ekranına aydınlatma metni bağlantısını (`kvkk_url`) verir. Metin anahtarı `menu.privacyNotice`.
