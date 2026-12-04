# Wiki kaydı

## 2026-12-03
- Wiki kuruldu. `raw/2026-12-03-musteri-gereksinimleri.md` işlendi (ingest).
- Oluşturulan sayfalar: overview, glossary, roles, tenancy, i18n, open-questions.
- GitHub'da 7 milestone (M0–M6) ve 37 issue açıldı; issue #1 monorepo iskeleti. Açık sorular issue #10 (KVKK), #27 (landing tasarımı) ve #35 (Aroma Yemek konfigürasyonu) ile takipte.
- Ingest: `raw/2026-12-03-kararlar.md`. Açık sorular #2, #3, #5, #7 karara bağlandı; ADR 0002 yazıldı; glossary, roles ve mimari dokümanı güncellendi. Açık kalan: alan adı (#1), tatiller (#4).
- Ingest: `raw/2026-12-03-kararlar-2.md`. Açık soru #4 karara bağlandı (servis günleri bayrakla açılıp kapanır); mimari ve sözlük güncellendi.
- Ingest: `raw/2026-12-03-alan-adi.md`. Aroma Yemek alan adı şimdilik aromayemek.com; tenant.json güncellendi.
- Ingest: `raw/2026-12-03-alan-adi-kesin.md`. aromayemek.com kesinleşti; açık soru #1 kapandı.
- Aroma Yemek marka varlıkları eklendi (`tenants/aroma-yemek/assets/`): koyu ve açık zemin logoları, sembol, uygulama ikonu, favicon. Kaynak: Gemini görseli → vektör; yazı Nunito.

## 2026-12-04
- Ingest: `raw/2026-12-04-gunluk-dokum-ve-etiket.md`. Günlük A4 mutfak dökümü ve kutu etiketi isteği; overview ve glossary güncellendi, açık sorular 8–10 eklendi. Issue #18'e kapsam notu, etiket için yeni issue #41.
- Ingest: `raw/2026-12-04-kapanis-teslim-ve-etiket.md`. Kapanış firma bazında, teslim saatinden türer; etiket A4, alerjen yok. Açık sorular 8–10 karara bağlandı, 11 eklendi; glossary güncellendi. Tasarım güncelleniyor.
- Ingest: `raw/2026-12-04-kapanis-firma-bazli.md`. Kapanış firma bazında elle girilir (sabit 60 dk kuralı yok); paketleme listesi tek sütun kalır. Açık soru 11 kapandı, 12 eklenip kapandı.
- #1 monorepo iskeleti (PR): pnpm + Turbo; Vite/React 19 admin ve menü, Astro landing; @cma/ui, @cma/i18n, @cma/config (zod), @cma/supabase; Supabase CLI v3 `config.jsonc`. CLAUDE.md komutları güncellendi.
- #5 veri modeli (PR): şema Aroma Yemek Supabase projesine (aroma app, eu-west-1) uygulandı; 22 pgTAP testi gerçek veritabanında geçti; mimari dokümandaki veri modeli koda göre güncellendi.

## 2026-12-04
- #6 roller ve RLS (PR): politikalar Aroma Yemek projesine uygulandı; 29 RLS testi gerçek veritabanında geçti (geri alınan işlemde). `invite-user` Edge Function'ı deploy edildi. roles.md, mimari ve tenant kurulum dokümanı güncellendi.
- #7 çalışan girişi (PR): özel JWT yerine token'lı security definer RPC'ler (ADR 0003). Migration Aroma Yemek projesine uygulandı. Mimari, roles ve index güncellendi.
- #43 firma teslim saati (PR): `firms.delivery_time`, kapanış teslimden önce kuralı; 5 pgTAP testi gerçek veritabanında geçti. Mimari güncellendi.
- #9 CI (PR): lint/format/tip/test/build ve yerel Supabase'de pgTAP. Testler seed'den bağımsız hale getirildi (slug'lar `test-*`, çakışma sayımı test firmasıyla sınırlı).
- #8 görsel depolama (PR): beş public bucket, storage.objects politikaları, `set_firm_logo`, `unused_images`; 12 pgTAP testi. Trafik tahmini mimariye eklendi (~2,7 GB/ay).
- #18/#41 çıktı verisi (PR): `print_firms`, `print_portions`, `print_selections`; 11 pgTAP testi. Mimari güncellendi.
- #33 yedekleme (PR): günlük keep-alive + age ile şifreli `db dump` artifact'ı, hata olursa issue. Repo public olduğu için şifre zorunlu. Geri yükleme runbook'u eklendi.
- #17 içe aktarma veri tarafı (PR): `import_employees` (önizleme/yazma, kontenjan, çakışma uyarısı); tam telefon sunucuya gitmez (`phoneLast4` istemcide). 12 pgTAP + 2 Vitest.
- #28 landing yayını veri ve fonksiyon tarafı (PR): `content_changed_at` trigger'ları, `landing_status`, `mark_landing_published`, Edge Function `publish-landing`; 9 pgTAP testi.
- #19 ayarlar veri tarafı (PR): `settings_audit` (kim/ne zaman/ne değişti) ve `service_calendar(ay)`; 10 pgTAP testi.
- #26 mutabakat veri tarafı (PR): `monthly_reconciliation`'a aktif/seçmeyen/kapanış ve açık yetki kontrolü; 8 pgTAP testi.
- #10 KVKK (PR): saklama süreleri ve anonimleştirme (ADR 0004), `docs/kvkk/veri-envanteri.md`; açık sorular #13 ve #14 eklendi.
- #34 kurulum dokümanı (PR): elle kurulum yolu gerçek komutlarla, müşteri/geliştirici ayrımı, sorun giderme. Deploy hook kısıtı bulundu, açık soru #15.
- Ingest: `raw/2026-12-04-secim-haftasi.md`. Açık soru #16 karara bağlandı: seçim penceresi içinde bulunulan hafta. `validate_selection` sunucuda uyguluyor (`not_open_yet`); glossary ve overview güncellendi.
- Ingest: `raw/2026-12-04-yetkili-yonetimi.md`. Birden fazla catering yöneticisi ve firma yetkilisi, kişi başına birden fazla firma. `roles.md` güncellendi; issue #70 açıldı; açık sorular #17, #18.
- #70 yönetici yönetimi veri tarafı (PR): `grant_admin`, `revoke_firm_admin`, `remove_admin`, `admin_users`, `register_invited_admin`; son yönetici ve kendini kaldırma korumaları trigger'da; `profiles`/`firm_admins` doğrudan yazmaya kapalı; değişiklikler `settings_audit`'te; `invite-user` kaydı RPC ile yazıyor. 47 pgTAP testi. roles.md ve mimari güncellendi.
- #2 tenant yapılandırması (PR): `TENANT=<slug>` ile build/dev, `virtual:tenant` (yalnızca public alanlar), marka dosyaları ve `--accent`, Astro i18n tenant'tan; `pnpm tenant:validate`, `pnpm check:bundle`, kodda tenant değeri ve bundle'da secret kontrolleri. tenancy.md ve tenant kurulum dokümanı güncellendi.
- #3 çok dil (PR): i18next + react-i18next, dil tespiti (kayıtlı → tarayıcı → tenant varsayılanı), yalnızca tenant dilleri, `localized()`, `Intl` biçimleyicileri (tenant saat dilimi), admin ve menüde dil seçici, landing'de `[...locale]` yönlendirmesi ve hreflang. i18n.md koda göre güncellendi.
- #4 tasarım sistemi (PR): `@cma/ui` 20 bileşen, üç katmanlı tema (`--accent-text`, `--accent-graphic` tenant vurgusundan hesaplanır), önizleme sayfası, Playwright + axe erişilebilirlik testleri CI'da; `docs/design.md` güncellendi.
- #11 admin kabuğu (PR): giriş, davet/şifre belirleme, rol bazlı menü, 403/404, mobil menü; build'de CSP ve güvenlik başlıkları (`_headers`, `_redirects`); tarayıcı testleri Supabase taklidiyle ve CSP uygulanarak; mimari dokümanı güncellendi.
- #20 menü giriş ekranı (PR): QR → firma rozeti → soyad + 4 hane; ince RPC istemcisi (supabase-js yok), oturum deposu, kilit geri sayımı, JS boyut bütçesi (CI). Veri tarafı `firm_login_info` ayrı PR.
- #21 #22 seçim, detay ve onay ekranları (PR): haftalık menü, iyimser seçim, detay alt sayfası, onay animasyonu (hareket azaltmaya saygılı); alerjen anahtarları kararı mimari dokümanında.
- #64 paralel geliştirme altyapısı (PR): özellik sözlükleri (`locales/features/*.json`) ve admin sayfa kaydı (`features/<navKey>/Page.tsx`). CLAUDE.md'ye kural eklendi.
- #12 yemek kütüphanesi (PR): admin `/yemekler` ekranı (fotoğraflı grid, kategori filtresi, Türkçe karakterden bağımsız arama, yan panelde ekle/düzenle, tarayıcıda kare kırpma + WebP 400/800/1200, içerik hash'i anahtar). Migration `dish_library`: `dish_last_used` görünümü ve pasif yemeğin menüye eklenmesini engelleyen trigger (`dish_inactive`), 12 pgTAP testi. Mimari ve sözlük (glossary) güncellendi.
- #13 paketler (PR): admin paket ekranı (kapak, dil sekmeli ad/açıklama, kategori kuralları, firmalar, silme). Kural → uyarı hesabı `features/packages/rules.ts` (#14 kullanır). Firması olan paket sunucuda silinemez; firmasız paket silinince mutabakatın etkilenmediği pgTAP ile sabitlendi. Mimari güncellendi; açık sorular #8 (Safari WebP) ve #9 (paket pasife alma) eklendi.
- #14 haftalık menü planlama (PR): admin `features/weeklyMenu` (servis günü kolonları, kütüphaneden seçim, klavye ile sıralama/taşıma, uyarılar ve onaylı yayın). Sunucu: menü kapanışı (`menu_edit_deadline`), yayındaki menüde kapanışı geçmiş gün kilidi, atomik `copy_week`; pgTAP `weekly_menu.test.sql`. Mimari ve sözlük güncellendi.
- #65 ekran okuyucu desteği (PR): sayfa değişimi duyurusu ve h1 odağı, İçeriğe atla, canlı bölgeler (seçim sayısı, hatalar, kilit bir kez), anahtar adı/açıklama ayrımı, alerjenler liste; erişilebilirlik ağacı testleri ve 320 px. `docs/design.md` güncellendi. Gerçek cihazda VoiceOver denemesi bekleniyor.
- #70 yönetici yönetimi ekranı (PR): Yöneticiler bölümü (iki sekme, ekleme akışı grant_admin → davet → 409'da yeniden grant_admin, kişi detayı, onaylar, `?firma=` filtresi) ve çok firmalı yetkili için kabukta firma seçici (`useSelectedFirm`, seçim adreste). Veri tarafı #72. Mimari dokümanı (Admin kabuğu) güncellendi.
- #75 özellik sözlükleri uygulamaya göre ayrıldı (PR): `admin-*` yalnızca admin, `menu-*` yalnızca menü paketine girer; #74'te admin metinleri menü paketini 2,5 KB büyütmüştü. i18n.md ve CLAUDE.md güncellendi.
- Merge: açık 31 PR'ın hepsi main'e alındı (önce veritabanı zinciri, sonra ön yüz zinciri, sonra #12/#13/#14/#65/#70/#75). Çakışmalar: wiki (log, open-questions numaraları, overview), mimari, tenant kurulum dokümanı, sözlükler ve `@cma/supabase` tipleri; iki taraf da korundu. #13'ün açık soruları 8–9 → 19–20 olarak yeniden numaralandı; #12'nin iki sorusu (yalnızca eski doküman dalındaydı) 24–25 olarak eklendi. Doğrulama: format, lint, typecheck, Vitest 206, build, bütçeler, e2e (ui 30, menü 57, admin 121), yerel Postgres 16'da 17 migration + pgTAP, main CI yeşil.
- Ingest: `raw/2026-12-04-kararlar-roller-menu-pwa.md`. Açık sorular 17–20 karara bağlandı; 21–25 eklendi (21–23 karar, 24 karar + iş, 25 açık). PWA isteği #24'e işlenecek.
- Ingest: `raw/2026-12-05-firma-qr-afisi.md`. Firma yetkilisi QR afişi ve QR okutamayan cihazlar için firma kodu: issue #77 (#15 ile birlikte).
- #79 haftalık menü ekranı varsayılan olarak bu haftayla açılıyor (karar, open-questions 23); `defaultWeek` + birim ve e2e testi.
- #80 pasif yemek veri tarafı (PR): `dish_future_usage` önizleme ve `deactivate_dish` (bırak / gelecek menülerden çıkar, kilitli güne dokunmaz); 16 pgTAP testi.
- #30 Cloudflare provizyonu (PR): `infra/scripts/provision-cloudflare.ts` (Pages projeleri, custom domain, proxied CNAME, www → kök Single Redirect, Always Use HTTPS, min TLS 1.2, HSTS); idempotent, dry-run, eksik yetki ve DNS çakışması raporu, secret maskeleme; 22 Vitest (fetch taklidi). `publish-landing` build tetiklemesi `trigger.ts`'e ayrıldı: GitHub `repository_dispatch` (varsayılan), `workflow_dispatch` (daha dar izin), deploy hook (opsiyonel); 20 Vitest. Open-questions 15 karara bağlandı (Anıl, 5 Aralık) ve izin notu eklendi. Tenant kurulum dokümanı 4. adım [Script]; Cloudflare token'ı provizyon/deploy olarak ikiye ayrıldı. Mimari ve tenancy.md güncellendi.
- #31 Supabase provizyonu (PR): `infra/scripts/provision-supabase.ts` (Management API + Supabase CLI 3.5.0): bekleyen migration'lar uzak geçmişle karşılaştırılıp yalnızca onlar uygulanıyor, uzakta fazladan sürüm varsa duruyor; bucket'lar migration'dan çıkarılıp doğrulanıyor; Auth (site URL, yönlendirmeler, kayıt kapalı, şifre ≥ 10, şablonlar ve `subjects.json` konu satırları); function secret'ları SHA-256 özetiyle karşılaştırılıyor; fonksiyon deploy'u; ilk yönetici daveti. 25 + 2 Vitest (taklit API ve CLI; secret maskeleme, argümanda secret yok). Tenant kurulum dokümanı 3. ve 6. adım [Script]; mimari ve tenancy.md güncellendi.
