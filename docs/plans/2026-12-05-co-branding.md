# Co-branding: catering logosu + firma rozeti, firma logosu yükleme (#23)

Tek PR, şema değişikliği yok: `firms.logo_path`, `set_firm_logo`, `firm-logos` bucket'ı ve politikaları #8'de var; menü logoyu `firm_login_info` ve `employee_login`'den zaten alıyor.

## Kararlar

- **Zemin bilgisi anahtarda.** Firma logosunun koyu ya da açık zeminde okunup okunmadığı yüklemede piksellerden hesaplanır (WCAG 1.4.11, grafik ≥ 3:1; kendi zemini olan opak logo her yerde okunur) ve biçim gibi anahtara yazılır: `<firma>/<hash>_light[-png]` (koyu ekranda açık kapsül), `<firma>/<hash>_dark[-png]` (kâğıtta koyu kapsül). İçeriğin özelliği olduğu için anahtar yine içerik adresli; kolon, RLS, `set_firm_logo` ve `unused_images` değişmez. Menü hesap yapmaz, CORS gerekmez.
  - Seçilmeyen: menüde canvas ile çalışma anında ölçmek (Storage'dan CORS ister, `crossorigin` başarısız olursa logo hiç görünmez; menü bütçesi); yeni kolon (migration, iki RPC'nin dönüşü değişir).
- **Oran:** "Olduğu gibi" (kaynağın oranı, 1:2–4:1 arası; dışı ortadan kırpılır) ya da "Kare". Tek boyut 400 px (rozet 22 px, afiş ~14 mm).
- **Firma yetkilisi nerede yükler:** QR afişi sayfası. Logo çalışanın gördüğü markadır (menü rozeti ve afiş); sonuç yandaki afişte hemen görünür ve sayfa firma satırını zaten RLS'ten okuyor. Çalışanlarım catering yöneticisiyle ortak bir veri ekranı (`features/employees`), oraya marka ayarı koymak ekranı karıştırır.
- **Catering markası:** menü koyu zeminli; `brand.logoDark` olduğu gibi, yalnızca `brand.logo` varsa açık kapsülde, hiç yoksa ad. Giriş ekranlarının hepsinde (`MenuLayout`) ve seçim ekranının başlığında.
- **`features.coBranding` kapalıysa** rozet hiç render edilmez, logo bölümü ve afişteki firma logosu da gösterilmez. Bunun için `PublicTenant`'a `features` (gizli olmayan dört anahtar) eklendi.

## Adımlar (TDD)

1. `@cma/config`: `toPublicTenant` → `features` (Vitest).
2. `@cma/supabase/images`: `withLogoBackdrop`, `logoBackdrop`; `set_firm_logo` anahtar biçimine uyum (Vitest).
3. Admin `features/firms/logo.ts`: `logoAspect`, `needsBackdrop` (Vitest); `FirmLogo.tsx`: seç → önizleme (menü rozeti + kâğıt) → biçim → kaydet (`prepareImage` + `uploadImage` + `set_firm_logo`), değiştir, vazgeç, kaldır (`set_firm_logo(null)`); odak kaybolan düğmenin yerine; sonuç `role="status"`, hata `role="alert"`.
4. Firmalar detayı ve QR afişi sayfası bölümü kullanır; afişte firma logosu (tek sayfa ve QR ≥ 8 cm korunur).
5. Menü `coBranding.ts` (saf, Vitest) + `components/Brand.tsx`; giriş ve seçim başlığı.
6. e2e: admin (WebP, PNG yedeği, kare/serbest, zemin eki, kaldırma, vazgeç, hata, yetkilinin yalnızca kendi firması, iki firmalı yetkili, baskı, kapalı özellik), menü (logo/logosuz, kapsül, yüklenemeyen logo, İngilizce, kapalı özellik, başlık), axe, 390 px, ekran görüntüleri. Mutasyon.
