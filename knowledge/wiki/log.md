# Wiki kaydı

## 2026-12-03
- Wiki kuruldu. `raw/2026-12-03-musteri-gereksinimleri.md` işlendi (ingest).
- Oluşturulan sayfalar: overview, glossary, roles, tenancy, i18n, open-questions.
- GitHub'da 7 milestone (M0–M6) ve 37 issue açıldı; issue #1 monorepo iskeleti. Açık sorular issue #10 (KVKK), #27 (landing tasarımı) ve #35 (Aroma Yemek konfigürasyonu) ile takipte.
- Ingest: `raw/2026-12-03-kararlar.md`. Açık sorular #2, #3, #5, #7 karara bağlandı; ADR 0002 yazıldı; glossary, roles ve mimari dokümanı güncellendi. Açık kalan: alan adı (#1), tatiller (#4).
- Ingest: `raw/2026-12-03-kararlar-2.md`. Açık soru #4 karara bağlandı (servis günleri bayrakla açılıp kapanır); mimari ve sözlük güncellendi.
- Ingest: `raw/2026-12-03-alan-adi.md`. Aroma Yemek alan adı şimdilik aromayemek.com; tenant.json güncellendi.
- #1 monorepo iskeleti (PR): pnpm + Turbo; Vite/React 19 admin ve menü, Astro landing; @cma/ui, @cma/i18n, @cma/config (zod), @cma/supabase; Supabase CLI v3 `config.jsonc`. CLAUDE.md komutları güncellendi.
- #5 veri modeli (PR): şema Aroma Yemek Supabase projesine (aroma app, eu-west-1) uygulandı; 22 pgTAP testi gerçek veritabanında geçti; mimari dokümandaki veri modeli koda göre güncellendi.

## 2026-12-04
- #6 roller ve RLS (PR): politikalar Aroma Yemek projesine uygulandı; 29 RLS testi gerçek veritabanında geçti (geri alınan işlemde). `invite-user` Edge Function'ı deploy edildi. roles.md, mimari ve tenant kurulum dokümanı güncellendi.
- #7 çalışan girişi (PR): özel JWT yerine token'lı security definer RPC'ler (ADR 0003). Migration Aroma Yemek projesine uygulandı. Mimari, roles ve index güncellendi.
- #43 firma teslim saati (PR): `firms.delivery_time`, kapanış teslimden önce kuralı; 5 pgTAP testi gerçek veritabanında geçti. Mimari güncellendi.
- #9 CI (PR): lint/format/tip/test/build ve yerel Supabase'de pgTAP. Testler seed'den bağımsız hale getirildi (slug'lar `test-*`, çakışma sayımı test firmasıyla sınırlı).
- #8 görsel depolama (PR): beş public bucket, storage.objects politikaları, `set_firm_logo`, `unused_images`; 12 pgTAP testi. Trafik tahmini mimariye eklendi (~2,7 GB/ay).
- #2 tenant yapılandırması (PR): `TENANT=<slug>` ile build/dev, `virtual:tenant` (yalnızca public alanlar), marka dosyaları ve `--accent`, Astro i18n tenant'tan; `pnpm tenant:validate`, `pnpm check:bundle`, kodda tenant değeri ve bundle'da secret kontrolleri. tenancy.md ve tenant kurulum dokümanı güncellendi.
- #3 çok dil (PR): i18next + react-i18next, dil tespiti (kayıtlı → tarayıcı → tenant varsayılanı), yalnızca tenant dilleri, `localized()`, `Intl` biçimleyicileri (tenant saat dilimi), admin ve menüde dil seçici, landing'de `[...locale]` yönlendirmesi ve hreflang. i18n.md koda göre güncellendi.
- #4 tasarım sistemi (PR): `@cma/ui` 20 bileşen, üç katmanlı tema (`--accent-text`, `--accent-graphic` tenant vurgusundan hesaplanır), önizleme sayfası, Playwright + axe erişilebilirlik testleri CI'da; `docs/design.md` güncellendi.
- #11 admin kabuğu (PR): giriş, davet/şifre belirleme, rol bazlı menü, 403/404, mobil menü; build'de CSP ve güvenlik başlıkları (`_headers`, `_redirects`); tarayıcı testleri Supabase taklidiyle ve CSP uygulanarak; mimari dokümanı güncellendi.
- #20 menü giriş ekranı (PR): QR → firma rozeti → soyad + 4 hane; ince RPC istemcisi (supabase-js yok), oturum deposu, kilit geri sayımı, JS boyut bütçesi (CI). Veri tarafı `firm_login_info` ayrı PR.
- #21 #22 seçim, detay ve onay ekranları (PR): haftalık menü, iyimser seçim, detay alt sayfası, onay animasyonu (hareket azaltmaya saygılı); alerjen anahtarları kararı mimari dokümanında.
- #64 paralel geliştirme altyapısı (PR): özellik sözlükleri (`locales/features/*.json`) ve admin sayfa kaydı (`features/<navKey>/Page.tsx`). CLAUDE.md'ye kural eklendi.
- #65 ekran okuyucu desteği (PR): sayfa değişimi duyurusu ve h1 odağı, İçeriğe atla, canlı bölgeler (seçim sayısı, hatalar, kilit bir kez), anahtar adı/açıklama ayrımı, alerjenler liste; erişilebilirlik ağacı testleri ve 320 px. `docs/design.md` güncellendi. Gerçek cihazda VoiceOver denemesi bekleniyor.
- #70 yönetici yönetimi ekranı (PR): Yöneticiler bölümü (iki sekme, ekleme akışı grant_admin → davet → 409'da yeniden grant_admin, kişi detayı, onaylar, `?firma=` filtresi) ve çok firmalı yetkili için kabukta firma seçici (`useSelectedFirm`, seçim adreste). Veri tarafı #72. Mimari dokümanı (Admin kabuğu) güncellendi.
