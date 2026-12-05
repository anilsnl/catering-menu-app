# Aroma Yemek marka varlıkları

| Dosya | Kullanım |
|---|---|
| `logo-dark.svg` | Koyu zemin (uygulamaların varsayılanı): turuncu halka, açık buhar, "Aroma" turuncu / "Yemek" açık |
| `logo.svg` | Açık zemin (yazdırma, e-posta, A4 QR afişi): tek renk koyu |
| `symbol-dark.svg` / `symbol.svg` | Yalnızca sembol; QR ortası, kenar menü, rozet |
| `app-icon.svg` | PWA ikonu: turuncu gradyan zemin üstünde koyu sembol |
| `app-icon-maskable.svg` | Aynı çizim, köşesiz tam kare zemin (Android maskable); sembol güvenli alanın (%80 daire) içinde |
| `app-icon-192.png`, `app-icon-512.png`, `app-icon-maskable-512.png` | Manifest ikonları (`brand.appIcons`, #24); `rsvg-convert` ile SVG'lerden |
| `favicon.svg`, `favicon.png` (512) | Tarayıcı sekmesi |
| `apple-touch-icon.png` (180) | iOS ana ekran: `favicon.svg` çizimi, köşesiz ve saydamsız (iOS köşeyi kendisi yuvarlar, saydam pikseli siyah gösterir) |

- Renkler: turuncu `#FF9F0A`, koyu `#1C1100`, açık `#F5F5F7` (docs/design.md ile aynı).
- Sembol, Gemini ile üretilen görselden vektöre çevrildi (potrace). Yazı Nunito (ExtraBold 800 / SemiBold 600) fontunun harf çizgilerinden üretildi; SVG'de font bağımlılığı yok. Nunito SIL Open Font License altındadır.
- Sembol 16 px'de detay kaybeder; sekme ikonu için `favicon.svg` (32 px ve üstü) tercih edilir.
