# Plan — Menü giriş ekranı (#20)

Amaç: QR'dan gelen çalışan tek ekranda, hızlıca giriş yapsın.

## Kararlar

- **Adres:** `menu.<alan-adı>/<firma-slug>?q=<qr_token>`. QR token okununca adresten silinir (`history.replaceState`) ve bu cihazda firma için saklanır; sayfa yenilenince ya da kısayoldan açılınca tekrar okutmak gerekmez.
- **Firma bilgisi** girişten önce `firm_login_info(slug, qr)` ile alınır: firma adı, logo, aydınlatma metni bağlantısı. Yanlış QR `invalid`, pasif firma `inactive` ekranı.
- **İnce RPC istemcisi:** Menü uygulaması yalnızca RPC çağırır (ADR 0003). supabase-js yerine `fetch` ile PostgREST `/rest/v1/rpc/*` (`@cma/supabase/rpc`). Mobil 3G kabul kriteri için ilk yükteki JS küçük kalır. Yeni biçim publishable key yalnızca `apikey` başlığında gider (Bearer değil).
- **Oturum:** `employee_login` opak token döner. "Bu cihazda beni hatırla" açıksa `localStorage`, değilse `sessionStorage` (sekme kapanınca düşer). Süresi geçmiş token okunmaz. Çıkış sunucuda oturumu siler (`employee_logout`) ve yereli temizler.
- **Hatalar:** `invalid_credentials` tek mesaj. ADR 0003 gereği yanlış soyad, yanlış hane, pasif çalışan ve çakışma ayırt edilmez; çakışma yönetici tarafında görünür. `locked` → `retry_after` saniyeden geri sayım, düğme kilitli. Ağ hatası → tekrar dene.
- **Hane kutuları:** `@cma/ui` `DigitInput` (tek gerçek input: yapıştırma, otomatik doldurma, sayısal klavye). Soyad + 4 hane tamamlanınca düğme açılır.
- **Menü ekranı #21'de;** bu PR'da giriş sonrası `/:slug/menu` karşılama + çıkış.
- Güvenlik başlıkları ve SPA yönlendirmesi #11'deki eklentiden.

## Testler

1. Vitest: RPC istemcisi (adres, başlıklar, hata türleri), oturum deposu (hatırla / hatırlama, süre), geri sayım biçimi, QR parametresi.
2. Playwright (RPC taklidi, CSP uygulanarak): doğru QR → firma rozeti; yanlış QR ve pasif firma ekranları; "4521" yapıştırılınca dört kutu dolar; yanlış bilgi mesajı; kilitte geri sayım azalır ve düğme kilitli; başarılı giriş → menü, hatırla seçimine göre depo; çıkış; axe; 390 px yatay kaydırma yok; alan etiketleri erişilebilir adla bulunur.
3. Boyut bütçesi: menü uygulamasının ilk JS'i gzip ile 120 KB altında (CI).
