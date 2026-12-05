# 2026-12-05 — Owner feedback on the sample data scope (#182, PR #184)

Source: Anıl (project owner), feedback on PR #184 relayed in the Claude Code session, 5 December 2026.

## Verbatim

"Bu arada örnek plan oluşturmana gerek yok. Sadece buradaki yemekleri ve işte birkaç örnek menüyü kaydetsen yeter.
Haftalık planın örneğini de oluşturmana gerek yok. Onun testi aslında yapılır. ... Kendi test yapmak için
oluşturabilirsin ama kalıcı olarak örnek veri olarak kalmasına gerek yok."

## English summary

- The persisted sample data is limited to the dishes of the customer's list and a few sample packages ("örnek menü"
  here means the packages). The landing contact draft (address, map link, e-mail) stays.
- No sample weekly menu is stored, and therefore no Saturday service day either: the customer plans the week in the
  app themselves.
- A week may be built for testing, but it must not stay in the data.
