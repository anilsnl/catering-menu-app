# Müşteri isteği: firma yetkilisi için yazdırılabilir QR sayfası (5 Aralık 2026)

Kaynak: Anıl ile sohbet, 5 Aralık 2026. Değiştirilmez.

Olduğu gibi: "Bu arada firma yöneticisi firma ile alakalı olarak QR kod sayfası hazırlayıp bunu yazdırabileceği bir şey de sağlamamız gerekiyor. QR kod okuyucusu olmayan şey için o tasarım sayfasının altına web sitesinin adresini de yazmamız gerekiyor. Ne olarak gidecek? Çünkü şey sağlayamayabilir. Adını sen söyle. QR kod okuyamayan cihazlarda da gidebilsin diye. Yani bunun da bir tasarım işi olacak gibi duruyor."

Aynı mesajda: "Kullanımı biten branch'leri doğrudan silebiliriz. Orada birikmesin boş yere." ve "İşler bitince PR'ları merge'lersin."

Önerilen ve issue #77'ye yazılan çözüm: afişin altında "QR okutamıyor musun? Tarayıcına yaz: **menu.<domain>** · Firma kodu: **XXX-XXX**". Firma kodu 6 karakter, Crockford base32 (karışan harfler yok), QR yenilenince o da yenilenir. Doğrudan bağlantı `menu.<domain>/k/<kod>`.
