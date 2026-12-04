import { t } from "@cma/i18n";
import { GlassCard } from "@cma/ui";
import tenant from "virtual:tenant";

export function App() {
  return (
    <main className="app-shell">
      <GlassCard>
        {tenant.brand.logo && <img src={tenant.brand.logo} alt={tenant.name} height={40} />}
        <p className="secondary">{tenant.name}</p>
        <h1 className="large-title">{t("admin.title")}</h1>
        <p className="secondary">{t("common.scaffoldNote")}</p>
      </GlassCard>
    </main>
  );
}
