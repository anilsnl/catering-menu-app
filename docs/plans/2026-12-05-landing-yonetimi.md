# Plan — Landing içerik yönetimi ve Yayınla (#28)

Tasarım: tuval `AdminLanding`. Kurallar: `docs/architecture.md › Veri modeli › Landing yayını`, open-questions 15 (Yayınla yolu: GitHub `workflow_dispatch`, #95).

## Kararlar

- **Ekran:** `apps/admin/src/features/landing/` (`/landing`, yalnızca catering yöneticisi; `navigation.ts`'te bölüm zaten vardı). Sayfa tembel yüklenir (`features/registry.ts`). Şema değişikliği yok: landing tabloları, RLS (`catering_admin_all`), `landing_status()` ve `publish-landing` mevcut.
- **Kayıt modeli:** Değişiklik kaydedilince veritabanına yazılır; site yalnızca "Yayınla" ile yeniden derlenir. Her kayıttan sonra `landing_status()` yeniden okunur; tetikleyici "yayınlanmamış değişiklik" zamanını yazar, başlıkta durum ("Yayınlanmamış değişiklikler var" / "Tüm değişiklikler yayında" / "Henüz yayınlanmadı") ve son yayın zamanı görünür.
- **İçerik dili:** başlıktaki segment (tenant dilleri). Çevrilebilir alanlar (`*_i18n`) seçili dilde düzenlenir, diğer diller korunur; boş dil kaydedilmez (varsayılan dile düşer).
- **Slider:** 16:9, en fazla 6. Görsel seçilince ortak modülle (`readImage` → `prepareImage({ bucket: "landing", aspect: 16/9 })` → `uploadImage`) yüklenir ve satır hemen eklenir (en sona). Seçili görselin başlığı / alt başlığı, sıralama ve silme (onaylı) altta.
- **Öne çıkan yemekler:** en fazla 8. "Kütüphaneden seç" (aktif yemekler, aramalı; zaten ekli olan seçilemez) → `dish_id`; ad ve görsel yemekten gelir, başlık isteğe bağlı üzerine yazılır. "Özel görsel yükle" → 4:3 (sitedeki kart oranı), başlık varsayılan dilde zorunlu (eksikse kartta "Başlık eksik"). Pasif yemek kartta uyarılı (sitede görünmez).
- **Kartvizitler:** en fazla 6; ad (zorunlu), unvan (dil), telefon, e-posta, "WhatsApp'tan yaz" (telefon ister). Ekle / düzenle paneli (masaüstünde yan, telefonda alt sayfa).
- **İletişim ve genel:** slogan, WhatsApp numarası ve hazır mesaj, adres, harita bağlantısı (yalnızca `https://`), çalışma saatleri, firma logoları anahtarı (`show_client_logos`, izin uyarısıyla). Yalnızca değişen kolonlar yazılır.
- **Telefon:** girilen numara E.164'e çevrilir (`phone.ts › toE164`): başında tek 0 ya da ülke kodsuz 10 hane → Türkiye (+90, 10 hane şart); yurt dışı `+` ya da `00` ile. Veritabanı da E.164 dışını reddeder. WhatsApp bağlantısı `https://wa.me/<artısız numara>?text=<encodeURIComponent(mesaj)>`; formda önizlemesi görünür.
- **Sıralama:** sürükle-bırak yok; seçili öğede "Bir öne al" / "Bir sonraya al" (klavye). Uçta düğme `aria-disabled` (odak kaybolmaz). Taşımada sıra 0..n-1'e yazılır, yalnızca sırası değişen satırlar güncellenir; sonuç `role="status"` ile duyurulur.
- **Yayınla:** `supabase.functions.invoke("publish-landing")`, gövdesiz POST; kimlik oturum JWT'si. Yanıt: 202 başladı, 429 `retry_after` saniye, 502 build tetiklenemedi, 500 ayarlanmamış, 401/403 yetkisiz. GitHub token'ı ya da deploy hook adresi yalnızca fonksiyon secret'ı; istemciye hiçbir yanıtla gelmez.
- **Önizleme** (taslak verisiyle landing bileşenleri) bu PR'da yok: landing Astro'da (#29), taslak veriyle çizmek için ayrı bir yol gerekir. "Siteyi aç" yayındaki siteyi yeni sekmede açar.

## Testler

- Vitest: `phone.ts` (E.164 dönüşümü, gösterim, wa.me), `form.ts` (yalnızca değişen kolonlar, doğrulama, sıralama, Yayınla yanıtı).
- Playwright (`e2e/landing.spec.ts`, masaüstü + 390 px): alanlar ve durum, genel ayarlar (gövde, E.164, wa.me), içerik dili, Yayınla (gövdesiz, yalnızca Supabase kökeni, yanıtta ve sayfada token/hook izi yok; 429/502/500), slider yükleme (WebP 16:9, Safari JPEG yedeği, klavyeyle sıralama, onaylı silme), öne çıkan (kütüphane seçici, özel görsel 4:3, başlık zorunlu), kartvizit (E.164, WhatsApp telefonsuz olmaz, düzenle/taşı/sil), boş içerik, firma yetkilisi 403, ekran okuyucu ağacı, axe, ekran görüntüleri.
