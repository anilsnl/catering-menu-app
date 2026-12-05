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
  - Amendment (#143): at most five active sessions per employee; a new login deletes all but the newest four.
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

Date: 2026-12-05. Source: retroactive security review (#137) and the PR #206 review. Migration `20261205211241_login_throttling.sql`, tests `supabase/tests/database/login_throttling.test.sql`.

### Client IP

PostgREST passes the HTTP request headers to Postgres as the `request.headers` setting (a JSON object). A Supabase project's API is served through Cloudflare, which sets `cf-connecting-ip` to the address of the TCP connection that reached it. Supabase's API gateway logs record this header. `app.request_ip_hash()` reads only this header:

- `X-Forwarded-For` is never read. Cloudflare appends to it rather than replacing it, so its first entry is whatever the client sent (a spoofed value arrives as `spoofed, <real address>`). The old fallback let a client pick its own bucket. A rightmost-hop fallback is not used either. While `cf-connecting-ip` is present, the rightmost hop equals it and adds nothing. Once `cf-connecting-ip` is gone, the proxy chain has changed, and the rightmost hop may be a shared gateway or Cloudflare egress address, or a value the client wrote.
- `X-Real-IP` is not read: Supabase's gateway sets it, and it is not part of Cloudflare's contract. `CF-Connecting-IPv6` is not read either: Cloudflare sets it only in Pseudo IPv4 mode.
- Requests from someone else's Cloudflare Worker arrive with Cloudflare's fixed worker address (`2a06:98c0:3600::103`), so they all share one bucket.
- Buckets: IPv4 addresses by full address. IPv6 by /64, because one subscriber usually gets a whole /64 and can rotate through it. IPv4-mapped IPv6 addresses count as their IPv4 address.
- **Missing IP.** A missing or malformed address is one shared bucket, `unknown`. The IP check is never skipped. Behind Cloudflare no client can reach this bucket on purpose, and anyone who could bypass Cloudflare could forge the header anyway. So the bucket gets the firm budget (20N) instead of 4N. If the platform ever stops sending the header, protection degrades to the shared firm and global budgets rather than to a tenant-wide lock-out after 20 typos. The nightly purge reports `missing_ip_failures`, the failures of the last 24 hours in that bucket, in `cron.job_run_details`. More than a handful means the header is gone.
- The bucket is stored as a sha256 hash salted with `app.config.ip_hash_salt`, as before.
- **Check after deploy**, in Log Explorer › API gateway logs:
  - RPC calls carry `request.headers.cf_connecting_ip`;
  - a request from an IPv6 client shows an IPv6 address, not a `240.0.0.0/4` one, which would mean Cloudflare's Pseudo IPv4 "Overwrite Headers" mode is on. If such addresses appear, open an issue to bucket them by `cf-connecting-ipv6` /64.

Residual risk: if Supabase's origin could be reached without going through Cloudflare, the header could be forged. SQL cannot detect that. The per-firm and global budgets bound the damage either way.

### Budgets

N = `tenant_settings.login_max_attempts` (default 5), W = `login_lock_minutes` (default 15). Only failures count. When a budget is exhausted, every attempt in its scope gets `{error:'locked', retry_after}`, even with correct credentials (otherwise the lock would be an oracle), and nothing is stored. The lock therefore ends when the oldest counted failure leaves the window. `retry_after` is exactly that time; before #143 it was the time until the newest failure left the window.

| Function | Budget | Limit | At the defaults |
|---|---|---|---|
| `employee_login` | (firm, last name) | N per W, 4N per 24 h (#142) | 5 / 15 min, 20 / day |
| | IP bucket | 4N per W; missing-IP bucket 20N | 20 / 15 min; 100 |
| | firm | 20N per W | 100 / 15 min |
| | global | 50N per W | 250 / 15 min |
| `firm_code_login` | IP bucket | 4N per W; missing-IP bucket 20N | 20 / 15 min; 100 |
| | global | 25N per W | 125 / 15 min |

A wrong firm code names no firm, so `firm_code_login` has no per-firm budget. The firm budget applies at the next step, `employee_login`, where the firm is known.

Locking:

- `employee_login` matches the employee (`FOR SHARE`, #142/#144) first, then takes a transaction-level advisory lock. It takes the lock only when the firm is known, because only those calls write. So parallel requests cannot overrun a budget. A login that waits for an admin's row lock no longer holds up every other login: before this change, an unrelated login waited 3 s behind a 4 s employee update, and with Supabase's 3 s `statement_timeout` for `anon` it would have failed. Calls with a wrong firm link take no lock.
- `firm_code_login` serializes on its own advisory lock.
- Each lock is held for a few index lookups (about 2 ms with 100,000 stored attempts).

### Trade-off: bounding brute force vs. lock-out

Every shared budget is also a lock-out lever: whoever exhausts it locks out everyone it covers, including employees with correct credentials who have no live session and need to choose before the cutoff.

IP buckets cost an attacker almost nothing. One routed IPv6 /48, free from tunnel brokers and standard at many hosts, is 65,536 /64 buckets, and residential IPv4 proxies are cheap. So in practice the per-IP budget limits only careless attackers. Realistic costs of a lock-out:

- **One firm:** one firm's poster (QR code or firm code; `firm_code_login` returns the token) and about 100 failed requests per 15 minutes keep that firm locked.
- **Every firm:** three firms' posters and about 250 failed requests per 15 minutes keep sign-in locked for every firm.
- **Firm-code entry:** about 125 requests per 15 minutes, with no secret at all, keep firm-code entry locked for the whole tenant. QR scanning, links that already carry the token, and open sessions keep working.

What the budgets buy:

- **Firm (20N):** at most 100 guesses per 15 minutes against one firm, however many addresses are used. There is no 24-hour firm window: it would let the same attacker lock a firm for a day. Per account, the (firm, last name) long window still allows at most 4N guesses a day against 10,000 possible last-4 values.
- **Global (50N):** at most 250 guesses per 15 minutes tenant-wide. A firm stops contributing once its own budget is full, so a single firm's poster cannot lock the other firms.
- **Firm code (25N):** at most 125 guesses per 15 minutes at 30-bit codes, about 12,000 a day. Against 50 firms, that finds a valid code about once in five years of continuous scanning, and the attacker still needs a last name and last 4 digits.
- **Wrong firm links** are not stored and do not count. The slug and QR token pair is 122 random bits, and `firm_login_info` already says whether a pair is valid, so storing those failures would only let anyone fill the table.

These are the budgets the issue asked for. Their lock-out cost is low. Until the planned mitigation below is in place, this needs the owner's explicit acceptance (a waiver recorded on PR #206).

### Planned mitigation (follow-up issue)

- **Device-cookie exemption** (OWASP "Slow Down Online Guessing Attacks with Device Cookies"). A device that has signed in successfully keeps signing in while the firm or global budget is locked. Proof: a valid remember-me session, or a signed device cookie issued at a past successful login for that (firm, last name). The device stays under its own key's budget. A lock-out then hurts only devices that have never signed in. Most employees are on remembered devices (30-day sessions, remember-me on by default), so most of them keep working.
- **Alerting:** notify the catering admin when a firm or the global budget trips, or when `missing_ip_failures` is non-zero, so a sustained attack or a lost header is seen within minutes instead of through complaints.

### Storage

- `employee_login` stores only failures against a known firm: no successes, no wrong firm links. Nothing is stored while any budget refuses attempts. The global budgets therefore cap the rows written: at most 50N per window for login attempts and 25N for firm codes.
- The nightly `app.purge_old_data()` keeps raw attempts (last name key, IP bucket hash) for two days, longer than the longest window. It then adds them to `app.login_failure_daily` (tenant-local day, source, firm id or null, count) and deletes them. The daily counts contain no personal data and are kept 90 days for security review, the former retention of the raw rows. Success rows written before #143 are deleted without being counted.
- Sessions: a login keeps at most five active sessions per employee. It deletes expired sessions and all but the newest four before adding its own. Successful logins therefore cannot grow `app.employee_sessions` without bound either; a sixth device signs the oldest one out.
