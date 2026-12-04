# Roller

| Yetenek | Catering admin | Firma yetkilisi | Çalışan |
|---|---|---|---|
| Yemek kütüphanesi, paketler, haftalık menü | Tam | — | Yalnızca o günün kendi paketi (okuma) |
| Firmalar, QR, kontenjan | Tam | — | — |
| Çalışan ekle/çıkar | Tüm firmalar | Yalnızca kendi firması, kontenjan kadar | — |
| Günlük seçimler / mutfak listesi | Tam | — | — |
| Mutabakat raporu | Tüm firmalar | Yalnızca kendi firması | — |
| Landing içeriği | Tam | — | — |
| Menü seçimi | — | — | Kapanış saatine kadar, kendi seçimi |

Giriş: catering admin ve firma yetkilisi kendi kullanıcılarıyla e-posta + şifre (ADR 0002); firma yetkilisi davetle oluşturulur.

Uygulama (#6): `profiles.role` (`catering_admin` | `firm_admin`) + `firm_admins(user_id, firm_id)`; yardımcılar `app.is_catering_admin()`, `app.firm_ids()`. Ayrıntı: `docs/architecture.md › Roller › Uygulama`.

Matristen ince farklar (kodda böyle): firma yetkilisi kendi firma satırını ve kendi firmasının seçimlerini **okur** (mutabakat için), yazamaz. Çalışanı silemez, pasife alır. Kullanıcılar yalnızca davetle oluşur (`invite-user`).

Çalışan Supabase Auth kullanıcısı değildir; JWT de almaz. Girişi ve bütün işlemleri token'lı RPC'lerden geçer: `employee_login`, `employee_week`, `employee_select`, `employee_logout` (ADR 0003).

Kaynak: `knowledge/raw/2026-12-03-musteri-gereksinimleri.md`, `knowledge/raw/2026-12-03-kararlar.md`.
