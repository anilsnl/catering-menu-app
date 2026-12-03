# ADR 0002 — Çalışan verisi ve kimlik doğrulama

- Durum: Kabul edildi
- Tarih: 2026-12-03
- Kaynak: `knowledge/raw/2026-12-03-kararlar.md`

## Karar

1. **Çalışan telefonu:** Yalnızca `phone_last4` saklanır. Excel içe aktarımında tam numara gelse bile son 4 hane dışındaki kısım veritabanına yazılmadan atılır. SMS gibi tam numara gerektiren bir özellik gelirse bu karar yeni bir ADR ile değiştirilir.
2. **Admin ve firma yetkilisi girişi:** İkisi de Supabase Auth'ta kendi kullanıcısına sahip ve **e-posta + şifre** ile girer. Firma yetkilisi davetle oluşturulur ve ilk girişte şifresini belirler. Şifre sıfırlama e-postayla yapılır.
3. **Çalışan girişi:** Soyad + son 4 hane (ADR değişmedi; bkz. `docs/architecture.md › Çalışan girişi`).

## Sonuçlar

- KVKK açısından veri minimizasyonu sağlanır; aydınlatma metninde "telefonun son 4 hanesi" yazar.
- Giriş anahtarı tahmin edilebilir kalmaya devam ettiği için deneme sınırı ve kilit zorunludur.
- Davet ve şifre sıfırlama e-postaları için SMTP ayarı gerekir (Supabase'in dahili e-postası düşük limitli).
