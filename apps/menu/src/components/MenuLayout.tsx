import { useTranslation } from "@cma/i18n/react";
import { LanguageSwitcher } from "@cma/ui";
import { useEffect, type ReactNode } from "react";
import tenant from "virtual:tenant";
import { CateringBrand } from "./Brand.tsx";

const TILES = Array.from({ length: 12 }, (_, i) => i);

/** Giriş ekranlarının zemini: tabak döşemeleri (dekoratif), koyu geçiş, dil seçici ve catering markası (#23). */
export function MenuLayout({ title, children }: { title: string; children: ReactNode }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? i18n.language;
  useEffect(() => {
    document.title = `${title} · ${tenant.name}`;
  }, [title]);
  return (
    <div className="menu-screen">
      <div className="menu-backdrop" aria-hidden="true">
        {TILES.map((i) => (
          <span key={i} className="menu-backdrop__tile" />
        ))}
      </div>
      <div className="menu-lang">
        <LanguageSwitcher
          label={t("common.language")}
          locales={tenant.i18n.locales}
          value={lang}
          onChange={(l) => void i18n.changeLanguage(l)}
        />
      </div>
      <main className="menu-main">
        <CateringBrand size="lg" />
        {children}
      </main>
    </div>
  );
}
