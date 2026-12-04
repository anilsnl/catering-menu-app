# Açık sorular

| # | Soru | Neyi etkiler | Durum |
|---|---|---|---|
| 1 | Aroma Yemek'in alan adı ne? | Provizyon, QR adresleri | **Karar (şimdilik):** aromayemek.com. Cloudflare'e taşıma #35'te |
| 2 | Çalışanın tam telefon numarası saklanacak mı, yoksa yalnızca son 4 hane mi? | Şema, Excel içe aktarma, aydınlatma metni | **Karar:** yalnızca son 4 hane (ADR 0002) |
| 3 | Admin ve firma yetkilisi girişi nasıl olacak? | Auth ayarı, SMTP | **Karar:** ikisi de kendi kullanıcısıyla e-posta + şifre (ADR 0002) |
| 4 | Hafta sonu ve tatillerde menü olacak mı? | Ayarlar, takvim, mutabakat | **Karar:** sabit kural yok; her gün takvimde açık/kapalı bayrağıyla yönetilir |
| 5 | Mutabakatta ay sonu onay adımı gerekli mi? | Firma portalı | **Karar:** gerek yok, rapor bilgi amaçlı |
| 6 | Çalışan seçim yapmazsa "varsayılan menü" verilecek mi, yoksa teslimat hiç yapılmayacak mı? (Şu anki varsayım: yapılmaz) | İş kuralı, raporlar | Varsayım |
| 7 | Kapanış saati firma bazında farklı olabilir mi? | Şema, seçim, mutfak listesi | **Karar:** evet; firmada boşsa tenant varsayılanı |
| 13 | Seçim kayıtları ne kadar saklanacak? | Saklama, mutabakat geçmişi | Varsayılan 24 ay, `tenant_settings.selection_retention_months` (ADR 0004). Müşteri onayı bekleniyor |
| 14 | KVKK aydınlatma metnini kim yazacak, hangi adreste yayınlanacak? | Menü giriş ekranı, landing | Açık. Bağlantı `tenant_settings.kvkk_url` ile gösterilecek |
| 15 | Landing "Yayınla" hangi yolla build tetikleyecek? Cloudflare deploy hook'u Git'e bağlı Pages projesi ister; Direct Upload'da yok | #28, #30, `publish-landing` | Açık. Seçenekler: landing projesini Git'e bağlamak (müşterinin Cloudflare hesabı geliştiricinin GitHub reposuna erişir) ya da fonksiyonun GitHub `workflow_dispatch` tetiklemesi (dar yetkili token) |
| 16 | Çalışan yalnızca o gün mü seçer, ileri günleri de seçebilir mi? | Seçim kuralı (sunucu), menü ekranı | **Karar:** yayınlanmış menüsü olan **içinde bulunulan haftanın** günleri önceden seçilebilir; her gün kendi kapanış saatine kadar değişir. Sonraki haftalar önizleme (`not_open_yet`). Kaynak: `raw/2026-12-04-secim-haftasi.md` |
| 17 | Aynı kişi hem catering yöneticisi hem firma yetkilisi olabilir mi? (`profiles.role` tek değer) | Roller, RLS, kabuk | Açık (#70). Uygulanan varsayım: gerek yok, catering yöneticisi bütün firmaları zaten görür; rol değişikliği kaldır + yeniden ekle |
| 18 | Firma yetkilisi kendi firmasına başka yetkili ekleyebilsin mi, yoksa yalnızca catering mi? | Yetki, davet | Açık (#70). Uygulanan varsayım: yalnızca catering (pgTAP ile sabit; değişirse `grant_admin` yetki kontrolü genişler) |
