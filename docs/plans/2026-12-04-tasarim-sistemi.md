# Plan — Tasarım sistemi (#4)

Amaç: tasarım tuvalindeki Liquid Glass dilini `@cma/ui`'da toplamak; ekranlar aynı bileşenlerden kurulsun. Kurallar `docs/design.md`.

## Kararlar

- **Stil:** Bileşen başına CSS dosyası yok; `src/components.css` tek dosya, sınıflar `cma-` önekli, değerler `tokens.css` değişkenlerinden. Uygulamalar `@cma/ui/tokens.css` ile birlikte `@cma/ui/components.css`'i içe aktarır. CSS-in-JS yok (çalışma zamanı maliyeti, SSR yok).
- **Yerel öğeler önce:** Segment ve dil seçici `fieldset` + radio, anahtar `input[type=checkbox][role=switch]`, yan panel `<dialog>` (odak hapsi, Esc, arka plan `inert`), arama `input[type=search]`. Klavye ve ekran okuyucu davranışı tarayıcıdan gelir.
- **Metin yok:** Paket içinde sabit metin yok; her etiket, erişilebilir ad ve yardım metni prop. Test bunu tarar.
- **Dokunma alanı:** Tasarımda 34–40 px olan kontroller (ikincil buton, gün segmenti, satır içi aksiyon) **44 px** yapılır. Görsel küçültme yerine gerçek kutu büyür, böylece ölçülebilir.
- **Avatar rengi:** Tasarımdaki açık renkler (turuncu, yeşil, camgöbeği) üstünde beyaz baş harf 4.5:1'i geçmiyor. Baş harf rengi zemin parlaklığına göre siyah ya da beyaz seçilir (`@cma/config` `accentCss` ile aynı formül).
- **Cam düşüşü:** `backdrop-filter` desteklenmezse `@supports not` bloğu `--glass-bg*` değişkenlerini opak koyu renge çevirir. Tüm cam yüzeyler bu değişkenleri kullandığı için tek yerde çözülür.
- **Önizleme:** Ladle/Storybook yerine paket içinde küçük bir Vite sayfası (`packages/ui/preview`). Ek bağımlılık ve Vite 8 uyum riski yok; Playwright aynı sayfayı test eder. Hover/seçili/disabled/hata durumları yan yana çizilir (`data-hover` ile zorlanmış hover).

## Bileşenler

Yüzey: `GlassCard`, `GlassPanel`, `Sidebar`, `FloatingBar` · Eylem: `Button`, `IconButton`, `SegmentedControl` (+ `LanguageSwitcher` onun üstüne), `Chip`, `StatusPill` · Form: `TextField`, `Select`, `Switch`, `Stepper`, `DigitInput`, `SearchField` · Liste: `ListRow`, `Avatar` · Görsel/veri: `DishImage`, `QuotaRing`, `ProgressBar`, `BarChart`.

## Testler (önce yazılır)

1. **Vitest (`react-dom/server`):** işaretleme ve saf fonksiyonlar — baş harf ve renk seçimi, `DigitInput` değer temizleme, `Stepper` sınırları, erişilebilir adlar, `QuotaRing`/`ProgressBar` ARIA değerleri, `DishImage` yer tutucusu, paket içinde sabit metin olmaması, cam düşüş bloğu.
2. **Playwright + axe-core (gerçek Chrome, önizleme sayfası):**
   - axe WCAG 2.1 AA ihlali yok. Gradyan zeminde axe kontrastı "belirsiz" bırakır; bu yüzden tarama iki düz "en kötü" zeminde de yapılır: siyah ve turuncu ışımanın en parlak noktası.
   - Her etkileşimli öğenin kutusu ≥ 44 × 44.
   - Tab ile gezilen her öğede görünür odak halkası (≥ 2 px outline).
   - Klavye: segmentte ok tuşları, anahtarda Space, stepper sınırları, `DigitInput` yalnızca rakam ve 4 hane, panelde Esc ve odağın tetikleyiciye dönmesi.
   - Masaüstü (1280) ve mobil (390) ekran görüntüleri gözle kontrol için `test-results/` altında.
3. **CI:** `checks` işine `pnpm --filter @cma/ui test:e2e`. ubuntu-latest'te kurulu Google Chrome kullanılır, tarayıcı indirilmez.
