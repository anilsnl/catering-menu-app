import { t } from "@cma/i18n";
import { GlassCard } from "@cma/ui";

export function App() {
  return (
    <main className="app-shell">
      <GlassCard>
        <h1 className="large-title">{t("admin.title")}</h1>
        <p className="secondary">{t("common.scaffoldNote")}</p>
      </GlassCard>
    </main>
  );
}
