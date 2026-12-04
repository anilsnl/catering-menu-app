# Açık sorular

| # | Soru | Neyi etkiler | Durum |
|---|---|---|---|
| 1 | Aroma Yemek'in alan adı ne? | Provizyon, QR adresleri | **Karar (kesin):** aromayemek.com. Cloudflare'e taşıma #35'te |
| 2 | Çalışanın tam telefon numarası saklanacak mı, yoksa yalnızca son 4 hane mi? | Şema, Excel içe aktarma, aydınlatma metni | **Karar:** yalnızca son 4 hane (ADR 0002) |
| 3 | Admin ve firma yetkilisi girişi nasıl olacak? | Auth ayarı, SMTP | **Karar:** ikisi de kendi kullanıcısıyla e-posta + şifre (ADR 0002) |
| 4 | Hafta sonu ve tatillerde menü olacak mı? | Ayarlar, takvim, mutabakat | **Karar:** sabit kural yok; her gün takvimde açık/kapalı bayrağıyla yönetilir |
| 5 | Mutabakatta ay sonu onay adımı gerekli mi? | Firma portalı | **Karar:** gerek yok, rapor bilgi amaçlı |
| 6 | Çalışan seçim yapmazsa "varsayılan menü" verilecek mi, yoksa teslimat hiç yapılmayacak mı? (Şu anki varsayım: yapılmaz) | İş kuralı, raporlar | Varsayım |
| 7 | Kapanış saati firma bazında farklı olabilir mi? | Şema, seçim, mutfak listesi | **Karar:** evet; firmada boşsa tenant varsayılanı |
| 8 | Etiket kâğıdı hangi ölçü/marka? (Varsayım: A4, 2×10, 105×29,7 mm kenarsız) | Etiket şablonu, yazdırma hizası | Varsayım; şablon ayarlardan değiştirilebilir olacak |
| 9 | Etikette alerjen ya da özel not gösterilecek mi? | Etiket içeriği | Açık; tasarımda isteğe bağlı |
| 10 | Firmaların kapanış saatleri farklıysa döküm ne zaman basılır: hepsi kapanınca mı, firma grubu kapandıkça mı? | Döküm ekranı, çıktı zamanı | Açık; ekranda kapanmamış firma uyarısı gösterilecek |
