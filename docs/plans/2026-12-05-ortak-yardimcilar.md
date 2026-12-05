# Plan — Ortak yardımcılar ve Safari'de görsel yükleme (#73, #8)

## Kararlar

- **Görsel modülü yeri:** `apps/admin/src/shared/images` (admin içi paylaşılan klasör). Yükleyen yalnızca admin (yemek, paket, landing editörü ve firma logosu admin ekranları); menü ve landing görseli yalnızca gösterir. `@cma/supabase/images` adres sözleşmesi olarak kalır (menü paketine girer, küçük tutulur): anahtardan biçim, dosya adı, `imageUrl`, `imageSrcSet`. Yükleme kodu (canvas, supabase-js Storage) bu yüzden pakete değil admin'e; ayrı bir `@cma/media` paketi gereksiz katman olurdu.
- **Safari:** WebP üretilemezse JPEG (fotoğraf bucket'ları) / PNG (logo, marka). Biçim anahtarın sonunda (`<hash>-jpg`); kolon, RLS, `set_firm_logo`, `unused_images` değişmez, eski görseller kırılmaz. Migration yalnızca `allowed_mime_types`. WASM kodlayıcı reddedildi: bağımlılık, admin CSP'sine `'wasm-unsafe-eval'`, tembel yükleme karmaşası; sunucuda dönüştürme reddedildi: Edge Function CPU sınırı ve çift trafik. Bağımlılık eklenmedi.
- **Önbellek başlığı:** ham bayt gövde + `cache-control: public, max-age=31536000, immutable` başlığı; Storage ikili yüklemede başlığı olduğu gibi saklıyor (supabase/storage kaynağı). Blob/FormData yolu yalnızca `max-age` yazabiliyordu.
- **Kural → uyarı:** `shared/menuRules.ts › menuWarnings(rules, items, days)`; `checkDay` ve haftalık menünün kopyası silindi. Davranış birleşimi: farklı yemek sayılır (paketlerdeki gibi), kuralı olmayan paket uyarı üretmez (haftalık menüdeki gibi).
- **`useText`:** saf `createText` (`@cma/i18n`, test edilir) + `useLocaleText` (`@cma/i18n/react`). Admin'de tenant'a bağlı `shared/useText.ts`; ekrana özel biçimler (haftalık menü gün adları, yönetici son giriş) bunun üstüne. `@cma/ui`'ya konmadı: ui paketi i18n'e bağımlı değil, bağımlılık eklemek lockfile değiştirir.
- **`useNarrow`:** `@cma/ui` (`useMediaQuery`, `useNarrow`, `NARROW_QUERY`); üç kopya silindi.
- **Hata metinleri:** ortak `admin-images` sözlüğü (`admin.images.errors.*`); ekran sözlüklerindeki görsel hata kopyaları silindi.

## Testler

- Vitest: kırpma (kare + 4:3 + 16:9 birleşik), biçim seçimi, kalite merdiveni (sahte kodlayıcıyla; WebP yerine PNG dönen tarayıcı), içerik anahtarı, kaynak denetimi, hata eşleme; adres sözleşmesi (`-jpg`, `-png`); `menuWarnings` (iki eski test dosyasının bütün durumları); `createText`; `useMediaQuery`.
- Playwright: 5 MB üstü gerçekçi JPEG → 1200 ≤ 250 KB, 400 ≤ 40 KB; Safari taklidi (`toBlob` WebP isteğine PNG döner) yemek ve paket ekranında JPEG yükler, anahtar `-jpg`, kart `.jpg` ister; yükleme başlığı `immutable`.
- pgTAP: bucket türleri ve sınırları; `-jpg`/`-png` anahtarlı nesneler `unused_images` ve `set_firm_logo` ile çalışır.
- Mutasyon: kalite merdiveni tek basamak → 5 MB testi düşer (1200 = 310 KB); WebP algısı yok sayılınca Safari testleri düşer; başlık kaldırılınca e2e düşer; kural kopyasında tekilleştirme ve "kural yok" koruması bozulunca Vitest düşer.
