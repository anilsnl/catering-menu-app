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
| 8 | Görseller tarayıcıda canvas ile WebP'ye çevriliyor; Safari'nin canvas'tan WebP üretmediği biliniyor (PNG döner; burada denenmedi) ve bucket yalnızca WebP kabul ediyor. Admin Safari kullanacak mı? Kullanacaksa sunucuda (Edge Function) çevirme ya da bucket'a JPEG izni gerekir | Paket kapağı (#13), yemek görseli (#12), landing | Açık: şimdilik Safari'de anlaşılır hata |
| 9 | `packages.is_active` kolonu var ama hiçbir yerde kullanılmıyor. Paket "pasife alma" (yeni firmaya atanamaz, menü planlanmaz) istenecek mi? Silme mutabakatı etkilemediği için #13'te gerekmedi | Paketler, Firmalar (#15), Haftalık menü (#14) | Açık |
