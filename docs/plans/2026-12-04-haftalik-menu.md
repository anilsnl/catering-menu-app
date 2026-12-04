# Plan — Haftalık menü planlama (#14)

Amaç: catering admin bir paketin haftalık menüsünü kopyala + düzenle akışıyla dakikalar içinde kurar ve yayınlar.

## Kararlar

- **Ekran** `apps/admin/src/features/weeklyMenu/` (navKey `weeklyMenu`, rota `/haftalik-menu`). Hafta ve paket adreste (`?hafta=YYYY-MM-DD&paket=<id>`); varsayılan hafta gelecek hafta (planlama), varsayılan paket ilk aktif paket.
- **Kolonlar** haftanın servis günleri: varsayılan iş günleri her zaman kolon olur (kapatılmışsa soluk "Kapalı"), diğer günler (Cumartesi, Pazar) yalnızca açıldıysa. Açık/kapalı `service_days` istisnası, yoksa `tenant_settings.default_workdays` (`is_service_day` ile aynı kural). Gün başlığındaki menüden gün kapatılır/açılır; gizli günler "Gün aç" menüsünden açılır.
- **Kategoriler** paket kurallarından (`package_rules`, kategori sırasıyla); kuralı olmayan pakette tüm kategoriler. Boş yuva sayısı `option_count - mevcut`.
- **Uyarılar** saf fonksiyon `menuWarnings(rules, items, openDays)` (eksik/fazla, gün + kategori). #13'teki `features/packages/rules.ts` ile birleşince tek fonksiyona indirilecek.
- **Klavye alternatifi**: her satırda işlem menüsü (yukarı/aşağı taşı, başka güne taşı, çıkar). Sürükle-bırak yok (opsiyonel).
- **Kütüphane penceresi**: yalnızca aktif yemekler, Türkçe karakter duyarsız arama (`foldTr`), kategori filtresi.
- **Sunucu kuralları** (migration `20261204212000_weekly_menu_planning.sql`):
  - `menu_edit_deadline(paket, gün)`: o paketi kullanan aktif firmaların en erken kapanışı ile tenant varsayılan kapanışının küçüğü.
  - `menu_items` insert/update/delete: yayındaki haftada bu an geçmiş günü reddeder (`menu_locked`). Taslak serbest.
  - `weekly_menus`: kilitli günü olan yayındaki hafta taslağa alınamaz, silinemez, taşınamaz; yayınlanınca `published_at = now()`.
  - `copy_week(paket, kaynak, hedef)`: yalnızca catering admin, security definer, hedef taslak ve boş; pasif yemekleri ve hedefte kapalı günleri atlar; tek işlem.
  - Bakım için `app.bypass_menu_lock` (yalnızca postgres/service_role).

## Testler

1. Vitest: hafta/gün yardımcıları, kolonlar, uyarılar, arama, sıralama/taşıma, hata eşleme.
2. pgTAP `weekly_menu.test.sql`: kapanış hesabı, kilit (yayında/taslak), yayından geri alma, `copy_week` yetki ve kuralları, taslak menünün çalışan uygulamasında görünmemesi, açılan Cumartesi / kapatılan gün.
3. Playwright `apps/admin/e2e/weeklyMenu.spec.ts`: kopyala + düzenle + yayınla akışı uçtan uca, uyarılar ve onay, kapalı/açılan gün, yayındaki menüde kilit, klavye ile sıralama ve taşıma, axe ve 390 px.
