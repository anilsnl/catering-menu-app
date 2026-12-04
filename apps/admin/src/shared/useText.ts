// Admin ekranlarının ortak metin kancası (#73): `t`, `lang`, `text` (`*_i18n`), `fmt` ve dil adları
// tenant'ın varsayılan diline ve saat dilimine bağlı. Ekrana özel biçimler bunun üstüne kurulur
// (ör. `features/weeklyMenu/useText.ts`).
import { useLocaleText } from "@cma/i18n/react";
import tenant from "virtual:tenant";

const OPTIONS = { defaultLocale: tenant.i18n.defaultLocale, timeZone: tenant.timezone };

export const useText = () => useLocaleText(OPTIONS);
