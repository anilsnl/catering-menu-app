# 2026-12-05 — Customer conversation: weekly list, contact details; owner instructions for sample data

Sources: WhatsApp conversation between the owner (Anıl) and the customer, 5 December 2026, forwarded by the owner;
the customer's weekly list for 7–12 December 2026 (`weekly-menu-2026-12-07.xlsx`, sheet "Sayfa1"); the owner's
instructions in the Claude Code session the same day. Issue #182.

The customer is the business "Başaran Izgara Ev Yemek". The owner confirmed it is the same business as the tenant
"Aroma Yemek" (Aroma Yemek is its brand in the app).

## WhatsApp conversation (verbatim; typed without Turkish letters)

```
[5.12.2026 15:34:11] ~Basaran Izgara Ev Yemek: onecelıkle kullandıgımız bır paket programı yok
[5.12.2026 15:34:24] ~Basaran Izgara Ev Yemek: suan whatsap uzerınden alıyoruz sıpa
[5.12.2026 15:34:42] ~Basaran Izgara Ev Yemek: haftalık lıste halınde atıyoruz aylık henuz lısteye gecmedık
[5.12.2026 15:34:57] ~Basaran Izgara Ev Yemek: ıstersenız bu haftanın lıstesını atarım
[5.12.2026 15:35:13] ~Basaran Izgara Ev Yemek: maıl adresı  dgtmbl@gmail.com
[5.12.2026 15:35:34] ~Basaran Izgara Ev Yemek: uzun suredır bunu kullanıyorum hepsıne bunu paylastım
[5.12.2026 15:35:47] ~Basaran Izgara Ev Yemek: whatsap ıcın dukkanın hattı var
[5.12.2026 15:36:24] ~Basaran Izgara Ev Yemek: mesela bu haftanın lıstesı bu
[5.12.2026 15:36:42] ~Basaran Izgara Ev Yemek: baska bırsey gerekırse arayabılırsınız
[5.12.2026 15:41:08] ~Basaran Izgara Ev Yemek: adres  seyrantepe mah  kuğu sok .3/a
```

## Weekly list 7–12 December 2026 (cell text verbatim, trailing spaces trimmed; columns Monday–Saturday)

| Row | PAZARTESİ | SALI | ÇARŞAMBA | PERŞEMBE | CUMA | CUMARTESİ |
|---|---|---|---|---|---|---|
| 3 | MERCIMEK | EZOGELIN | MERCIMEK | EZOGELIN | MERCIMEK | EZOGELIN |
| 4 | ANADOLU CORBASI | HAVUCLU SEHRIYE CORBASI | ETLI CORBA | YESIL MERC ERISTELI CORBA | DUGUN CORBASI | |
| 6 | KURU | BARBUNYA | NOHUT | KURU | NOHUT | KURU |
| 7 | CIGER | CIGER | CIGER | CIGER | CIGER | CIGER |
| 8 | MUSAKKA | MUSAKKA | MUSAKKA | MUSAKKA | MUSAKKA | MUSAKKA |
| 9 | BARBEKU SOSLU TAVUK | SARMA TAVUK | SALCALI BAGET | BESAMEL SOSLU TAVUK | TAVUK FAJITA | TAVUK SOTE |
| 10 | KURU KOFTE | ISTIM KOFTE | EKSILI KOFTE | IZMIR KOFTE | BEGENDILI KOFTE | ISPANAK |
| 11 | KABUSKA | KARNABAHAR PANE | BROKOLI | TAZE FASULYE | BESEMEL SOSLU SEBZE | |
| 15 | PİRİNÇ | PİRİNÇ | PILAV | PILAV | PILAV | PİRİNÇ |
| 16 | MAKARNA | BULGUR | FIRIN MAKARNA | BULGUR | MAKARNA | BULGUR |
| 18 | CACIK | CACIK | CACIK | CACIK | CACIK | CACIK |
| 19 | YOGURT | YOGURT | YOGURT | YOGURT | YOGURT | YOGURT |
| 20 | SALATA | TATLI | SALATA | SLAATA | SALATA | TATLI |
| 21 | TATLI | SALATA | TATLI | TATLI | TATLI | SALATA |
| 22 | SEMIZOTU | EZME | KABYA BIBER | PANCAR YOGURTLU | ISPANAK YOGURT | K.TURŞU |
| 23 | PIYAZ | HAVUC TARATOR | SOGAN MEZESI | GARNITUR | HUMUS | MEYVE |
| 25 | | | | | | ADANA DURUM |
| 26 | | | | | | URFA DURUM |
| 27 | | | | | | TAVUK DURUM |

Rows 2, 5, 12–14, 17 and 24 are empty.

## Owner instructions (verbatim)

- "Bu tatlı yazan yere işte birkaç tane geleneksel tatlı örnek olsun diye ekleyelim şimdilik. Sütlaç, kazandibi,
  tulumba, baklava gibi."
- "o adrese uygun formata da getirirsin. Mesela bu Seyrantepe Mahallesi olduğu için Kağıthane İstanbul olduğu belli.
  Onları falan da toparlarsın. Harita konumlarını bilmem ne."
- "Şu an hala nasıl uyguladığımız bir menü yok diyor. Oraya da standart ekleyelim. Evet, bir iki tane örnek paket
  ekleyelim."
- The data goes to the live project ("Canlı projeye").

## English summary

- The customer uses no ordering or package software today; orders come in over WhatsApp.
- They send their customers a **weekly** list (not monthly yet). The list covers **Monday to Saturday**; Saturday has
  one soup, no separate vegetable dish and three wraps (Adana, Urfa, chicken).
- Order e-mail: `dgtmbl@gmail.com`, a long-standing address already shared with all of their customers.
- The shop has a WhatsApp line; the number was not given.
- Address as written: "seyrantepe mah kuğu sok .3/a". Normalised and checked on Google Places:
  `Seyrantepe Mah., Kuğu Sk. No: 3/A, 34418 Kağıthane/İstanbul`, coordinates 41.0983759, 28.989761, map link
  `https://www.google.com/maps/search/?api=1&query=41.0983759%2C28.989761&query_place_id=ChIJh397b4O2yhQRmmfkIC1XMDs`.
- The "TATLI" cells name no dessert: use traditional desserts as samples (sütlaç, kazandibi, tulumba, baklava).
- The customer has no package structure: add one or two sample packages, including a standard one.
- Load the list, packages and contact details into the live project as sample data so the customer can see the app
  with their own menu.
