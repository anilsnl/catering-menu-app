# 2026-12-05 — Owner decisions after the retroactive security review and design Phase 1

Source: Anıl (project owner), answers in the Claude Code session, 5 December 2026. Verbatim option labels he selected
(Turkish), then the English summary.

## Questions and answers

1. Landing publish credential (#145): "Zamanlanmış kontrol"
2. Two-step verification (#147): "Catering yöneticisi"
3. Selections when a published week is reverted to draft (#125, #151): "Korunsun, yayınlanınca geri gelsin"
4. Partial day (not every category chosen): "Evet, seçtikleri gelsin"
5. Status vocabulary from the design canvas: "Evet, uygulansın"
6. Employee notice when a chosen dish is removed from a published day: "Menüde uyarı + yeniden seçim"

## English summary

1. Replace the GitHub token stored in tenant projects with a scheduled workflow in this repository that checks for
   pending publishes; no GitHub credential in any tenant; publishing may take 5–10 minutes (#145).
2. TOTP MFA is required for catering admins (server-side `aal2`); firm admins use passwords with the stricter policy
   (#147).
3. When a published week goes back to draft, selections are kept; while the week is a draft they are not counted by
   kitchen outputs or reconciliation; when it is republished they count again for dishes still on the menu (#125, #151).
4. On a partial day the chosen dishes are delivered (current behaviour); the employee screen says so explicitly.
5. One status vocabulary everywhere: "Kapandı" with a lock icon replaces Kesinleşti / Kilitli / Kapanan; the service
   calendar says "Servis var / Servis yok" instead of Açık / Kapalı (#128, #130).
6. If an admin removes a dish an employee chose on a published day, the employee sees a notice on the menu ("your
   choice was removed, choose again") and can choose again until the cutoff (#125, #151).
