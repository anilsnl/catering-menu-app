# Plan — Yemek kütüphanesi (#12)

## Kararlar

- **Ekran:** `apps/admin/src/features/dishes/` (`/yemekler`), tasarım AdminYemekler artboard'u. Fotoğraflı kart grid'i, "Tümü" + kategori kapsülleri, arama; ekle/düzenle `GlassPanel` içinde (masaüstünde yan panel, 720 px altında alt sayfa).
- **Arama:** saf fonksiyon (`logic.ts › normalizeSearch`): NFD + birleşik işaretleri at + küçült + `ı → i`. "sutlac" → "Sütlaç", "IZMIR" → "İzmir". Yemeğin tüm dillerdeki adlarında, her kelime geçmeli.
- **Pasif yemek:** silme yok, `is_active = false`. Listede ayrı "Pasif yemekler" bölümü ve rozet. Veritabanı: `menu_items`'a ekleme ya da yemeği değiştiren güncelleme pasif yemekte reddedilir (`dish_inactive`); var olan satırlar kalır (geçmiş menüler bozulmaz). Planlama ekranı (#14) bu ipucunu çevirir.
- **Son menü:** `dish_last_used` görünümü (`max(menu_items.day)`, security invoker → yalnızca catering admin görür), `(dish_id, day)` indeksi. Kartta iki hafta içi göreli ("dün", "3 gün sonra"), ötesi kısa tarih. İleri tarihli menüdeki yemek pasife alınırken uyarı.
- **Fotoğraf:** `createImageBitmap` (EXIF yönü) → kısa kenar ≥ 800 px → kare kırpma (sürükleme; klavye için yakınlaştırma ve konum kaydırıcıları) → canvas ile 1200/800/400 WebP; kalite hedef boyuta (250/100/30 KB) inene kadar düşer. Anahtar 1200 px dosyanın SHA-256'sının ilk 32 hanesi; `dishes/<anahtar>/<boyut>.webp` (upsert: içerik aynıysa dosya da aynı). WebP kodlayamayan tarayıcıda anlaşılır hata. Yükleme kaydetmede yapılır; satır kaydı başarısız olursa yüklenen dosyaları `unused_images()` listeler.
- **Çok dil:** tenant'ta birden fazla dil varsa ad ve açıklama için dil segmenti; zorunlu yalnızca varsayılan dilde ad. Boş diller kaydedilmez (`cleanI18n`), okurken varsayılana düşer.
- **Etiketler ve alerjenler** anahtar olarak; etiketler `menu.tags.*`, alerjenler `menu.allergens.*` sözlüğünden.

## Testler

- Vitest (`logic.test.ts`): arama normalizasyonu, süzme ve pasif ayrımı, gün farkı ve son menü etiketi, i18n temizleme ve doğrulama, kırpma alanı, hex.
- pgTAP (`dish_library.test.sql`): son menü günü; pasife alma geçmiş satırı silmez; pasif yemek eklenemez ve satırdaki yemek pasif yemekle değiştirilemez; başka alanların güncellenmesi serbest; yetkili ve anonim görünümü okuyamaz.
- Playwright (`e2e/dishes.spec.ts`, REST ve Storage taklidi, CSP): liste, yer tutucu, son menü, pasif bölümü, axe, 390 px; arama ve filtre; fotoğraflı ekleme (küçük fotoğraf reddi, kırpma, üç WebP yüklemesi, hash anahtarı, satır gövdesi); düzenleme ve pasife alma (PATCH, DELETE yok); fotoğraf kaldırma; kaydetme ve yükleme hataları; ekran görüntüleri.
