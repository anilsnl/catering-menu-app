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

Uygulama: `profiles.role` (`catering_admin` | `firm_admin`) + `firm_admins(user_id, firm_id)`. Çalışan Supabase Auth kullanıcısı değildir; `employee-login` Edge Function'ı `firm_id` ve `employee_id` claim'li kısa ömürlü JWT verir. Tüm kurallar RLS ile uygulanır.

Kaynak: `knowledge/raw/2026-12-03-musteri-gereksinimleri.md`.
