# Firma kodu, QR afişi ve Firmalar ekranı (#77, #15)

İki PR: önce veri (#77, `77-firma-kodu`), sonra ekranlar (#15 + #77, `15-firmalar-qr`, veri dalının üstünde).

## 1. Veri (#77)

- `firms.short_code`: 6 hane Crockford base32, büyük harf ve tiresiz saklanır, benzersiz, biçim `check` ile. Mevcut firmalar migration'da doldurulur.
- Trigger `firms_short_code`: eklemede verilmezse üretir; `qr_token` değişince (her yoldan) yeniden üretir; token değişmeden kod değişirse `short_code_readonly`.
- `rotate_firm_qr(firma)`: yalnızca catering yöneticisi; yeni token + yeni kod döner.
- `firm_code_login(kod)`: anonim; normalize (tire, boşluk, küçük harf, uzun tire, O → 0, I/L/ı/İ → 1); `{ok, slug, qr_token}` ya da `invalid` / `inactive` (firm_login_info ile aynı) ya da `locked` (IP başına hatalı deneme sınırı; kod 30 bit).
- Yetki: firma yetkilisi kendi firma satırını zaten okuyor (RLS); pgTAP ile kod ve token için sabitlenir.
- İstemci: `@cma/supabase/firm-code` (normalize, `XXX-XXX` biçimi, yazarken otomatik tire, `/k/<kod>` çözümü, test verisi için rastgele kod). Vitest alfabeyi ve eşlemeyi migration ile karşılaştırır.
- Testler önce: `supabase/tests/database/firm_short_code.test.sql`, `packages/supabase/src/firm-code.test.ts`.

## 2. Menü (#77)

- QR okut ekranına tek alanlı "Firma kodunu gir" formu (büyük, `inputmode="text"`, `autocapitalize="characters"`, otomatik tire). Geçerli kod → `firm_code_login` → `/<slug>?q=<qr>` (normal giriş ekranı token'ı saklar ve adresten siler).
- `/k/:kod`: aynı çözümleme, tembel yüklenen küçük sayfa; hata ekranları giriş ekranıyla aynı metinler (`invalid`, `inactive`), `locked` geri sayımı.
- Menü bütçesi 120 KB korunur.

## 3. Afiş bileşeni (admin, #15 + #77)

- `features/firms/poster/`: A4 dikey, açık zemin; tenant logosu ve adı, firma adı, ≥ 8 cm QR (ortada tenant ikonu; hata düzeltme `H`), 3 adım, alt bilgi `menu.<domain>` + `XXX-XXX`. Afiş dili tenant dillerinden seçilir (`t(key, { lng })`).
- Ekranda ölçekli önizleme; `@media print` + `@page { size: A4 }` ile tek sayfa. QR SVG (`uqr`, tembel yüklenir).
- "Yazdır / PDF olarak kaydet": `window.print()`. "PNG indir": canvas, merkezde ikon.

## 4. Catering Firmalar ekranı (#15)

- Liste (baş harf, paket, kontenjan çubuğu, durum) + detay paneli (masaüstünde sağda, telefonda alt sayfa).
- Detay: QR + PNG + afiş, giriş adresi + kopyala, firma kodu, alanlar (ad, slug, paket, kontenjan ≥ aktif çalışan, kapanış saati boşsa varsayılan, teslim saati, aktif), firma yetkilileri (liste + `features/admins` AddForm ile ekleme, `/yoneticiler?firma=`), "QR'ı yenile" (onaylı).
- Firma logosu kapsam dışı (#73 ortak görsel modülü, #23).

## 5. Firma yetkilisi "QR afişi" (#77)

- `navigation.ts`: `qrPoster` → `/qr-afisi`, yalnızca firma yetkilisi; ana sözlükte `admin.nav.qrPoster`.
- Seçili firma `useSelectedFirm()`; satır RLS ile.

## Testler

- pgTAP: kod, yenileme, normalize, yetki, deneme sınırı.
- Vitest: normalize ve kod üretimi; ekran mantığı (slug, kontenjan).
- e2e admin: Firmalar ekranı, QR yenileme, afiş (ekran + baskı: tek sayfa, QR ≥ 8 cm), firma yetkilisi afişi, axe, 390 px, duyurular, ekran görüntüleri.
- e2e menü: kod elle (tireli, tiresiz, küçük harf), `/k/:kod`, eski kod geçersiz, axe, 390 px.
- Mutasyon: en az bir.
