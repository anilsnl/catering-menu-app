# Pasife alınan yemek: yöneticiye seçim penceresi (#80, ekran)

Veri tarafı birleşti (`dish_future_usage`, `deactivate_dish`, pgTAP). Bu PR yalnızca Yemekler ekranı; migration yok.

## Akış

1. Formda "Aktif" kapatılıp kaydedilince (yalnızca aktif → pasif) önce `dish_future_usage(yemek)`.
2. Satır yoksa eskisi gibi tek PATCH (`is_active: false`).
3. Satır varsa pencere (`DeactivateDialog`): günler (gün, paket, yayında/taslak, kilitli, seçen sayısı), toplam seçim, kilitli gün notu, iki seçenek ve sonuçlarının açıklaması. Odak "Menülerde bırak"ta (yıkıcı olmayan).
4. Seçim: fotoğraf varsa yüklenir → alanlar PATCH (etkinlik hariç) → `deactivate_dish(yemek, çıkar)`. Sonuç cümlesi sayfanın `role="status"` bölgesinden; odak yemeğin kartına.
5. Pencere kapanırsa hiçbir şey kaydedilmez, odak "Kaydet"e. Hata pencerede, tekrar denenebilir; kullanım okunamazsa formda hata.

## Saf mantık (Vitest)

- `usageSummary(satırlar)`: gün, seçim, kilitli, çıkarılabilen gün ve seçim.
- `deactivationMessage(t, yemek, çıkar, sonuç)`: cümle kalıpları ve çoğullar sözlükte.

## Testler

- e2e (`dishes.spec.ts`): pencere içeriği, iki seçenek ve istek sırası/gövdeleri, duyuru, odak (kart, iptalde Kaydet), Esc ve Kapat, hata ve tekrar, kullanım okunamazsa, ileri kullanım yoksa doğrudan PATCH, axe, 390 px, ekran görüntüsü.
- Mutasyon: "bırak" seçilince de `true` gönderilirse test düşer.
