# Kişisel veri envanteri

Aroma Yemek ve sonraki her tenant için aynıdır. Hukuki metin değildir; aydınlatma metni ve VERBİS kaydı hazırlanırken kaynak olarak kullanılır. Kararlar: ADR 0002, ADR 0004.

## Veri sahipleri ve veriler

| Veri sahibi | Veri | Nerede | Amaç | Süre |
|---|---|---|---|---|
| Çalışan | Ad, soyad | `employees` | Girişte eşleşme, kutu etiketi | Silme talebine kadar, sonra anonimleştirilir |
| Çalışan | Telefonun son 4 hanesi | `employees.phone_last4` | Girişte ikinci doğrulama | Aynı |
| Çalışan | Yemek seçimleri | `selections` | Üretim, etiket, mutabakat | 24 ay (ayar) |
| Çalışan | Giriş denemesi: soyad anahtarı, IP özeti | `login_attempts` | Kaba kuvvet koruması | 90 gün |
| Çalışan | Hatalı firma kodu denemesi: IP özeti | `app.firm_code_attempts` | Firma kodu taramasına karşı | 1 gün |
| Çalışan | Oturum token özeti | `app.employee_sessions` | Oturum | Süre bitimi + 1 gün |
| Employee | Credential change record: which credential changed (last name, last 4, firm), who, when; no names or digits | `settings_audit` | Accountability, account security (#144) | Indefinite (employee id only) |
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
3. Seçimler adsız kalır; 24 ay sonunda günlük temizlik siler.

## Müşteriyle netleşecek

- Seçim saklama süresi 24 ay mı? (`open-questions.md` #13)
- Aydınlatma metnini kim yazacak ve hangi adreste yayınlanacak? (`open-questions.md` #14)
