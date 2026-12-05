# Tasarım dili

Referans tasarım: Claude Design tuvali "Catering Menü Seçim Uygulaması" (admin, çalışan ve firma yetkilisi ekranları). Kodda karşılığı `packages/ui/src/tokens.css`.

## Design canvas is the source of truth (#139)

- Canvas: ["Catering Menü Seçim Uygulaması"](https://claude.ai/artifact/Vgsz36iFVYvKB3zN6gqGwC) (Claude Design, owner-only;
  edited with the Design type's instructions through the artifact tools).
- Every UI change updates or adds its artboards in the same issue: before the implementation for new flows, at the
  latest in the same PR for small changes. New states (dialogs, sheets, errors, empty, loading) are drawn too.
- Shared pieces live on the canvas's components board and in `packages/ui`; they must match.
- The UX review panel (G3, `docs/quality-gates.md`) compares the implementation's screenshots with the artboards and
  reviews the artboards themselves. A screen that differs from its artboard is a finding unless the PR updates the
  artboard.
- The canvas's Turkish copy is the product copy; dictionaries follow it (or the canvas is updated).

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

## Bileşenler (`@cma/ui`)

Uygulamalar `@cma/ui/tokens.css` ve `@cma/ui/components.css`'i içe aktarır, bileşenleri `@cma/ui`'dan alır. Önizleme: `pnpm ui:preview` (http://localhost:6106), tüm bileşenler ve durumları (hover, seçili, devre dışı, hata) tek sayfada.

| Grup | Bileşenler |
|---|---|
| Yüzey | `GlassCard`, `GlassPanel` (yan panel / alt sayfa, yerel `<dialog>`), `Sidebar`, `FloatingBar` |
| Eylem | `Button` (primary, secondary, destructive, plain), `IconButton`, `SegmentedControl`, `LanguageSwitcher`, `Chip`, `StatusPill` |
| Form | `TextField`, `Select`, `Switch`, `Stepper`, `DigitInput`, `SearchField` |
| Liste | `ListRow`, `Avatar` |
| Görsel / veri | `DishImage` (fotoğraf yoksa tabak), `QuotaRing`, `ProgressBar`, `BarChart` |

Kurallar:
- `GlassPanel` layout (#119, #120): only the body scrolls; the title, close button and `footer` stay in view, and the
  footer keeps `env(safe-area-inset-bottom)` clear (a sheet without a footer keeps the end of its body clear; sheets
  also clear the left/right insets and side panels the top/right/bottom ones). While the on-screen keyboard is up, an
  open panel shrinks to the visual viewport (`visualViewport` insets for iOS Safari, `interactive-widget=resizes-content`
  for Android Chrome), so the footer stays above the keyboard; this needs a check on a real iPhone. Put a panel's primary and destructive actions in `footer`, not at
  the end of the body. A body that overflows with nothing focusable inside becomes a Tab stop (a region named by the
  panel title), so it can be scrolled from the keyboard. Above 720 px a `sheet` is a centred sheet at most 640 px wide. A panel opened over another one
  gets a denser surface. Closing always goes through `close()` and returns focus to the opener, even when the screen
  removes the panel while it is open; errors from actions in a panel are shown inside it.
- `GlassPanel` focus (#119): opening starts on the first control (the close button, unless the screen focuses another
  one after opening). The title is focusable from script only (`tabIndex=-1`, no ring), for a screen that swaps the
  content in place. `Button` supports `aria-disabled` as the focus-keeping alternative to `disabled` for a control
  whose state flips under the user (e.g. while saving): same look as disabled, no hover, clicks ignored.
- Paket içinde sabit metin yok; her etiket ve erişilebilir ad prop olarak sözlükten gelir.
- Mümkün olan her yerde yerel öğe: radio grubu, `role="switch"` checkbox, `<dialog>`, `type="search"`. Klavye ve ekran okuyucu davranışı tarayıcıdan gelir.
- Tasarım tuvalinde 34–40 px olan kontroller kodda 44 px'tir.
- Avatar baş harf rengi zemine göre siyah ya da beyaz seçilir (açık renklerde beyaz 4.5:1'i geçmiyor).

## Ekran okuyucu (VoiceOver, TalkBack, NVDA)

- **Sayfa değişimi:** `RouteAnnouncer` (`@cma/ui`) yeni belge başlığını canlı bölgeden duyurur ve odağı sayfanın h1'ine taşır. Yalnızca yol değişince; gün ve detay gibi arama parametreleri sayfa değişimi sayılmaz. Açık diyalog varsa odağa dokunmaz.
- **Dinamik sonuçlar:** sayılar ve durumlar `role="status"`, hatalar `role="alert"`. Saniyede bir değişen sayaçlar canlı bölgeye konmaz: kilit mesajı bir kez okunur, görünen sayaç `aria-hidden`.
- **Adlar:** görünen metin erişilebilir adın parçasıdır (WCAG 2.5.3, sesli kontrol). Kısa görünen etiketin yanında tam ad gerekiyorsa (`Pzt 30` → "30 Kasım Pazartesi") görünen etiket `aria-hidden` olur. Anahtar ve alanların açıklaması addan ayrı, `aria-describedby` ile.
- **Yapı:** her ekranda tek h1, bölümler başlıklı `section` (region), listeler gerçek `ul`. Admin'de ilk Tab "İçeriğe atla".
- **Testler:** kritik ekranların erişilebilirlik ağacı Playwright `toMatchAriaSnapshot` ile sabitlenir (`e2e/screen-reader.spec.ts`); %400 yakınlaştırmaya denk 320 px'te yatay kaydırma yok.

## Tema

Üç katman (`packages/ui/src/tokens.css`):

1. **Palet** `--palette-*`: ham renkler. Bileşenler doğrudan kullanmaz.
2. **Tema**: `--accent`, `--label`, `--glass-*`, `--tone-*`, boşluk, yarıçap, tipografi. Bileşenler yalnızca bunları kullanır.
3. **Bileşen stilleri** `components.css`: ham renk, `rgba()`, `color-mix()` ve font ailesi yazılmaz (test denetler).

Tenant vurgusu `tenant.json › brand.accent`'ten build'de `accentCss()` (`@cma/config/color`) ile yazılır:

| Değişken | Ne | Kural |
|---|---|---|
| `--accent` | Dolgu (birincil buton) | Tenant rengi |
| `--on-accent` | Vurgu üstündeki metin | Siyah ya da beyaz, kontrastı yüksek olan |
| `--accent-text` | Koyu yüzeyde vurgu renkli metin | ≥ 4.5:1, gerekirse açılır |
| `--accent-graphic` | Halka, çubuk, odak halkası | ≥ 3:1 (WCAG 1.4.11), gerekirse açılır |

Vurgunun yumuşak tonları (`--accent-soft`, parlama) `tokens.css`'te bunlardan türetilir. Uyarı tonu her temada turuncudur, tenant vurgusuna bağlı değildir. Başka bir tema (ör. açık mod) yalnızca tema katmanını ezen bir dosyayla eklenir; bileşen CSS'i değişmez.

## Kalite kapıları

- `pnpm test`: işaretleme, ARIA, sabit metin taraması, token kuralları, cam düşüşü, renk hesapları.
- `pnpm test:ui` (CI'da da): önizleme sayfasında gerçek Chrome ile axe WCAG 2.1 AA (gradyan zeminde, iki düz "en kötü" zeminde ve üç farklı tenant vurgusuyla), her etkileşimli öğe ≥ 44 × 44 px, Tab ile gezilen her öğede ≥ 2 px odak halkası, klavye davranışları. Ekran görüntüleri CI artifact'ı `ui-onizleme`.
- ESLint `jsx-a11y` (strict).

## Marka

Tenant logosu ve vurgu rengi `tenant.json` içinden gelir. Menü ekranında catering logosu ana markadır; abone firmanın logosu varsa küçük bir "… için" rozetinde gösterilir.
