# Genel bakış

Catering firmaları için menü seçim sistemi. Catering firması haftalık menüyü paketlere göre planlar. Abone firmaların çalışanları QR ile giriş yapıp o haftanın yayınlanmış menüsünden, her gün için her kategoriden bir yemek seçer (o günün kapanış saatine kadar). Seçim yapmayan çalışana o gün teslimat yapılmaz; bu sayı aynı zamanda firmayla günlük mutabakatın temelidir.

## Üç site (her tenant için)

- **Landing**, `domain.com`: Catering firmasının tanıtım sayfası. Slider, öne çıkan yemekler, yetkili kartvizitleri, WhatsApp.
- **Admin**, `admin.domain.com`: Menü, yemek kütüphanesi, paketler, firmalar ve QR, çalışanlar, raporlar, landing içeriği. Firma yetkilileri de aynı panele kısıtlı yetkiyle girer.
- **Menü**, `menu.domain.com/<firma>`: Çalışanın seçim ekranı.

## Temel akış

1. Admin yemekleri fotoğraflarıyla kütüphaneye ekler.
2. Paket kurallarına göre (kategori başına kaç seçenek) haftalık menüyü hazırlar ve yayınlar.
3. Çalışan QR'ı okutur, soyadını ve telefonunun son 4 hanesini girer, haftanın günleri için seçer; her gün kendi kapanış saatinde kilitlenir.
4. Kapanış saatinde (varsayılan 10:30) seçimler kilitlenir. Catering admin'i iki A4 çıktı alır: aşçı için **mutfak dökümü** (yemek başına porsiyon, firma kırılımı, firma bazında paketleme listesi) ve paketleme için **kutu etiketleri** (sayfa başı 20; kişi adı, firma, seçilen yemekler). Kaynak: `raw/2026-12-04-gunluk-dokum-ve-etiket.md`.
5. Firma yetkilisi günlük ve aylık porsiyon sayılarını görür.

## Kaynaklar

- `knowledge/raw/2026-12-03-musteri-gereksinimleri.md`
- `docs/architecture.md`, `docs/adr/0001-frontend-stack.md`
- Tasarım: Claude Design tuvali "Catering Menü Seçim Uygulaması"
