import { createI18n } from "@cma/i18n";
import features from "@cma/i18n/features/menu";
import tenant from "virtual:tenant";

/**
 * Yalnızca tenant'ın dilleri; sıra: kayıtlı tercih → tarayıcı dili → tenant varsayılanı.
 * Özellik sözlüklerinden yalnızca `menu-*` dosyaları bu uygulamaya girer (#75).
 */
export const i18n = createI18n({ ...tenant.i18n, features });
