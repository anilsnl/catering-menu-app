import { useTranslation } from "@cma/i18n/react";
import {
  Button,
  GlassPanel,
  IconButton,
  LanguageSwitcher,
  Sidebar,
  SkipLink,
  StatusPill,
  type SidebarLinkProps,
} from "@cma/ui";
import { useEffect, useState } from "react";
import { Link, Navigate, Outlet, useLocation } from "react-router-dom";
import tenant from "virtual:tenant";
import { AuthErrorScreen } from "../auth/AuthErrorScreen.tsx";
import { useAuth } from "../auth/AuthProvider.tsx";
import { AUTH_PATHS, canAccess, navFor, routeFor } from "../navigation.ts";
import { ForbiddenPage } from "../pages/ForbiddenPage.tsx";
import { Brand } from "./Brand.tsx";
import { withFirm } from "./firmSelection.ts";
import { FirmSwitcher } from "./FirmSwitcher.tsx";
import { useSelectedFirm } from "./useSelectedFirm.ts";

function RouterLink({ href, children, ...rest }: SidebarLinkProps) {
  return (
    <Link to={href} {...rest}>
      {children}
    </Link>
  );
}

function MenuIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M4 7h16M4 12h16M4 17h16" />
    </svg>
  );
}

/**
 * Oturum açmış kullanıcının yerleşimi. Rol dışı bir bölüme gidilirse sayfa bileşeni hiç bağlanmaz
 * (veri isteği gitmez), 403 ekranı çizilir. Yetki asıl olarak RLS'dedir.
 */
export function Shell() {
  const auth = useAuth();
  const { t, i18n } = useTranslation();
  const { pathname } = useLocation();
  // Mobil menü açıldığı adreste açık kalır; bir bölüme geçilince kendiliğinden kapanır
  const [menuOpenAt, setMenuOpenAt] = useState<string | null>(null);
  const menuOpen = menuOpenAt === pathname;
  // Birden fazla firması olan yetkili: seçili firma adreste (`?firma=`) ve bölümler arası korunur (#70)
  const selection = useSelectedFirm();
  const { firm, multiple, requested, select } = selection;
  useEffect(() => {
    // Adres her zaman gösterilen firmayı söylesin: yoksa ya da geçersiz/yetkisizse ilk firmaya düzelt
    if (multiple && firm && requested !== firm.id) select(firm.id, { replace: true });
  }, [multiple, firm, requested, select]);

  if (auth.status === "loading")
    return (
      <p className="admin-loading" role="status">
        {t("common.loading")}
      </p>
    );
  // Valid session, profile not loaded: retry in place, keeping the address
  if (auth.status === "error") return <AuthErrorScreen />;
  if (auth.status !== "ready") return <Navigate to={AUTH_PATHS.login} replace state={{ from: pathname }} />;

  const lang = i18n.resolvedLanguage ?? i18n.language;
  const items = navFor(auth.role).map((r) => ({
    id: r.key,
    label: t(`admin.nav.${r.key}`),
    href: withFirm(r.path, multiple ? firm?.id : null),
    color: r.color,
    current: routeFor(pathname)?.key === r.key,
  }));
  const forbidden = routeFor(pathname) !== undefined && !canAccess(auth.role, pathname);

  const footer = (
    <div className="admin-account">
      {auth.role === "firm_admin" ? (
        <div className="admin-account__firm">
          <StatusPill tone="role">{t("admin.role.firm_admin")}</StatusPill>
          {multiple ? (
            <FirmSwitcher selection={selection} />
          ) : (
            auth.firms.map((f) => <span key={f.id}>{f.name}</span>)
          )}
        </div>
      ) : (
        <StatusPill tone="info">{t("admin.role.catering_admin")}</StatusPill>
      )}
      <span className="admin-account__user">{auth.user.fullName ?? auth.user.email}</span>
      <LanguageSwitcher
        label={t("common.language")}
        locales={tenant.i18n.locales}
        value={lang}
        onChange={(l) => void i18n.changeLanguage(l)}
      />
      <Button variant="secondary" onClick={() => void auth.signOut()}>
        {t("common.signOut")}
      </Button>
    </div>
  );

  return (
    <div className="admin-shell">
      <SkipLink href="#icerik">{t("common.skipToContent")}</SkipLink>
      <Sidebar
        className="admin-sidebar"
        label={t("admin.nav.label")}
        items={items}
        brand={<Brand subtitle={t("admin.subtitle")} />}
        footer={footer}
        linkComponent={RouterLink}
      />

      <header className="admin-topbar glass">
        <Brand />
        <IconButton
          label={t("common.menu")}
          icon={<MenuIcon />}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpenAt(pathname)}
        />
      </header>
      <GlassPanel
        open={menuOpen}
        onClose={() => setMenuOpenAt(null)}
        title={tenant.name}
        closeLabel={t("common.close")}
        variant="sheet"
      >
        <Sidebar
          className="admin-sheet-nav"
          label={t("admin.nav.label")}
          items={items}
          footer={footer}
          linkComponent={RouterLink}
        />
      </GlassPanel>

      <main className="admin-main" id="icerik" tabIndex={-1}>
        {forbidden ? <ForbiddenPage /> : <Outlet />}
      </main>
    </div>
  );
}
