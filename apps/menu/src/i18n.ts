import { createI18n } from "@cma/i18n";
import tenant from "virtual:tenant";

/** Yalnızca tenant'ın dilleri; sıra: kayıtlı tercih → tarayıcı dili → tenant varsayılanı. */
export const i18n = createI18n(tenant.i18n);
