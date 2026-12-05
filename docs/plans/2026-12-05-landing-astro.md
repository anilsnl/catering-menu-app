# Plan — Landing uygulaması, Astro (#29)

Tasarım: tuval `Landing` (1440) ve `LandingMobil` (390); tasarım onayı #27'de (kullanıcıda). Yayın akışı: #28 (`publish-landing`), open-questions 15.

## Kararlar

- **Taslak build'e girmez.** Önceden `landing_content()` tabloların o anki halini veriyordu; landing'i yeniden derleyen her deploy (kod değişikliği, tenant deploy) yayınlanmamış düzenlemeleri yayına çıkarıyordu. Migration `20261205170000_landing_published_snapshot`: "Yayınla" (`mark_landing_published`, yalnızca service role) içeriğin kopyasını `landing_settings.published_content`'e yazar; `landing_content()` yalnızca kopyayı döner (hiç yayın yoksa boş). Taslak `app.landing_draft_content()` API'ye kapalı. Firma logoları kopyaya girmez (firmalar landing içeriği değil; çıkan firma sonraki build'de düşer), ama izin (`show_client_logos`) yayınlanmış kopyadan okunur. `unused_images()` kopyadaki görselleri kullanılıyor sayar. Daha önce yayınlanmış kurulumda migration o anki içeriği kopya sayar (ilk build'de site boşalmasın). `publish-landing`: kopya yazılamazsa 500 `publish_failed` (build önceki yayını basar; kullanıcı tekrar dener, 60 sn beklemez).
- **İçerik kaynağı** ortam değişkeniyle: yok → Supabase, erişilemezse uyarı + boş içerik (CI ve ağsız makine kırılmaz); `LANDING_CONTENT=live` → erişilemezse build kırılır; `LANDING_CONTENT=empty`; `LANDING_CONTENT_FILE=<json>` (fixture). Deploy workflow'unda (`GITHUB_WORKFLOW_REF` `deploy-tenant.yml`) varsayılan `live`: geçici hata yayındaki siteyi boş içerikle ezmesin. (Workflow'a açıkça `LANDING_CONTENT: live` yazmak `.github` değişikliği; ayrı iş.)
- **Ortak kod:** görsel adresi ve RPC istemcisi `packages/supabase/src/{images,rpc}.ts`'ten (landing'in `@cma/supabase` bağımlılığı yok; eklemek lockfile değişikliği ister, `src/lib/supabase.ts` tek yerden yeniden dışa aktarır). Metinler `landing-*` özellik sözlüklerinden (`@cma/i18n/features/landing`); i18next yalnızca build'de.
- **Slider:** WAI-ARIA carousel; JS'siz ilk slayt görünür, denetimler `hidden`. Otomatik geçiş yalnızca hareket azaltma yoksa; klavye odağı girince durur. Durum makinesi saf (`lib/slider.ts`), DOM bağlaması ayrı. Hero `h1` = slogan (tek ve sabit başlık); slayt başlıkları paragraf.
- **Telefonda sabit alt çubuk** (Ara · WhatsApp); masaüstünde yüzen WhatsApp. "Ara" genel WhatsApp numarasına, yoksa ilk yetkilinin telefonuna.
- **vCard 3.0** (iOS ve Android Kişiler); unvan sayfanın dilinde; dosya adı addan (`ayse-yilmaz.vcf`, tekrar edenlere `-2`).
- **Başlıklar:** `_headers` build sonunda; CSP stil özeti çıktıdaki `<style>`'dan; satır içi betik build'i durdurur (`assetsInlineLimit: 0`, `inlineStylesheets: never`).
- **Bütçe:** landing ilk yük JS 10 KB gzip (`package.json › cma.jsBudgetKb`).
- **Yapılmayanlar:** KVKK bağlantısı (adres `tenant_settings.kvkk_url`'de, `landing_content()` vermiyor); Lighthouse ölçümü (bu ortamda çalıştırılamadı; kullanıcı ölçecek).

## Testler

- pgTAP `landing_snapshot.test.sql` (14): yayın yokken boş, taslak görünmez, yayından sonra görünür, sonraki taslak görünmez, bucket bilgisi, logo izni kopyadan, anon/authenticated taslağı okuyamaz, `unused_images` kopyayı sayar.
- Vitest: `content` (kaynak seçimi, savunmacı okuma, RPC isteği, hata davranışı), `view`, `vcard`, `seo`, `slider`, `headers`; `test/build.test.ts` fixture'la ve boş içerikle iki gerçek build.
- Elle (repo dışı betik, Chrome): axe WCAG 2.1 AA + best-practice (TR/EN, 1440/390), CSP ihlali, yatay kaydırma, JS'siz görünüm, `prefers-reduced-motion`, klavye, sayfa ağırlığı, ekran görüntüleri.
