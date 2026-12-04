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
| 17 | Aynı kişi hem catering yöneticisi hem firma yetkilisi olabilir mi? (`profiles.role` tek değer) | Roller, RLS, kabuk | Açık (#70) |
| 18 | Firma yetkilisi kendi firmasına başka yetkili ekleyebilsin mi, yoksa yalnızca catering mi? | Yetki, davet | Açık (#70). Varsayım: yalnızca catering |
| 19 | Pasife alınan yemek ileri tarihli (yayınlanmamış ya da gelecek gün) menüden çıkarılsın mı? | Yemek kütüphanesi, haftalık menü | Açık (#12). Şu an çıkarılmıyor, panel uyarıyor |
| 20 | Yemek kartındaki "son kullanım" yalnızca geçmiş/yayınlanmış menüyü mü saymalı? | Yemek kütüphanesi | Açık (#12). Şu an gelecekteki günü de sayıyor |
