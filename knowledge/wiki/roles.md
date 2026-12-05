# Roller

| Yetenek | Catering admin | Firma yetkilisi | Çalışan |
|---|---|---|---|
| Yemek kütüphanesi, paketler, haftalık menü | Tam | — | Yalnızca o günün kendi paketi (okuma) |
| Firmalar, QR, kontenjan | Tam | — | — |
| Çalışan ekle/çıkar | Tüm firmalar | Yalnızca kendi firması, kontenjan kadar | — |
| Günlük seçimler / mutfak listesi | Tam | — | — |
| Mutabakat raporu | Tüm firmalar | Yalnızca kendi firması | — |
| QR afişi ve firma kodu | Tüm firmalar; QR'ı yenileme | Yalnızca kendi firmalarının afişi (okuma) | Kodu elle girer |
| Firma logosu (#23) | Tüm firmalar (Firmalar detayı) | Yalnızca kendi firmaları (QR afişi sayfası) | Menüde "<Firma> için" rozetinde görür |
| Landing içeriği | Tam | — | — |
| Menü seçimi | — | — | Kapanış saatine kadar, kendi seçimi |

**Çokluk (4 Aralık 2026):** catering firmasının birden fazla yöneticisi, her abone firmanın birden fazla yetkilisi olabilir; bir kişi birden fazla firmada yetkili olabilir (`firm_admins` çoktan çoğa). Yönetim ekranı ve kurallar: #70. Kaynak: `raw/2026-12-04-yetkili-yonetimi.md`.

**Yönetici yönetimi kuralları (#70, veritabanında):** ekleme/çıkarma yalnızca catering yöneticisi (`grant_admin`, `revoke_firm_admin`, `remove_admin`); var olan hesabı başka firmaya eklemek davet göndermez; son catering yöneticisi kaldırılamaz; kişi kendini kaldıramaz; catering yöneticisine firma bağı kurulmaz (zaten hepsini görür); her değişiklik `settings_audit`'te. Ayrıntı: `docs/architecture.md › Yönetici yönetimi`.

Giriş: catering admin ve firma yetkilisi kendi kullanıcılarıyla e-posta + şifre (ADR 0002); firma yetkilisi davetle oluşturulur.

Uygulama (#6): `profiles.role` (`catering_admin` | `firm_admin`) + `firm_admins(user_id, firm_id)`; yardımcılar `app.is_catering_admin()`, `app.firm_ids()`. Ayrıntı: `docs/architecture.md › Roller › Uygulama`.

Matristen ince farklar (kodda böyle): firma yetkilisi kendi firma satırını ve kendi firmasının seçimlerini **okur** (mutabakat için), yazamaz. Çalışanı silemez, pasife alır. Kullanıcılar yalnızca davetle oluşur (`invite-user`).

Çalışan Supabase Auth kullanıcısı değildir; JWT de almaz. Girişi ve bütün işlemleri token'lı RPC'lerden geçer: `employee_login`, `employee_week`, `employee_select`, `employee_logout` (ADR 0003).

Employee sessions (#144): admins end every session of an employee with `sign_out_employee` (catering admin: all firms; firm admin: own firms). Sessions also end when the employee is deactivated, their last name, last 4 digits or firm changes, or their firm is deactivated or its QR is rotated (owner decision of 2026-12-05); reactivation does not revive them.

Kaynak: `knowledge/raw/2026-12-03-musteri-gereksinimleri.md`, `knowledge/raw/2026-12-03-kararlar.md`.
