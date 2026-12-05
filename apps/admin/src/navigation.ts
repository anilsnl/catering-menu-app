// Admin bölümleri: menü, rota koruması ve rol ana sayfası buradan türetilir.
// Yetki asıl olarak veritabanında (RLS); bu tablo yalnızca deneyimi belirler.

export type Role = "catering_admin" | "firm_admin";

export type AppRoute = {
  /** Sözlük anahtarı: `admin.nav.<key>` */
  key: string;
  path: string;
  /** Kenar menüdeki renkli kare (tasarım tuvali); palet değişkeni, tema ile değişebilir. */
  color: string;
  roles: readonly Role[];
  /** Menüde görünmeden açabilen roller (ör. catering admin mutabakata firma ekranından gelir, #26). */
  linkedRoles?: readonly Role[];
};

export const ROUTES: readonly AppRoute[] = [
  { key: "weeklyMenu", path: "/haftalik-menu", color: "var(--palette-orange)", roles: ["catering_admin"] },
  { key: "dishes", path: "/yemekler", color: "var(--palette-green)", roles: ["catering_admin"] },
  { key: "packages", path: "/paketler", color: "var(--palette-purple)", roles: ["catering_admin"] },
  { key: "firms", path: "/firmalar", color: "var(--palette-blue)", roles: ["catering_admin"] },
  { key: "employees", path: "/calisanlar", color: "var(--palette-teal)", roles: ["catering_admin"] },
  { key: "selections", path: "/gunluk-secimler", color: "var(--palette-pink)", roles: ["catering_admin"] },
  { key: "landing", path: "/landing", color: "var(--palette-yellow)", roles: ["catering_admin"] },
  { key: "settings", path: "/ayarlar", color: "var(--palette-gray)", roles: ["catering_admin"] },
  { key: "admins", path: "/yoneticiler", color: "var(--palette-indigo)", roles: ["catering_admin"] },
  { key: "myEmployees", path: "/calisanlarim", color: "var(--palette-teal)", roles: ["firm_admin"] },
  {
    key: "reconciliation",
    path: "/mutabakat",
    color: "var(--palette-green)",
    roles: ["firm_admin"],
    linkedRoles: ["catering_admin"],
  },
  { key: "qrPoster", path: "/qr-afisi", color: "var(--palette-orange)", roles: ["firm_admin"] },
];

/** Kimlik doğrulama ekranları (oturumsuz erişilir). */
export const AUTH_PATHS = { login: "/giris", setPassword: "/auth/set-password" } as const;

export const navFor = (role: Role) => ROUTES.filter((r) => r.roles.includes(role));

export const homeFor = (role: Role) => navFor(role)[0]?.path ?? "/";

/** Yolun ait olduğu bölüm (`/yemekler/123` → yemekler). */
export const routeFor = (path: string) =>
  ROUTES.find((r) => path === r.path || path.startsWith(`${r.path}/`));

export const canAccess = (role: Role, path: string) => {
  const r = routeFor(path);
  return !!r && (r.roles.includes(role) || !!r.linkedRoles?.includes(role));
};
