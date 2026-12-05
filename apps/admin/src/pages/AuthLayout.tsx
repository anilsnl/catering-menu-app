import { useTranslation } from "@cma/i18n/react";
import { GlassCard, LanguageSwitcher } from "@cma/ui";
import { useEffect, type ReactNode, type Ref } from "react";
import tenant from "virtual:tenant";
import { Brand } from "../layout/Brand.tsx";

/** Giriş ve şifre ekranlarının ortak cam paneli. */
export function AuthLayout({
  title,
  headingRef,
  children,
}: {
  title: string;
  /** The page heading; focusable from script so a view change on the same route can move focus to it. */
  headingRef?: Ref<HTMLHeadingElement>;
  children: ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? i18n.language;
  useEffect(() => {
    document.title = `${title} · ${tenant.name}`;
  }, [title]);
  return (
    <main className="admin-auth">
      <div className="admin-auth__lang">
        <LanguageSwitcher
          label={t("common.language")}
          locales={tenant.i18n.locales}
          value={lang}
          onChange={(l) => void i18n.changeLanguage(l)}
        />
      </div>
      <GlassCard className="admin-auth__card" padding="lg">
        <Brand subtitle={t("admin.subtitle")} />
        <h1 ref={headingRef} tabIndex={-1} className="admin-auth__title">
          {title}
        </h1>
        {children}
      </GlassCard>
    </main>
  );
}
