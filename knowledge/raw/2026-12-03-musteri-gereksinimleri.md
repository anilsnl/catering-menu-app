# Müşteri gereksinimleri — ilk görüşmeler (2–3 Aralık 2026)

Kaynak: Anıl ile yapılan planlama yazışmaları. Değişmez kayıt; güncellemeler yeni dosya olarak eklenir.

## İş tanımı

- Bir catering firması için uygulama. Firma her gün ya da haftalık olarak çıkaracağı yemekleri kategorileriyle sisteme yükler.
- Catering firması, hizmet verdiği firmaları (abone firmalar) ve bu firmaların çalışanlarını kaydeder.
- Çalışanlar firmaya ait QR kodu okuttuğunda doğrudan giriş ekranına gelir. Girişte soyad ve telefon numarasının son 4 hanesi istenir.
- Çalışan o hafta firmasının paketindeki menülerden gün içinde seçim yapar.
- Admin paneli ve kullanıcı tarafı koyu temalı olacak.

## İlk müşteri

- Tanıdık bir catering firması; ilk tenant'ın adı büyük olasılıkla **Aroma Yemek**.
- Teklif: 60.000 TL, ~16 iş günü, 6 haftada teslim, bir tur revizyon dahil. SMS hatırlatma ve mağaza uygulaması kapsam dışı.

## Ürünleştirme

- SaaS değil: her müşteriye kendi alan adında, kendi admin paneliyle ayrı kurulum satılacak.
- Kod monorepo; firma adı, logo gibi her şey konfigüre edilebilir. Her firma için GitHub Actions'tan ayrı deployment tetiklenir. Her firmanın Supabase ayarları farklıdır.
- Müşterinin Supabase ve Cloudflare hesapları müşteride olur; geliştiriciye token verilir.

## Altyapı tercihleri

- Supabase (DB, Auth, Storage, Edge Functions). Ücretsiz planla başlanır.
- Cloudflare: DNS, DDoS koruması, barındırma. DNS ve deploy mümkünse script'le yönetilir; yapılamayanlar manuel adım olarak dokümante edilir.
- Next.js sunucu taraflı işlemler için düşünüldü, ancak ücretsiz planda sorun çıkarırsa önerilen yapı (Vite+React + Astro) kullanılacak.

## Üç bileşen

1. **Landing** (`domain.com`): Firmanın tanıtım sayfası. Slider'lı görseller, kartvizit (yetkili adı, telefon), WhatsApp mesajı için numara, öne çıkan yemekler (sistemdeki yemeklerden seçilir ya da özel görsel eklenir), firmanın logosu.
2. **Admin** (`admin.domain.com`).
3. **Menü seçimi** (`menu.domain.com/<firma-adı>`): QR doğrudan bu adrese gider; çalışan buradan haftalık menüden seçim yapar.

## Ek istekler

- Yemeklere ve paketlere görsel tanımlanabilecek.
- Tasarım Apple'ın yeni Liquid Glass dilinde, modern; "SAP gibi durmasın". Koyu mod, Apple renk kalıpları.
- Menü seçim ekranında catering logosunun yanında abone firmanın logosu küçük bir rozet olarak görünebilir.
- **Firma yetkilisi:** Abone firmalar aynı admin paneline girip yalnızca kendi çalışanlarını, kendilerine atanan kontenjan kadar ekleyip çıkarabilir.
- **Günlük rapor / mutabakat:** O gün kaç kişi seçim yaptı; seçim yapmayana teslimat yapılmaz. Resmi fatura değil, günlük sayı takibi.
- **Çok dil:** Uygulama altyapısı çok dilli olsun (yurt dışı satış için). İlk etapta Türkçe ve İngilizce; varsayılan Türkçe. Desteklenen diller deployment bazında listelenebilir. Yemek içeriğinin çevrilmesi şart değil.
- Repoda Superpowers ve LLM Wiki kullanılacak.
- Issue açıklamaları kabul kriterleriyle dolu olsun.
