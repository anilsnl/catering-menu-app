# Customer: the first tenant's business

The first tenant, `aroma-yemek` ("Aroma Yemek" in the app), is the business "Başaran Izgara Ev Yemek", a grill and
home-cooking kitchen in Kagithane, Istanbul. The owner confirmed that both names refer to the same business; Aroma Yemek
is its brand in the app. Source: `raw/2026-12-05-customer-weekly-list.md`.

## How they work today

- **No ordering or package software.** Orders arrive over WhatsApp.
- **Weekly list.** Each week they send their customers a list of the week's dishes (not a monthly plan yet). The app's
  weekly menu matches this rhythm.
- **Monday to Saturday.** The list includes Saturday; the tenant default workdays are still Monday–Friday, so
  Saturdays are opened day by day in the service calendar (open question 45 in `open-questions.md` is about the
  Saturday shape, 43 about the default).
- **No packages.** Every day offers the same groups; the sample packages in the app are a proposal (open question 44).

## Shape of the weekly list (7–12 December 2026)

| Group in the list | Per day | App category |
|---|---|---|
| Soups (lentil or ezogelin + a second soup) | 2 (Saturday 1) | `soup` |
| Legumes, liver, moussaka, a chicken dish, a meatball dish, a vegetable dish; Saturday wraps | 6 (Saturday 8) | `main` |
| Rice or bulgur pilaf, pasta; `cacık`, yoghurt, salad, two cold dishes (meze) | 7 (Saturday 6) | `side` |
| Dessert (the list says only `TATLI`), Saturday fruit | 1 (Saturday 2) | `dessert` |

Why four categories: the employee must pick from every category of the package before confirming a day, and the box
label prints every category as a 2×2 grid (room for four rows). A fifth category would be cut off on the labels, and
a Saturday-only category would block confirmation on weekdays. See #182.

## Contact details

- Address: `Seyrantepe Mah., Kuğu Sk. No: 3/A, 34418 Kağıthane/İstanbul` (checked on Google Places; coordinates
  41.0983759, 28.989761).
- Order e-mail: `dgtmbl@gmail.com` (long-standing, already shared with all their customers).
- WhatsApp: the shop has a line; the number is not known yet (open question 47).

## Sample data in the live project

`tenants/aroma-yemek/data/2026-12-05-sample-dishes-and-packages.sql` (#182): the 55 dishes of the list, packages
`Standart Menü` and `Ekonomik Menü` with rules, and the landing address, map link and contact card saved as a draft
(not published). By the owner's decision no sample weekly menu and no Saturday service day are stored; the customer
plans weeks in the app (`raw/2026-12-05-sample-data-scope.md`).
