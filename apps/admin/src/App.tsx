import { createFormatters } from "@cma/i18n";
import { useTranslation } from "@cma/i18n/react";
import { GlassCard, LanguageSwitcher } from "@cma/ui";
import { useEffect, useMemo } from "react";
import tenant from "virtual:tenant";

export function App() {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? i18n.language;
  const fmt = useMemo(() => createFormatters(lang, tenant.timezone), [lang]);

  useEffect(() => {
    document.title = `${t("admin.title")} · ${tenant.name}`;
  }, [t, lang]);

  return (
    <main className="app-shell">
      <header className="top-bar">
        <LanguageSwitcher
          label={t("common.language")}
          locales={tenant.i18n.locales}
          value={lang}
          onChange={(l) => void i18n.changeLanguage(l)}
        />
      </header>
      <GlassCard>
        {tenant.brand.logo && <img src={tenant.brand.logo} alt={tenant.name} height={40} />}
        <p className="secondary">{tenant.name}</p>
        <h1 className="large-title">{t("admin.title")}</h1>
        <p className="secondary">{t("common.today", { date: fmt.dayLabel(new Date()) })}</p>
        <p className="secondary">{t("common.scaffoldNote")}</p>
      </GlassCard>
    </main>
  );
}
