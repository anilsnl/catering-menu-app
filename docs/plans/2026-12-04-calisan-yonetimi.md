# Plan: Çalışan yönetimi ekranları ve Excel (#16, #25, #17 ekran kısmı)

Kurallar: `docs/architecture.md › Veri modeli` (kontenjan, çakışma, çalışan içe aktarma), `› Excel`, `› Kişisel veri ve saklama`; ADR 0002 (tam telefon tutulmaz). Tasarım: tuval `AdminCalisanlar`, `FirmaCalisanlar`.

## Ekranlar

- **Çalışanlar** (`/calisanlar`, catering yöneticisi, `features/employees/`): firma seçici (adreste `?firma=`), arama (ad, soyad, son 4 hane; Türkçe karakter ve büyük/küçük harf duyarsız), Aktif / Pasif / Tümü.
- **Çalışanlarım** (`/calisanlarim`, firma yetkilisi, `features/myEmployees/`): aynı ekran bileşeni (`features/employees/EmployeesScreen.tsx`), seçili firma `useSelectedFirm()`'den; firma seçici kabukta. Anonimleştirme yok (RPC yalnızca catering), silme yok (RLS).
- Satır: ad, maskeli telefon (`•••• 45 21`), giriş anahtarı rozeti (`KAYA · 0873`, çakışmada kırmızı + "çakışıyor"), son seçim (bugün saat / dün / tarih / henüz seçmedi / giriş yapamıyor), düzenle ve pasife al / aktif et.
- Ekle / düzenle: ad, soyad, **son 4 hane** (tam telefon alanı yok); giriş anahtarı önizlemesi ve canlı çakışma uyarısı.
- Kontenjan halkası: `aktif / kontenjan`, kalan yer. Doluysa "Ekle" `aria-disabled` ve nedeni yazılı; sunucu yine reddeder (`quota_exceeded` → anlaşılır mesaj).
- Çakışma bandı: `employee_login_conflicts` görünümü; her çakışan kişi için "Düzelt" düğmesi düzenleme panelini açar.
- KVKK anonimleştirme (yalnızca catering): onay penceresi → `anonymize_employee`.

## Excel (#17)

- `@cma/excel` tembel yüklenir (`await import("@cma/excel")`).
- Şablon: başlıklar sözlükten, **tenant'ın varsayılan dilinde** (`i18n.getFixedT(defaultLocale)`): Ad, Soyad, Telefon.
- İçe aktarma: dosya tarayıcıda okunur → başlık satırı bulunur (her dildeki başlık ve eş anlamlıları) → telefon hücresi `phoneLast4` ile son 4 haneye indirilir → `import_employees(dry_run = true)` → önizleme (eklenecek, yeniden aktif, zaten var, tekrar, hatalı, kontenjanı aşan ayrı liste, giriş çakışması uyarısı) → onay → aynı satırlar tek çağrıda yazılır.
- Hatalı ve kontenjanı aşan satırlar `.xlsx` rapor olarak indirilebilir (tam telefon yok).
- Dışa aktarma: görünen liste (Ad, Soyad, Son 4 hane, Durum). Dışa aktarılan dosya yeniden içe aktarılabilir.
- **Kapsam dışı:** haftalık menü şablonu ve menü içe aktarma (#17'nin ikinci yarısı) — haftalık menü ekranında (#14) yapılmalı; bu PR `Refs #17`.

## Veri

| Çağrı | Ne zaman |
|---|---|
| `firms?select=id,name,quota` | Firma listesi (catering) / seçili firma kontenjanı (yetkili) |
| `employees?firm_id=eq.<id>` (1000'lik sayfalarla) | Liste |
| `employee_login_conflicts?firm_id=eq.<id>` | Çakışma bandı |
| `employee_last_selection?firm_id=eq.<id>` (**yeni görünüm**) | Son seçim |
| `POST/PATCH employees` | Ekle, düzenle, pasife al, aktif et |
| `rpc/anonymize_employee` | KVKK |
| `rpc/import_employees` | Önizleme ve yazma |

Yeni görünüm `employee_last_selection` (security invoker): çalışan başına son seçim işleminin zamanı. Seçim satırları `max_rows` (1000) sınırını aştığı için istemcide hesaplanamaz.

## Testler

- Vitest: Excel başlık bulma, satır ayrıştırma, telefonun son 4 haneye inmesi, arama, giriş anahtarı, son seçim metni, hata eşleme.
- pgTAP: `employee_last_selection` (RLS, değerler), içe aktarmadan sonra tam numaranın hiçbir tabloda olmaması.
- Playwright: iki ekran; Excel önizleme ve yazma; kontenjan aşımı; çakışma; iki firmalı yetkili geçişi (#70); ağ isteğinde tam telefon yok; 300 satır < 10 sn; axe; 390 px; duyurular; ekran görüntüleri.
