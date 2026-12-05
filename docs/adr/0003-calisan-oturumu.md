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
- **IP:** `cf-connecting-ip` (yoksa X-Forwarded-For'un ilki), `app.config`'teki tenant tuzuyla sha256. Düz IP saklanmaz.
- **Kullanıcı varlığı sızmaz:** Soyadın mı 4 hanenin mi yanlış olduğu, çalışanın pasif olduğu, çakışma ve yanlış QR aynı `invalid_credentials` yanıtını verir. Eşleşme tek sorguda yapılır. Çakışmalar yönetici tarafında `employee_login_conflicts` görünümünde görünür.
- **Hatalar exception değil JSON'dur:** `{ok:false, error}`. Exception işlemi geri alacağından başarısız deneme kaydı da silinirdi. Seçim kuralları (`validate_selection` trigger'ı) yine veritabanında; RPC ipucunu (`hint`) hata koduna çevirir.
- **429:** RPC HTTP 200 ile `{error:'locked', retry_after}` döner; arayüz bunu 429 gibi gösterir.

## Sonuçlar

- Anahtar yönetimi yok; oturum iptal edilebilir; giriş tek bir veritabanı çağrısı.
- Supabase güvenlik denetçisi bu dört fonksiyon için "anon security definer" uyarısı verir. Bu bilinçli bir seçimdir; fonksiyonlar yalnızca token'la doğrulanmış çalışanın kendi verisine dokunur.
- Menü uygulaması Supabase istemcisini yalnızca `rpc()` için kullanır; RLS politikalarına çalışan için ek kural gerekmez.
- Ölçek: her istekte oturum tablosuna bir indeksli okuma. Tenant başına yüzlerce çalışan için önemsiz.
- Testler: `supabase/tests/database/employee_auth.test.sql`.
