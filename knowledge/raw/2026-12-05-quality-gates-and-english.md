# 2026-12-05 — Owner requests: UX review panel, English-only code, project skills

Source: Anıl (project owner) in the Claude Code session, 5 December 2026. Verbatim (Turkish, transcribed from voice; autocorrect slips kept), followed by an English summary.

## Verbatim

> Bu arada işi biten PR'lar ölçülebilir. Onların beklemesine gerek yok. Bu arada UI UX kontrol noktalarına şöyle bir şey daha ekleyelim. Hatta on direkt paralelde de şu anda başlatabilirsin. Malta ajanlı bir senaryo gibi düşün. İşte bunu sıkı denetleyecek Malta ajanlarının oluşturduğu bir kuruma şey yapacaksın. Bu profilde şey gibi olacak. Örneğin Apple'da çalışan UX mühendisi, kıdemli UX mühendisi ya da UX'i iyi olduğu bilinen firmalarda çalışan böyle birkaç tane sample firma seçebiliriz. Google'da çalışan olabilir. Mesela UI ve UX mühendisi ama Apple bu konuda şey olduğu için biraz sonra örnek verdim. Online internetten ajanların definition'larını tanımlarken bunların internetten speklerini, beklentilerini, bunların karakteristik şeylerini yapıp UI UX onlara review ettirebiliriz. Bir quality gate daha eklemiş oluruz.

> Bir de teknik tarafta Claude Code benzeri şeyler düzgün çalışabilsin diye. Bizim skill'lerimiz falan yok. Onlar niye yok? Onları falan belki şey yapabiliriz. Faydalı olabilecek skill'ler varsa onların oluşturulması. Bir de teknik dokümantasyonu İngilizce yapmak daha faydalı olabilirlerdi. Farklı modellerle, farklı şeylerle de geliştirme yapılacaksa aynı şekilde kodun içinde de herhangi bir şekilde Türkçe ifade bulunmaması gerekiyor. Yani kodun baştan sona İngilizce ilerlemesi gerekiyor. Herhangi bir şekilde Türkçe bir şey olmaması gerekiyor. Kod ve koda dair şeylerden.

Answers to follow-up questions:

> (Stopped agents) Kaldıkları yerden devam.

> (Applied migrations) Yeni başlanacaklarda bu bir core 6 gate olsun. Bunlar düzeltirsin. Mevcutları da mevcut işin hiçbirisine dokunmuyorsa yeni iş raporları da düzeltirsin. Tabi burada şey önemli, atıyorum Türkçe ifade veri tabanında kayıtlı olacak tabi, mesela hata mesajları adı üstünde, yani adamın dili neyse o dilde görülecek, onda aynı sıkıntı yok da. Yani onun dışındaki yerlerde veri tabanında atıyorum kolon isimleri bilmem neleri falan gidip Türkçe isimlendirilmeyecek, kodda variable isimleri bilmem neler. Burada tamamen kurumsal standartları takip edeceğiz. Yani hedef şu, hedef örtüsünü söyleyeyim. Apple'da, Microsoft'ta ya da Meta'da çalışan bir mühendis kodu incelediğinde bu ne bok gibi kod demesin. Yani basit olabilir, basit olmasında zaten sıkıntı yok. Anlaşılabilir olabilir. Gidip oradaki gibi kompleks de olmayacak. Oranın ihtiyaçları, buranın ihtiyaçları biri değil ama kodun çoktan bir standardı olsun.

> (User-facing URL paths such as /calisanlar, ?firma=) Türkçe kalsın.

## English summary

1. PRs that are finished can be merged without waiting.
2. Add a UX quality gate: a panel of reviewer agents modelled on senior UX/UI engineers at companies known for UX (Apple first, Google, others). Their definitions must be grounded in the companies' public specs and expectations found online.
3. The repo has no project skills; create useful ones so Claude Code and other tools/models work well.
4. Technical documentation in English.
5. Everything code-related in English, end to end: identifiers, comments, tests, docs. Turkish only as product content: data the user sees in their language (e.g. localized error messages), not schema or variable names.
6. English is a core gate for new work. Existing Turkish code is fixed as separate new work items where it does not collide with work in progress.
7. Target: corporate engineering standards. An engineer from Apple, Microsoft or Meta should not find the code sloppy. Simple and understandable is fine; no big-company complexity.
8. User-facing URL paths and query parameters stay Turkish.
9. Resume the stopped agents.
