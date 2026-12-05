import { useTranslation } from "@cma/i18n/react";
import { Button } from "@cma/ui";
import { useStaleReload } from "./update.ts";
import "./pwa.css";

/** Yeni sürüm hazır: kullanıcı kaydettikten sonra "Yenile" ile geçer (#24). */
export function UpdateToast() {
  const { t } = useTranslation();
  const reload = useStaleReload();
  if (!reload) return null;
  return (
    <div className="admin-update glass" role="status">
      <p>{t("admin.pwa.update.ready")}</p>
      <Button variant="primary" onClick={reload}>
        {t("admin.pwa.update.reload")}
      </Button>
    </div>
  );
}
