-- #73 Görsel yüklemesi her tarayıcıda (open-questions 19). Ayrıntı: docs/architecture.md › Görseller.
--
-- Görseller tarayıcıda canvas ile WebP'ye çevrilir. Safari canvas'tan WebP üretemez (PNG döner);
-- o tarayıcıda yükleme bucket'ın yedek biçimiyle yapılır:
--   fotoğraf bucket'ları (dishes, packages, landing) → JPEG
--   logo ve marka (firm-logos, brand)                → PNG (saydamlık; zaten izinli)
-- Biçim anahtarın sonundadır, anahtar yine klasördür (kolon ve kural değişmez):
--   dishes/<hash>/400.webp      (WebP; mevcut görseller)
--   dishes/<hash>-jpg/400.jpg   (JPEG yedeği)
-- Boyut hedefleri ve dosya sınırları aynı; JPEG aynı bayt bütçesinde biraz daha düşük kalitededir.
update storage.buckets
set allowed_mime_types = array['image/webp', 'image/jpeg']
where id in ('dishes', 'packages', 'landing');
