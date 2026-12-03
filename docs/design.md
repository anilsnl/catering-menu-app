# Tasarım dili

Referans tasarım: Claude Design tuvali "Catering Menü Seçim Uygulaması" (admin, çalışan ve firma yetkilisi ekranları). Kodda karşılığı `packages/ui/src/tokens.css`.

## İlkeler

- **Liquid Glass, koyu mod.** Yüzeyler yarı saydam cam: `backdrop-filter: blur(40px) saturate(180%)`, ince açık kenar ve üstte iç parlama. Arka planda düşük opaklıklı renk ışımaları olur ki cam "okunsun".
- **Apple sistem renkleri (koyu).** Vurgu `orange` (#FF9F0A); durumlar için `green`, `red`, `blue`. Kurumsal/SAP görünümünden kaçın: ızgara çizgili tablolar yerine yuvarlatılmış liste satırları, kapsül butonlar, segment kontrolleri.
- **Görsel öncelikli.** Yemek ve paketler her yerde fotoğrafıyla görünür. Fotoğraf yoksa nötr tabak yer tutucusu kullanılır, boş kutu değil.
- **Erişilebilirlik.** Metin kontrastı en az 4.5:1 (ikincil metin `rgba(235,235,245,.6)` sınırın üstünde kalır, `.3` metin için kullanılmaz). Dokunma alanı en az 44 px. Gerçek `button`/`a`/`input` kullan.

## Tipografi

Font yığını: `-apple-system, BlinkMacSystemFont, 'SF Pro Text', Inter, system-ui, sans-serif`. Apple cihazlarda SF, diğerlerinde Inter. SF Pro yalnızca Apple platformlarında lisanslı olduğu için web fontu olarak paketlenmez.

| Rol | Boyut / ağırlık |
|---|---|
| Large title | 34 / 700, letter-spacing -0.025em |
| Title | 22 / 700 |
| Headline | 17 / 600 |
| Body | 15 / 400 |
| Subhead | 13 / 500 |
| Caption | 12 / 500 |

## Bileşenler

Glass kart, kapsül buton (birincil: turuncu dolgu, koyu metin), cam ikincil buton, segment kontrol, liste satırı (avatar + iki satır metin + aksesuar), yüzen alt çubuk (mobil), kenar menü (admin, renkli kare ikonlar), tabak/fotoğraf görseli, kontenjan halkası, durum kapsülü.

## Marka

Tenant logosu ve vurgu rengi `tenant.json` içinden gelir. Menü ekranında catering logosu ana markadır; abone firmanın logosu varsa küçük bir "… için" rozetinde gösterilir.
