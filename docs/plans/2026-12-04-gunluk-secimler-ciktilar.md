# Plan — Günlük seçimler ve çıktılar (#18, #41)

Kaynaklar: `knowledge/raw/2026-12-04-gunluk-dokum-ve-etiket.md`, `2026-12-04-kapanis-teslim-ve-etiket.md`, `2026-12-04-kapanis-firma-bazli.md`; açık sorular 8–12. Veri tarafı hazır (`20261204154119_print_data.sql`, `print.test.sql`); bu iş yalnızca ekran. Migration yok.

## Kararlar

- **Bölüm:** `features/selections/` (`/gunluk-secimler`). Çıktılar ayrı bölüm değil, aynı bölümde sekme: tasarımda (AdminDokum) başlıkta "Özet | Çıktılar" geçişi var ve issue "Günlük Seçimler › Çıktılar" diyor. `navigation.ts`'e dokunulmaz; alt yollar `App.tsx`'teki `/gunluk-secimler/*` ile zaten bu sayfaya düşer.
  - `/gunluk-secimler` Özet, `/gunluk-secimler/ciktilar` Çıktılar, `/ciktilar/dokum` ve `/ciktilar/etiket` tam boy önizleme (yazdırılan sayfa).
  - Seçenekler adreste: `gun`, `kapsam` (`kapananlar` varsayılan | `tumu` | `secili` + `firma=id,id`), `baslangic`, `ayirici=0`, `ozet=0`, `paket=0`, `alerjen=0`, `yazdir=1`. Önizleme bağlantısı paylaşılabilir; test doğrudan açar.
- **Gün:** tenant saat diliminde bugün varsayılan; ‹ › ve takvim (`input type=date`). Dün/Bugün/Yarın etiketi.
- **Özet sayıları** `daily_portions` ve `firm_participation`'dan (kabul kriteri). Ad ve görseller `dishes`, `categories`, `firms` tablolarından. Teslim edilecek porsiyon = Σ seçen; seçmeyen = Σ aktif − Σ seçen. Firma satırında kendi kapanışı ve durum (açık / kesinleşti); tüm firmalar kapanınca mutfak listesi "Kesinleşti". Kesinleşmemiş gün için 30 sn'de bir sessiz yenileme.
- **Excel** (`@cma/excel`, tembel): Özet → "Mutfak listesi" (kategori, yemek, adet) + "Firma × yemek" (`print_portions`); Çıktılar → "Üretim özeti" + "Paketleme listesi" (seçili kapsam). Satırlar saf fonksiyonda (`excel.ts`).
- **Çıktılar ekranı:** `print_firms` (sunucu `is_closed`, kutu). Firma filtresi varsayılan "Kapananlar" (açık soru 10). Kapsamda açık firma varsa ekranda ve çıktıda "kesinleşmedi" uyarısı; kapsam dışında kalan açık firmalar dökümde not olarak yazılır.
- **Mutfak dökümü (A4, 12 mm kenar):** sayfa 1 üretim özeti (toplam, teslim sırası, yemek × firma, ara toplamlar, alerjenler yemek adının altında, "hazır" kutuları, not alanı); sayfa 2+ firma bazında paketleme listesi. Tablolar akışlı; firma adı ve sütun başlıkları `thead`'de, Chrome sayfa bölününce tekrar basar. Sayfa no `@page` kenar kutusunda (`counter(page)`). Siyah-beyaz: renge anlam yüklenmez.
- **Kutu etiketleri (A4, 2×10, 105×29,7 mm, kenarsız):** sayfalar açıkça çizilir (sayfa sayısı kesin). Sıra sunucudan (teslim → soyad, `tr-x-icu`). Başlangıç konumu (1–20) öncesi hücreler boş; firma ayırıcı (isteğe bağlı) yeni satırın solundan başlar, gerekirse bir hücre boş kalır. Etiket: "SOYAD Ad" (sığmazsa adlar baş harfe, sonra küçük punto, son çare "…"), firma kısa adı + sıra/toplam, firma · tarih, kategori harfi + yemek (seçilmeyen "—"). Alerjen yok (açık soru 9). Şablon tek nesnede (`LABEL_TEMPLATE`), ayarlardan değiştirme #19.
- **Başlangıç önerisi:** son basımın kaldığı yer bu tarayıcıda saklanır (`localStorage`); "Son basımlar" listesi (kim, ne zaman) veritabanı kaydı ister, bu PR'da yok.
- **Yazdırma:** `@page` adlı sayfalar (`cma-kitchen`, `cma-labels`); yalnızca o çıktıda geçerli. Önizleme sayfası yazdırılırken kabuk gizlenir: belgenin ataları `data-print-ancestor` ile işaretlenir, yazdırma CSS'i yalnızca bu yolu bırakır (ortak düzen dosyalarına dokunmadan). "PDF" = tarayıcının "PDF olarak kaydet"i; ek kütüphane yok.

## Testler

- Vitest: gün yardımcıları; özet (gruplama, toplamlar, kesinleşme); dökümün yemek × firma matrisi ve paketleme grupları; etiket ızgarası (başlangıç, ayırıcı hizası, sayfalama, sonraki başlangıç), ad kısaltma; kapsam; Excel satırları (Türkçe karakter).
- Playwright (`e2e/selections.spec.ts`, bellek içi RPC taklidi): sayılar RPC dönüşüyle birebir; kesinleşme etiketleri; gün değişimi; Excel (indirilen dosya geri okunur); Çıktılar varsayılan filtre ve uyarı; `page.pdf()` ile A4 ölçü ve sayfa sayısı (21 kişi = 2 sayfa etiket, 2 sayfa döküm); baskı ortamında etiket ızgarası ölçüsü ve taşma; başlangıç 7 → ilk 6 hücre boş; firma yetkilisi erişemez; axe; 390 px; ekran ve baskı görüntüleri.
