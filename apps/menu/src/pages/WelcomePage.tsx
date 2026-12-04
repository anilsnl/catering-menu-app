import { useTranslation } from "@cma/i18n/react";
import { Button, GlassCard } from "@cma/ui";
import { useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { employeeLogout, sessions } from "../api.ts";
import { FirmBadge } from "../components/FirmBadge.tsx";
import { MenuLayout } from "../components/MenuLayout.tsx";

/** Giriş sonrası: haftalık menü #21'de bu adrese gelir. */
export function WelcomePage() {
  const { t } = useTranslation();
  const slug = (useParams().firmSlug ?? "").toLowerCase();
  const navigate = useNavigate();
  const [session] = useState(() => sessions.load(slug));
  if (!session) return <Navigate to={`/${slug}`} replace />;

  async function signOut() {
    // Sunucudaki oturum silinir; ağ yoksa da yerel oturum temizlenir
    await employeeLogout(session!.token).catch(() => undefined);
    sessions.clear(slug);
    navigate(`/${slug}`, { replace: true });
  }

  return (
    <MenuLayout title={t("menu.welcome.title", { name: session.firstName })}>
      <FirmBadge firm={session.firm} />
      <GlassCard className="menu-card" padding="lg">
        <h1 className="menu-title">{t("menu.welcome.title", { name: session.firstName })}</h1>
        <p className="secondary">{t("menu.welcome.body")}</p>
        <Button onClick={() => void signOut()}>{t("common.signOut")}</Button>
      </GlassCard>
    </MenuLayout>
  );
}
