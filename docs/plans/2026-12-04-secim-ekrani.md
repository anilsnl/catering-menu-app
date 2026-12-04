# Plan — Günlük seçim, detay ve onay (#21, #22)

## Kararlar

- **Seçim penceresi** (müşteri kararı, açık soru #16): içinde bulunulan haftanın yayınlanmış günleri önceden seçilebilir; her gün kendi kapanış saatine kadar. Sunucu `validate_selection` ile uygular (`not_open_yet`); ekran yalnızca gösterir.
- **Veri:** `employee_week(token, bugün)` tek çağrıda haftanın günleri, kategoriler, menü ve çalışanın seçimleri. Seçim `employee_select`; ekranda önce uygulanır (iyimser), sunucu reddederse geri alınır ve mesaj gösterilir. Kapanış, kapalı gün ve menüden çıkan yemekte hafta yeniden alınır. İstekler sırayla gider; hızlı ardışık dokunuşta son seçim kazanır.
- **Adres:** `/<slug>/menu?gun=YYYY-MM-DD[&yemek=<id>]`. Gün ve detay adreste: yenileme ve geri tuşu doğal çalışır. Onay `/<slug>/menu/onay?gun=…`; seçimler zaten kaydedildiği için sunucu işlemi yoktur.
- **Gün etiketleri ve saat:** tenant saat dilimiyle `Intl`. Takvim günleri öğlen UTC'ye sabitlenerek biçimlenir (gün kaymaz). Geri sayım istemci saatiyle yalnızca bilgi amaçlıdır; kapanışı sunucu uygular.
- **Kartlar:** yatay `scroll-snap`, `contain: layout paint`; görseller `srcset` (400/800/1200w) + `sizes="200px"`, tembel yüklenir. Kartın tamamı seçim düğmesi (`aria-pressed`), "i" ayrı bağlantı.
- **Alerjenler** anahtar olarak saklanır (AB'nin 14 alerjeni: `gluten`, `milk`, …); etiket sözlükten, bilinmeyen anahtar olduğu gibi gösterilir.
- **Onay animasyonu** yalnızca `prefers-reduced-motion: no-preference` altında.

## Testler

- Vitest: tenant'a göre bugün, varsayılan gün, seçimin uygulanması, kalan süre.
- Playwright (RPC taklidi, CSP uygulanarak): dört kategori ve geri sayım; seçim kaydedilir ve yenilemede korunur; dört seçimle Onayla → onay özeti → geri; sunucu reddi ve ağ hatasında geri alma + mesaj; kapanmış gün salt okunur; gün segmenti; detayda etiket/alerjen, diğer seçeneğe geçiş, "Bunu seç" kaydeder ve kapanır; geri tuşu detayı kapatır; hareket azaltmada animasyon yok; görsel 400w; oturum düşerse girişe dönüş; axe; 390 px.
