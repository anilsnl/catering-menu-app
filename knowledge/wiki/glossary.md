# Sözlük

| Terim | Anlamı |
|---|---|
| **Tenant** | Sistemi satın alan catering firması. Ayrı alan adı, Supabase projesi ve Cloudflare hesabı vardır. İlk tenant: Aroma Yemek (`aroma-yemek`, aromayemek.com). |
| **Abone firma** | Catering'in yemek verdiği şirket (örn. Aksoy Lojistik). Tek bir pakete bağlıdır. |
| **Paket** | Bir firmanın alabileceği menü türü (Standart, Premium, Diyet). Kategori başına kaç seçenek sunulacağını belirler. |
| **Kategori** | Çorba, Ana yemek, Yardımcı, Tatlı/meyve. Çalışan her kategoriden 1 seçim yapar. |
| **Yemek kütüphanesi** | Fotoğraf, etiket ve alerjen bilgisiyle kayıtlı tüm yemekler; menüler buradan kurulur. Yemek silinmez, **pasife alınır**: pasif yemek yeni menüye eklenemez (veritabanı kuralı) ama geçmiş menülerde görünmeye devam eder. |
| **Haftalık menü** | Bir paket için Pazartesi–Cuma günlerine atanmış yemekler. Taslak ya da yayında olur. |
| **Servis günü** | Menü sunulan ve seçim yapılan gün. Varsayılan iş günlerinden gelir; admin takvimden bugün ve sonraki herhangi bir günü açıp kapatabilir (hafta sonu dahil); geçmiş günün durumu sunucuda kilitli (#100). |
| **Seçim penceresi** | Çalışan içinde bulunulan haftanın (tenant saat dilimi) servis günlerini seçebilir; her gün kendi kapanış saatine kadar. Sonraki haftalar önizleme. Sunucuda uygulanır. |
| **Kapanış saati** | Günlük seçimin kilitlendiği saat. Firma bazında ayarlanabilir; boşsa tenant varsayılanı (10:30). Sunucuda uygulanır. |
| **Menü kapanışı** | Yayındaki haftalık menünün o gün için değişmez olduğu an: paketi kullanan aktif firmaların en erken kapanışı ile tenant varsayılanının küçüğü (`menu_edit_deadline`). Taslak menü serbesttir. |
| **Giriş anahtarı** | Soyad + telefonun son 4 hanesi. Firma içinde benzersiz olmalı. |
| **Kontenjan** | Bir firmanın sisteme ekleyebileceği en fazla çalışan sayısı. Catering belirler. |
| **Firma yetkilisi** | Abone firmada çalışanları yöneten ve mutabakatı gören kişi. |
| **Mutabakat** | Gün bazında seçim yapan çalışan sayısı = teslim edilen porsiyon. Yalnızca bilgi amaçlı; onay adımı ve resmi fatura niteliği yoktur. |
| **Co-branding rozeti** | Menü ekranında catering logosunun yanında abone firmanın küçük "<Firma> için" rozeti: logo varsa logo + ad, yoksa ad. `tenant.json › features.coBranding` ile kapatılır (#23). |
| **Mutfak dökümü** | Günün A4 çıktısı: yemek başına porsiyon (firma kırılımlı) ve firma bazında paketleme listesi. Aşçı ve paketleme kullanır. |
| **Kutu etiketi** | Her yemek kutusu için A4 etiket kâğıdına basılan etiket: kişi adı, firma, tarih, seçilen yemekler (alerjen yok). Sayfa başı 20 (2×10). Firmalar teslim sırasıyla; aralarında firma ayırıcı etiketi. |
| **Teslim saati** | Yemeğin firmaya teslim edildiği saat. Kapanış saati de firma bazında ayrıca girilir (ör. 12:00 teslim, 11:00 kapanış); sabit bir fark kuralı yoktur. Paketleme ve etiket sırası teslim sırasıdır. |
