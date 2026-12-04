# Plan — Admin kabuğu (#11)

Amaç: giriş, davet kabulü, rol bazlı menü ve yerleşim. Ekranların içi sonraki issue'larda dolar.

## Kararlar

- **Yetki veritabanında.** Rol `profiles.role` (RLS: kullanıcı yalnızca kendi satırını görür). Route guard yalnızca deneyim: rol dışı adreste 403 ekranı sayfa bileşeni hiç bağlanmadan çizilir, böylece veri isteği gitmez.
- **Rota tablosu tek yerde** (`src/navigation.ts`): yol, sözlük anahtarı, renk, roller. Menü, guard ve rol ana sayfası bundan türetilir; saf fonksiyonlar birim testli.
- **Supabase istemcisi** `@cma/supabase`'de tipli fabrika: yalnızca publishable key (tenant.json). Oturum Supabase Auth'un kendi deposunda; davet ve şifre sıfırlama bağlantısı `/auth/set-password`'e döner (invite-user ile aynı adres).
- **Güvenlik başlıkları build'de üretilir** (`@cma/config` Vite eklentisi, Cloudflare Pages `_headers` ve `_redirects`):
  - CSP: `default-src 'self'`; `connect-src` yalnızca tenant'ın Supabase adresi (https + wss); `img-src` self, data ve Supabase Storage; inline `<style>` (vurgu rengi) hash ile izinli; `style-src-attr 'unsafe-inline'` (React `style` öznitelikleri); `frame-ancestors 'none'`; `object-src 'none'`; `base-uri 'none'`; `form-action 'self'`.
  - `X-Content-Type-Options`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, HSTS.
  - SPA yönlendirmesi `/* /index.html 200`.
  - #20 menü uygulaması aynı eklentiyi kullanır.
- **Mobil (≤ 720 px):** kenar menü yerine üst çubuk (marka + menü düğmesi); menü alttan açılan `GlassPanel` içinde. Yatay kaydırma yok.

## Testler

1. Vitest: `navFor(role)`, `canAccess(role, path)`, `homeFor(role)`; güvenlik başlıkları (CSP içeriği, hash, Supabase adresi); çeviri anahtarları (mevcut test).
2. Playwright (admin, Supabase istekleri `page.route` ile taklit, ağ yok):
   - Oturumsuz → giriş ekranı; e-posta + şifre ile giriş → rol ana sayfası.
   - Catering admin 8 menü öğesi, firma yetkilisi 2 öğe + firma adı ve rol rozeti.
   - Firma yetkilisi `/yemekler`'e gidince 403; profil dışında REST isteği gitmez.
   - 390 px'te yatay kaydırma yok; mobil menü açılır, gezinme çalışır.
   - axe WCAG 2.1 AA: giriş, kabuk, 403.
   - Çıkış → giriş ekranı, oturum temizlenir.
3. CI: `pnpm test:e2e` tüm paketlerin Playwright testlerini çalıştırır (`--if-present`).
