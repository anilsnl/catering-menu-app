# Kişisel veri envanteri

Aroma Yemek ve sonraki her tenant için aynıdır. Hukuki metin değildir; aydınlatma metni ve VERBİS kaydı hazırlanırken kaynak olarak kullanılır. Kararlar: ADR 0002, ADR 0004.

## Veri sahipleri ve veriler

| Veri sahibi | Veri | Nerede | Amaç | Süre |
|---|---|---|---|---|
| Çalışan | Ad, soyad | `employees` | Girişte eşleşme, kutu etiketi | Silme talebine kadar, sonra anonimleştirilir |
| Çalışan | Telefonun son 4 hanesi | `employees.phone_last4` | Girişte ikinci doğrulama | Aynı |
| Çalışan | Yemek seçimleri | `selections` | Üretim, etiket, mutabakat | 24 ay (ayar) |
| Employee | Removed-choice notice: day, category, dish (#151) | `app.selection_notices` | Tell the employee to choose again after a menu change | Until the day's cutoff; deleted the next night |
| Employee | Failed login against a known firm (#143): last name key, IP bucket hash (IPv4 address or IPv6 /64, salted); successful logins are not stored | `login_attempts` | Brute-force protection | 2 days, then counted per day and deleted |
| Employee | Failed firm code attempt: IP bucket hash (salted) | `app.firm_code_attempts` | Protection against firm code scanning | 2 days, then counted per day and deleted |
| None (aggregate) | Failure counts per day and firm (#143): no names, digits or IP data | `app.login_failure_daily` | Security review | 90 days |
| Çalışan | Oturum token özeti | `app.employee_sessions` | Oturum | Süre bitimi + 1 gün |
| Çalışan | Employee change record (#144): employee id; which credential changed (last name, last 4: no values), old and new firm id, number of sessions ended by an admin sign-out; who made the change and when | `settings_audit` | Accountability, account security | Until the employee is anonymized; anonymization deletes these entries and keeps one (employee id, who, when) <!-- language-check: allow (data-subject label shared with the other rows) --> |
| Catering / firma yetkilisi | E-posta, şifre özeti | Supabase Auth | Yönetim girişi | Hesap silinene kadar |
| Catering / firma yetkilisi | Ayar değişikliği kaydı | `settings_audit` | Hesap verebilirlik | Süresiz (kişisel veri yalnızca kullanıcı kimliği) |

Tam telefon numarası, TC kimlik no, e-posta ya da doğum tarihi çalışandan **alınmaz**. Excel içe aktarma `phone` sütununu reddeder.

## Aktarımlar

| Alıcı | Ne | Neden |
|---|---|---|
| Supabase (AB, eu-west-1) | Tüm veritabanı | Barındırma |
| Cloudflare | Landing ve uygulama dosyaları; kişisel veri yok | Barındırma |
| GitHub Actions | age ile şifreli yedek, 30 gün | Felaket kurtarma |

Yurt dışı aktarım olduğu için aydınlatma metninde belirtilmeli.

## Teknik tedbirler

- Yetki veritabanında (RLS ve security definer fonksiyonlar); firma yetkilisi yalnızca kendi firmasını görür.
- Çalışan girişinde deneme sınırı ve kilit; IP yalnızca özet olarak tutulur.
- Service role key yalnızca GitHub Environment'ta.
- Yedekler şifreli; anahtar repoda yok.

## Silme talebi akışı

1. Talep firmaya ya da catering'e gelir.
2. Catering yöneticisi admin panelinde çalışanı anonimleştirir (`anonymize_employee`).
   - `anonymize_employee` also deletes the employee's entries in `settings_audit` (credential changes, firm moves, sign-outs); only the record of the anonymization itself (employee id, who, when) remains (#144).
3. Seçimler adsız kalır; 24 ay sonunda günlük temizlik siler.

## Müşteriyle netleşecek

- Seçim saklama süresi 24 ay mı? (`open-questions.md` #13)
- Aydınlatma metnini kim yazacak ve hangi adreste yayınlanacak? (`open-questions.md` #14)
