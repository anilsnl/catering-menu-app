# 2026-12-05 — Owner decisions on the first UX audit

Source: Anıl (project owner), answers to four questions in the Claude Code session after the first UX review panel
audit (#107; findings in issues #118–#131). Verbatim answers (option labels he selected, Turkish), then the English
summary.

## Questions and answers

1. "Çalışan bir gün için açıkça 'Bu gün yemek istemiyorum' diyebilsin mi?" → **"Açık 'istemiyorum' olsun"**
2. "'Bu cihazda beni hatırla' varsayılan açık mı olsun?" → **"Açık başlasın"**
3. "Aynı firmada aynı soyad ve aynı son 4 haneye sahip iki çalışan … Kayıt ve Excel içe aktarma bunu engellesin mi?" → **"Kaydetmeyi engelle"**
4. "Yayındaki bir hafta, hiçbir günü kilitlenmemişse taslağa geri alınabilsin mi?" → **"Evet, onayla geri alınsın"**

## English summary

1. Employees get an explicit "no meal for this day" choice; the day counts as done, the kitchen counts zero, and firm
   admins can tell "chose nothing" from "forgot" (#118).
2. "Remember me on this device" defaults to on; the shared-device hint stays (#123).
3. Duplicate login keys (same normalized last name and last 4 digits among active employees of one firm) are rejected
   on save and import (#123).
4. A published week can be reverted to draft, with confirmation, while none of its days is locked (#125).
