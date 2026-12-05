# 2026-12-05 — Owner answers: employee sessions after a QR rotation, republished weeks, day lock

Source: Anıl (project owner), answers given in the app on 5 December 2026. The first question and every answer are
verbatim (Turkish). For questions 2 and 3 only the selected answers were passed on verbatim; the questions are
summarised in English.

## Questions and answers

1. QR rotation and employee sessions (#144, PR #171)
   - Question: "Bir firmanın QR kodu yenilendiğinde, o firmada eski QR ile açılmış çalışan oturumları da kapansın mı?"
   - Answer: "Kapansın"
2. A published week goes back to draft, some of its days pass their cutoff while it is a draft, then it is published
   again: should the selections of those days be counted (kitchen outputs, labels, reconciliation)? (#151, PR #178)
   - Answer: "Sayılmasın"
3. Once the earliest firm cutoff of a day has passed, can the day still be closed or reopened in the service
   calendar? (#151, PR #178; same idea as the past-day lock, #100)
   - Answer: "Kilitlensin"

## English summary

1. When a firm's QR is rotated (`rotate_firm_qr`, any change of `firms.qr_token`), every employee session of that
   firm ends; employees sign in again with the new poster.
2. If a published week goes back to draft and a day's cutoff passes while it is a draft, the kept selections of that
   day are not counted after the week is published again: the kitchen never got a list for it. This refines the
   earlier answer "Korunsun, yayınlanınca geri gelsin" (`2026-12-05-security-and-design-decisions.md`, question 3),
   which still holds for days whose cutoff had not passed.
3. A day's open/closed state locks at its first cutoff (the earliest firm cutoff of the day): from then on it can no
   longer be closed or reopened, like a past day (#100).
