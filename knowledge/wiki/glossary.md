# Sözlük

| Terim | Anlamı |
|---|---|
| **Tenant** | Sistemi satın alan catering firması. Ayrı alan adı, Supabase projesi ve Cloudflare hesabı vardır. İlk tenant: Aroma Yemek (`aroma-yemek`, aromayemek.com). |
| **Abone firma** | Catering'in yemek verdiği şirket (örn. Aksoy Lojistik). Tek bir pakete bağlıdır. |
| **Paket** | Bir firmanın alabileceği menü türü (Standart, Premium, Diyet). Kategori başına kaç seçenek sunulacağını belirler. |
| **Kategori** | Çorba, Ana yemek, Yardımcı, Tatlı/meyve. Çalışan her kategoriden 1 seçim yapar. |
| **Yemek kütüphanesi** | Fotoğraf, etiket ve alerjen bilgisiyle kayıtlı tüm yemekler; menüler buradan kurulur. |
| **Haftalık menü** | Bir paket için Pazartesi–Cuma günlerine atanmış yemekler. Taslak ya da yayında olur. |
| **Servis günü** | Menü sunulan ve seçim yapılan gün. Varsayılan iş günlerinden gelir; admin takvimden herhangi bir günü açıp kapatabilir (hafta sonu dahil). |
| **Kapanış saati** | Günlük seçimin kilitlendiği saat. Firma bazında ayarlanabilir; boşsa tenant varsayılanı (10:30). Sunucuda uygulanır. |
| **Menü kapanışı** | Yayındaki haftalık menünün o gün için değişmez olduğu an: paketi kullanan aktif firmaların en erken kapanışı ile tenant varsayılanının küçüğü (`menu_edit_deadline`). Taslak menü serbesttir. |
| **Giriş anahtarı** | Soyad + telefonun son 4 hanesi. Firma içinde benzersiz olmalı. |
| **Kontenjan** | Bir firmanın sisteme ekleyebileceği en fazla çalışan sayısı. Catering belirler. |
| **Firma yetkilisi** | Abone firmada çalışanları yöneten ve mutabakatı gören kişi. |
| **Mutabakat** | Gün bazında seçim yapan çalışan sayısı = teslim edilen porsiyon. Yalnızca bilgi amaçlı; onay adımı ve resmi fatura niteliği yoktur. |
| **Co-branding rozeti** | Menü ekranında catering logosunun yanında abone firmanın küçük logosu. |
