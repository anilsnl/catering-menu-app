# ADR 0003 — Çalışan oturumu: özel JWT yerine veritabanı RPC'leri ve opak token

- Durum: Kabul edildi
- Tarih: 2026-12-04
- Değiştirdiği: `docs/architecture.md › Çalışan girişi` (önceki taslak: Edge Function `employee-login` + özel JWT), issue #7 kapsamı

## Bağlam

İlk taslakta çalışan girişi bir Edge Function'dı. Fonksiyon `role=employee`, `firm_id` ve `employee_id` claim'li kısa ömürlü bir JWT üretecek, menü okuma ve seçim yazma RLS ile bu claim'lere bağlanacaktı.

Bunun bedeli:
- Projenin JWT imzalama anahtarını bir Edge Function'a vermek ya da ayrı bir anahtar yönetmek gerekir. Supabase asimetrik imzalama anahtarlarına geçerken bu yol kırılgan.
- Oturum iptali yoktur: çalışan pasife alınsa ya da cihaz kaybolsa bile token süresi dolana kadar geçerlidir.
- Deneme sınırı, kayıt ve eşleşme bir fonksiyon ile veritabanı arasında bölünür; tutarlılık için ek kilit gerekir.
- Edge Function soğuk başlatması girişe gecikme ekler.

## Karar

Çalışan Supabase Auth kullanıcısı değildir ve JWT almaz. Giriş ve sonraki her işlem `public` şemasındaki **security definer** fonksiyonlardan geçer. `anon` bu fonksiyonları çağırabilir; tablolara erişimi yoktur.

| RPC | Ne yapar |
|---|---|
| `employee_login(firm_slug, qr_token, last_name, last4, remember)` | Deneme sınırı, eşleşme, kayıt; başarılıysa opak token |
| `employee_week(token, week_start)` | Firmanın paketinin yayınlanmış haftası ve çalışanın seçimleri |
| `employee_select(token, day, category_id, dish_id)` | Seçim yap, değiştir, kaldır (`dish_id` null) |
| `employee_logout(token)` | Oturumu siler |
| `firm_login_info(slug, qr_token)` | Giriş ekranı için firma adı, logosu ve aydınlatma metni bağlantısı; QR yanlışsa `invalid`, firma pasifse `inactive` (#20) |

- **Token:** 32 bayt rastgele değer, hex. İstemci saklar; veritabanında yalnızca sha256 özeti tutulur (`app.employee_sessions`). Süre 14 saat; "bu cihazda hatırla" ile 30 gün.
- **Oturum geçerliliği:** Her çağrıda süre, çalışanın ve firmanın aktifliği kontrol edilir. Pasife alma oturumu anında düşürür.
  - Amendment (#144): revocation is permanent. Deactivating an employee, changing their `last_name`, `phone_last4` or `firm_id`, or deactivating their firm or rotating its QR (owner decision of 2026-12-05) deletes the session rows, so reactivation does not revive old tokens. Admins can end every session of an employee with `sign_out_employee(id)` (employees RLS scope). Credential changes, QR rotations and sign-outs are recorded in `settings_audit` without the credential or token values. `employee_login` locks the matched employee row until it commits (#142), so a login in flight cannot slip a session past a revocation.
- **QR:** Giriş `firms.qr_token` ister. QR yenilenince eski QR ile giriş yapılamaz.
- **Deneme sınırı:** Her ikisi de `tenant_settings`'ten.
  - (firm, last name): when failures within the window reach `login_max_attempts`, the key is locked for `login_lock_minutes`.
  - Amendment (#142): successful logins no longer reset the (firm, last name) count, because every employee with that last name shares the key. A long window also applies: 4 × `login_max_attempts` failures within 24 hours lock the key for up to 24 hours.
  - IP: firma ve soyaddan bağımsız, aynı pencerede 4 katı hata.
  - Kilitliyken deneme yazılmaz; böylece kilit sonsuza kadar uzatılamaz. Paralel istekler için advisory lock kullanılır.
  - Amendment (#143): per-firm and global failure budgets, IP buckets and bounded storage. See "Amendment (#143): throttling budgets" below.
- **IP:** `cf-connecting-ip` (yoksa X-Forwarded-For'un ilki), `app.config`'teki tenant tuzuyla sha256. Düz IP saklanmaz.
  - Amendment (#143): only `cf-connecting-ip` is read, never X-Forwarded-For; IPv6 is bucketed by /64; a request without a usable address falls into one shared bucket instead of skipping the IP check.
- **Kullanıcı varlığı sızmaz:** Soyadın mı 4 hanenin mi yanlış olduğu, çalışanın pasif olduğu, çakışma ve yanlış QR aynı `invalid_credentials` yanıtını verir. Eşleşme tek sorguda yapılır. Çakışmalar yönetici tarafında `employee_login_conflicts` görünümünde görünür.
- **Hatalar exception değil JSON'dur:** `{ok:false, error}`. Exception işlemi geri alacağından başarısız deneme kaydı da silinirdi. Seçim kuralları (`validate_selection` trigger'ı) yine veritabanında; RPC ipucunu (`hint`) hata koduna çevirir.
- **429:** RPC HTTP 200 ile `{error:'locked', retry_after}` döner; arayüz bunu 429 gibi gösterir.

## Sonuçlar

- Anahtar yönetimi yok; oturum iptal edilebilir; giriş tek bir veritabanı çağrısı.
- Supabase güvenlik denetçisi bu dört fonksiyon için "anon security definer" uyarısı verir. Bu bilinçli bir seçimdir; fonksiyonlar yalnızca token'la doğrulanmış çalışanın kendi verisine dokunur.
- Menü uygulaması Supabase istemcisini yalnızca `rpc()` için kullanır; RLS politikalarına çalışan için ek kural gerekmez.
- Ölçek: her istekte oturum tablosuna bir indeksli okuma. Tenant başına yüzlerce çalışan için önemsiz.
- Testler: `supabase/tests/database/employee_auth.test.sql`.

## Amendment (#143): throttling budgets

Date: 2026-12-05. Source: retroactive security review (#137). Migration `20261205211241_login_throttling.sql`, tests `supabase/tests/database/login_throttling.test.sql`.

### Client IP

PostgREST passes the HTTP request headers to Postgres as the `request.headers` setting (a JSON object). A Supabase project's API is served through Cloudflare, which sets `cf-connecting-ip` to the address of the TCP connection that reached it and sends it to the origin. That is the only header `app.request_ip_hash()` reads:

- `X-Forwarded-For` is never read. Its first entry is whatever the client sent (a spoofed value arrives as `spoofed, <real address>`), so the old fallback let a client pick its own bucket.
- `X-Real-IP` and `CF-Connecting-IPv6` are not read either: Cloudflare sets them only in some modes, and otherwise a client-sent value can pass through.
- Requests from someone else's Cloudflare Worker arrive with Cloudflare's fixed worker address (`2a06:98c0:3600::103`), so they all share one bucket.
- Buckets: IPv4 by full address; IPv6 by /64, because one subscriber (a phone on mobile data, a home line, a cloud VM) usually gets a whole /64 and can rotate through it at no cost. IPv4-mapped IPv6 addresses count as their IPv4 address.
- A missing or malformed address (local development, a direct connection that bypasses the gateway, a header change on Supabase's side) is one shared bucket, `unknown`. The IP budget is never skipped. If the header ever disappears in production, all logins share one IP budget and lock early. That shows up as lock complaints, not as a silent bypass. To check, compare the stored hashes with the `unknown` bucket. From the SQL editor, where there are no request headers, `select count(*) filter (where ip_hash = app.request_ip_hash()) from public.login_attempts` counts the attempts in that bucket.
- The bucket is stored as a sha256 hash salted with `app.config.ip_hash_salt`, as before.

Residual risk: if Supabase's origin could be reached without going through Cloudflare, the header could be forged. SQL cannot detect that. The per-firm and global budgets below bound the damage either way.

### Budgets

N = `tenant_settings.login_max_attempts` (default 5), W = `login_lock_minutes` (default 15). Only failures count. A budget that is exhausted refuses the attempt with `{error:'locked', retry_after}` and nothing is stored, so the lock ends when the oldest counted failure leaves the window. `retry_after` is now exactly that time; before, it was the time until the newest failure left the window.

| Function | Budget | Limit | At the defaults |
|---|---|---|---|
| `employee_login` | (firm, last name) | N per W, 4N per 24 h (#142) | 5 / 15 min, 20 / day |
| | IP bucket | 4N per W | 20 / 15 min |
| | firm | 20N per W | 100 / 15 min |
| | global | 50N per W | 250 / 15 min |
| `firm_code_login` | IP bucket | 4N per W | 20 / 15 min |
| | global | 25N per W | 125 / 15 min |

The two functions serialize their own calls with one transaction-level advisory lock each, so parallel requests cannot overrun a budget. Each call holds the lock for a few index lookups, about 2 ms with 100,000 stored attempts.

### Trade-off: bounding brute force vs. a cheap lock-out

Every shared budget is also a lock-out lever: whoever exhausts it locks out everyone it covers. The limits are set so that each wider lock costs more to trigger than the narrower one below it, and so that legitimate traffic (employees mistyping now and then; sessions last 14 hours or 30 days) stays far below every limit.

- **Firm (20N).** This bounds distributed guessing against one firm. It counts only failures against that firm, which needs the firm's slug and QR token. Holding a firm locked takes at least five IP buckets failing continuously (20N / 4N). There is no 24-hour firm window: one insider with a single address could fill one in about 2.5 hours and lock the whole firm for a day. The per-account bound stays the (firm, last name) long window: at most 4N guesses per day at one key's 10,000 possible last-4 values.
- **Global (50N).** This bounds guessing across the tenant. It counts only failures against known firms. A firm stops contributing once its own budget is full, so a global lock needs valid QR tokens of at least three firms and at least 13 IP buckets. A single firm's insider cannot lock out the other firms. Failures with a wrong firm link are not stored and do not count. The slug and QR token pair is 122 random bits, and `firm_login_info` already says whether a pair is valid, so storing those failures would only let anyone fill the table.
- **Firm code global (25N).** Firm codes have 30 bits. 125 failures per 15 minutes is about 12,000 a day. Against 50 firms, that finds a valid code about once in five years of continuous scanning, and the attacker still needs a last name and last 4 digits. Anyone with at least seven IP buckets can trigger this lock (a wrong code names no firm). The impact is limited: it disables only the code path for one window, while scanning the QR code, links that already carry the token, and open sessions keep working. A wrong code identifies no firm, so this function has no per-firm budget. The firm budget applies at the next step, `employee_login`.
- While locked, every attempt in scope is refused, including one with correct credentials. Letting correct credentials through would turn the lock into an oracle.

### Storage

- `employee_login` stores only failures against a known firm: no successes, no wrong firm links. While any budget refuses attempts, nothing is stored. So the global budgets cap the rows written: at most 50N per window for login attempts and 25N for firm codes.
- The nightly `app.purge_old_data()` keeps raw attempts (last name key, IP bucket hash) for two days, longer than the longest window. It then adds them to `app.login_failure_daily` (tenant-local day, source, firm id or null, count) and deletes them. The daily counts contain no personal data and are kept 90 days for security review, the former retention of the raw rows. Success rows written before #143 are deleted without being counted.
