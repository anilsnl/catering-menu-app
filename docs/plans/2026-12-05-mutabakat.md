# Plan — Günlük mutabakat ekranı (#26)

Tasarım: tuval `FirmaMutabakat`. Veri: `monthly_reconciliation(firma, ay)` (#26 veri PR'ı). Kalan #70 kriteri: iki firmalı yetkili firma değiştirince rapor değişir.

## Kararlar

- **Ekran:** `apps/admin/src/features/reconciliation/` (`/mutabakat?ay=YYYY-MM&firma=<id>`). Şema değişikliği yok.
- **Firma:** firma yetkilisi `useSelectedFirm()` (kabuktaki firma seçici, #70). Catering yöneticisi (issue: "aynı raporu her firma için görür, Firmalar ya da Günlük Seçimler ekranından") için `navigation.ts`'e en küçük değişiklik: rotaya `linkedRoles: ["catering_admin"]`. Menüde görünmez, `canAccess` izin verir; sayfada firma seçici (`?firma=`). Firmalar (#15) / Günlük Seçimler (#18) bu adrese bağlanacak.
- **Satırlar:** RPC'nin döndüğü servis günleri (kapalı günler yok, açılmış hafta sonu var); bugün ve öncesi. İleri günlerdeki önceden seçimler gösterilmez (gün kapanmadı).
- **Özet:** toplam porsiyon ve günlük ortalama yalnızca kapanmış günlerden (kapanıştan sonra seçim değişmez). Katılım = seçen / (seçen + seçmeyen), %100'ü geçmez. Bugünkü açık gün grafikte vurgu renginde, tabloda "Açık · <firmanın kapanış saati>".
- **Excel:** `@cma/excel` tembel yüklenir. Tek sayfa: Firma, Tarih (Excel tarihi), Gün, Seçim yapan, Seçmeyen, Teslim edilen porsiyon, Durum; son satır "Toplam (kapanan günler)" = ekrandaki toplam. Dosya adı `<firma> Mutabakat <ay>.xlsx`.
- **Telefon:** sayfa yatay kaymaz; grafikte değerler görsel olarak gizlenir (ekran okuyucu okur), tabloda "Seçim yapan" sütunu gizlenir (Teslim edilen ile aynı sayı).

## Testler

- Vitest (`report.test.ts`): görünen satırlar, özet (yalnızca kapanmış günler, katılım sınırı), ay yardımcıları, Excel'e yazılıp geri okunan toplam satırı; `navigation.test.ts`: catering admin menüde görmeden açabilir.
- Playwright (`e2e/reconciliation.spec.ts`): sayılar RPC ile aynı (tablo, toplam, grafik), kapalı gün yok / açılmış Cumartesi var, açık gün ve ileri günler, Excel toplamı = ekran, iki firmalı yetkilinin geçişi (adres `?ay` + `?firma` korunur, RPC seçili firmayla), catering yöneticisi, hata ve 42501, axe, 390 px, ekran okuyucu duyurusu, ekran görüntüleri.
