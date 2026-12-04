import { useTranslation } from "@cma/i18n/react";
import { Avatar, Button, GlassPanel, LanguageSwitcher } from "@cma/ui";
import tenant from "virtual:tenant";
import { useWeek } from "./WeekProvider.tsx";

/** Hesap: ad, firma, dil ve çıkış. */
export function AccountSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const { session, signOut } = useWeek();
  const lang = i18n.resolvedLanguage ?? i18n.language;
  return (
    <GlassPanel
      open={open}
      onClose={onClose}
      variant="sheet"
      title={session.firstName}
      closeLabel={t("common.close")}
    >
      <div className="menu-account">
        <Avatar name={session.firstName} locale={lang} size="lg" />
        <p className="secondary">{session.firm.name}</p>
      </div>
      <LanguageSwitcher
        label={t("common.language")}
        locales={tenant.i18n.locales}
        value={lang}
        onChange={(l) => void i18n.changeLanguage(l)}
      />
      <Button onClick={() => void signOut()}>{t("common.signOut")}</Button>
    </GlassPanel>
  );
}
