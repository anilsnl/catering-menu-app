# Sözlük

| Terim | Anlamı |
|---|---|
| **Tenant** | Sistemi satın alan catering firması. Ayrı alan adı, Supabase projesi ve Cloudflare hesabı vardır. İlk tenant: Aroma Yemek (`aroma-yemek`, aromayemek.com). |
| **Abone firma** | Catering'in yemek verdiği şirket (örn. Aksoy Lojistik). Tek bir pakete bağlıdır. |
| **Paket** | Bir firmanın alabileceği menü türü (Standart, Premium, Diyet). Kategori başına kaç seçenek sunulacağını belirler. |
| **Kategori** | Çorba, Ana yemek, Yardımcı, Tatlı/meyve. Çalışan her kategoriden 1 seçim yapar. |
| **Yemek kütüphanesi** | Fotoğraf, etiket ve alerjen bilgisiyle kayıtlı tüm yemekler; menüler buradan kurulur. Yemek silinmez, **pasife alınır**: pasif yemek yeni menüye eklenemez (veritabanı kuralı) ama geçmiş menülerde görünmeye devam eder. |
| **Weekly menu** ("Haftalık menü") | Dishes assigned to a package's days of one week. Draft or published. A published week can go back to draft while no day is locked; its selections are kept but not counted until it is published again, except a firm's day whose cutoff passed while the week was a draft (#125, #151). |
| **Service day** ("Servis günü") | A day with a menu and selections. Comes from the default workdays; the admin can open or close a day in the calendar (weekends included) until its first cutoff (the earliest firm cutoff that day); after that, and for past days, its state is locked on the server (#100, #151). Closing a day keeps its selections, which are not counted while it is closed (#151). |
| **Seçim penceresi** | Çalışan içinde bulunulan haftanın (tenant saat dilimi) servis günlerini seçebilir; her gün kendi kapanış saatine kadar. Sonraki haftalar önizleme. Sunucuda uygulanır. |
| **Open / final selection** | A selection is open until its firm's cutoff for that day, then final (printed and delivered). Admin changes may remove open selections; final ones never change (#151). |
| **Counted selection** | A selection whose dish is on the published menu of the package it was chosen from, on a service day, unless its firm's cutoff for that day passed while the week was a draft. Only these reach the kitchen list, labels, day summary and reconciliation (#151). |
| **Removed-choice notice** | Shown on the employee's menu when an admin's menu change removed their open choice (dish taken off the day, week republished without it, firm moved to another package); they choose again until the cutoff (#151). |
| **Kapanış saati** | Günlük seçimin kilitlendiği saat. Firma bazında ayarlanabilir; boşsa tenant varsayılanı (10:30). Sunucuda uygulanır. |
| **Menü kapanışı** | Yayındaki haftalık menünün o gün için değişmez olduğu an: paketi kullanan aktif firmaların en erken kapanışı ile tenant varsayılanının küçüğü (`menu_edit_deadline`). Taslak menü serbesttir. |
| **Giriş anahtarı** | Soyad + telefonun son 4 hanesi. Firma içinde benzersiz olmalı. |
| **Kontenjan** | Bir firmanın sisteme ekleyebileceği en fazla çalışan sayısı. Catering belirler. |
| **Firma yetkilisi** | Abone firmada çalışanları yöneten ve mutabakatı gören kişi. |
| **Reconciliation** ("Mutabakat") | Per day, the number of employees with a counted selection = portions delivered. Informational only; no approval step and not an official invoice. |
| **Co-branding rozeti** | Menü ekranında catering logosunun yanında abone firmanın küçük "<Firma> için" rozeti: logo varsa logo + ad, yoksa ad. `tenant.json › features.coBranding` ile kapatılır (#23). |
| **Mutfak dökümü** | Günün A4 çıktısı: yemek başına porsiyon (firma kırılımlı) ve firma bazında paketleme listesi. Aşçı ve paketleme kullanır. |
| **Kutu etiketi** | Her yemek kutusu için A4 etiket kâğıdına basılan etiket: kişi adı, firma, tarih, seçilen yemekler (alerjen yok). Sayfa başı 20 (2×10). Firmalar teslim sırasıyla; aralarında firma ayırıcı etiketi. |
| **Teslim saati** | Yemeğin firmaya teslim edildiği saat. Kapanış saati de firma bazında ayrıca girilir (ör. 12:00 teslim, 11:00 kapanış); sabit bir fark kuralı yoktur. Paketleme ve etiket sırası teslim sırasıdır. |
