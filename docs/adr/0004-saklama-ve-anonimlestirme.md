# ADR 0004 — Saklama süreleri ve çalışan anonimleştirme

- Durum: Kabul edildi (seçim saklama süresi müşteri onayına kadar varsayılan)
- Tarih: 2026-12-04
- İlgili: ADR 0002 (yalnızca son 4 hane), issue #10, `docs/kvkk/veri-envanteri.md`

## Bağlam

Kişisel veri, işin gerektirdiğinden uzun tutulmamalı (KVKK m.4 ölçülülük, m.7 silme/anonimleştirme). Öte yandan mutabakat ve faturalama geçmiş günlerin porsiyon sayılarına dayanır: bir çalışan silinince o günlerin sayısı değişmemeli.

## Karar

| Veri | Süre | Nasıl |
|---|---|---|
| Giriş denemeleri (`login_attempts`) | 90 gün | Günlük temizlik |
| Çalışan oturumları (`app.employee_sessions`) | Süresi dolduktan 1 gün sonra | Günlük temizlik |
| Seçimler (`selections`) | `tenant_settings.selection_retention_months`, varsayılan 24 ay | Günlük temizlik |
| Çalışan kaydı | Silme talebine kadar | `anonymize_employee()` |

- **Günlük temizlik:** `app.purge_old_data()`, pg_cron ile her gece 00:23 UTC. API'den çağrılamaz.
  - Amendment (#143): raw login and firm code attempts are kept two days (longer than the longest throttling window), then counted per day and firm in `app.login_failure_daily`, which holds no personal data and is kept 90 days. Only failed logins against a known firm are stored. The `login_attempts` row in the table above is superseded.
- **Anonimleştirme:** Çalışan satırı silinmez. Ad ve soyad `—`, son 4 hane `0000` olur; çalışan pasife alınır ve oturumları silinir. Seçimler kalır, böylece raporlardaki günlük sayılar değişmez; rapor ekranları anonim çalışanın adını gösteremez çünkü ad artık veritabanında yoktur.
  - Amendment (#144): anonymization also deletes the employee's `settings_audit` entries (credential changes, firm moves, admin sign-outs), which link the employee id to firms and dates. One entry recording the anonymization itself (employee id, who, when) is kept as the accountability record for the erasure.
- **Yetki:** Anonimleştirmeyi yalnızca catering yöneticisi yapar. Firma yetkilisi çalışanı pasife alır; silme talebini catering'e iletir.
- **Aydınlatma metni:** URL `tenant_settings.kvkk_url`. Menü giriş ekranı oturum açmadan `public_settings()` ile alır ve bağlantıyı gösterir.

## Sonuçlar

- Anonimleştirme geri alınamaz. Admin arayüzü onay ister (#16).
- 24 ay müşteriyle netleşmedi; `open-questions.md` #13. Değişirse yalnızca ayar değişir.
- Yedekler 30 gün tutulduğu için silinen veri yedeklerden en geç 30 günde düşer.
