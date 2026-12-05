import { safeStorage } from "@cma/config/storage";
import { createI18n } from "@cma/i18n";
import features from "@cma/i18n/features/admin";
import tenant from "virtual:tenant";

/**
 * The tenant's locales only; order: stored preference → browser language → tenant default. The preference is
 * kept in `localStorage`, or in memory when the browser blocks it (#166).
 * Of the feature dictionaries only the `admin-*` files enter this app (#75).
 */
export const i18n = createI18n({ ...tenant.i18n, features, storage: safeStorage("local") });
