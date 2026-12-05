import { useTranslation } from "@cma/i18n/react";
import { Button } from "@cma/ui";
import { useFocusHeadingOnMount } from "../errors/focus.ts";
import { AuthLayout } from "../pages/AuthLayout.tsx";
import { useAuth } from "./AuthProvider.tsx";

/**
 * Shown when the session is valid but the profile or firms could not be loaded (`status: "error"`). It is not the
 * sign-in form: signing in again would not help. Retry reloads the profile; sign-out is the way out.
 */
export function AuthErrorScreen() {
  const auth = useAuth();
  const { t } = useTranslation();
  // Also after a failed retry: the screen mounts again and focus returns to its heading
  useFocusHeadingOnMount();
  return (
    <AuthLayout title={t("admin.errors.authTitle")}>
      <p role="alert">{t("admin.errors.authBody")}</p>
      <div className="admin-form">
        <Button variant="primary" size="lg" block onClick={auth.retry}>
          {t("common.retry")}
        </Button>
        <Button variant="plain" onClick={() => void auth.signOut()}>
          {t("common.signOut")}
        </Button>
      </div>
    </AuthLayout>
  );
}
