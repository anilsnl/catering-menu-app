import { useTranslation } from "@cma/i18n/react";
import { Button, DigitInput, GlassCard, Switch, TextField } from "@cma/ui";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { loadMenu } from "../menu/load.ts";
import { employeeLogin, firmLoginInfo, sessions, type FirmLoginInfo } from "../api.ts";
import { FirmBadge } from "../components/Brand.tsx";
import { MenuLayout } from "../components/MenuLayout.tsx";
import { formatCountdown, takeQrFromUrl } from "../session.ts";

/** Adresteki QR token'ı cihazda saklar ve adresten siler; yoksa önceden saklananı kullanır. */
function resolveQr(slug: string): string | null {
  const { qr, rest } = takeQrFromUrl(window.location.search);
  if (qr) {
    sessions.saveQr(slug, qr);
    window.history.replaceState(window.history.state, "", window.location.pathname + rest);
  }
  return qr ?? sessions.qr(slug);
}

/** Yalnızca https bağlantı gösterilir (yöneticinin girdiği adres `javascript:` olamaz). */
const safeUrl = (url: string | null | undefined) => {
  try {
    return url && new URL(url).protocol === "https:" ? url : undefined;
  } catch {
    return undefined;
  }
};

type FirmState = { key: string; result: FirmLoginInfo | "error" };
type LoginError = "invalid" | "network" | null;

export function LoginPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const slug = (useParams().firmSlug ?? "").toLowerCase();
  const [qr] = useState(() => resolveQr(slug));
  const [attempt, setAttempt] = useState(0);
  const [firm, setFirm] = useState<FirmState | null>(null);

  const [lastName, setLastName] = useState("");
  const [digits, setDigits] = useState("");
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<LoginError>(null);
  const [lockedUntil, setLockedUntil] = useState<number | null>(null);
  /** Kilidin başladığı andaki süre (saniye): ekran okuyucuya bir kez okunur. */
  const [lockedFor, setLockedFor] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const firmKey = `${slug}|${qr}|${attempt}`;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const ctrl = new AbortController();
    firmLoginInfo(slug, qr, ctrl.signal)
      .then((result) => setFirm({ key: firmKey, result }))
      .catch((e: Error) => e.name !== "AbortError" && setFirm({ key: firmKey, result: "error" }));
    return () => ctrl.abort();
  }, [slug, qr, firmKey]);

  // Menü ekranı parçası giriş yazılırken arka planda iner
  useEffect(() => {
    const id = window.setTimeout(() => void loadMenu(), 1500);
    return () => window.clearTimeout(id);
  }, []);

  // Kilit geri sayımı: saniyede bir
  useEffect(() => {
    if (!lockedUntil) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [lockedUntil]);

  const info = firm?.key === firmKey ? firm.result : null;
  const resolved = info !== null;
  // "Retry" replaces the error card with the loading state and then the form (or the error again): move focus to
  // the heading of the view that appears instead of leaving it on <body> (WCAG 2.4.3).
  useEffect(() => {
    if (attempt > 0 && resolved) heading.current?.focus();
  }, [attempt, resolved]);

  if (sessions.load(slug)) return <Navigate to={`/${slug}/menu`} replace />;

  const remaining = lockedUntil ? Math.max(0, (lockedUntil - now) / 1000) : 0;
  const locked = remaining > 0;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!qr || locked) return;
    setBusy(true);
    setError(null);
    try {
      const r = await employeeLogin({ slug, qr, lastName: lastName.trim(), last4: digits, remember });
      if (r.ok) {
        sessions.save(
          slug,
          { token: r.token, expiresAt: r.expires_at, firstName: r.employee.first_name, firm: r.firm },
          remember,
        );
        navigate(`/${slug}/menu`, { replace: true });
        return;
      }
      if (r.error === "locked") {
        setLockedUntil(Date.now() + r.retry_after * 1000);
        setLockedFor(r.retry_after);
        setNow(Date.now());
      } else {
        setError("invalid");
      }
    } catch {
      // Ağ ya da sunucu hatası (RpcError): bilgiler yanlış değil, bağlantı sorunu
      setError("network");
    } finally {
      setBusy(false);
    }
  }

  if (info === null) {
    return (
      <MenuLayout title={t("menu.title")}>
        <p className="menu-loading" role="status">
          {t("common.loading")}
        </p>
      </MenuLayout>
    );
  }

  if (info === "error" || !info.ok) {
    const title =
      info === "error"
        ? t("menu.firm.loadError")
        : info.error === "inactive"
          ? t("menu.firm.inactiveTitle", { firm: info.firm.name })
          : t("menu.firm.invalidTitle");
    return (
      <MenuLayout title={title}>
        <GlassCard className="menu-card" padding="lg">
          <h1 ref={heading} tabIndex={-1} className="menu-title">
            {title}
          </h1>
          {info === "error" ? (
            <Button onClick={() => setAttempt((a) => a + 1)}>{t("common.retry")}</Button>
          ) : (
            <p className="secondary">
              {info.error === "inactive" ? t("menu.firm.inactiveBody") : t("menu.firm.invalidBody")}
            </p>
          )}
        </GlassCard>
      </MenuLayout>
    );
  }

  const ready = lastName.trim().length >= 2 && digits.length === 4 && !locked && !busy;
  const kvkk = safeUrl(info.kvkk_url);
  // Kilitte ekran okuyucuya bir kez, kilidin başındaki süreyle duyurulur; görünen sayaç saniyede
  // bir güncellenir ama canlı bölgede değildir (her saniye okunmasın).
  const lockMessage = (seconds: number) => t("menu.login.locked", { time: formatCountdown(seconds) });
  const message = locked
    ? null
    : error === "invalid"
      ? t("menu.login.invalid")
      : error === "network"
        ? t("menu.login.network")
        : null;

  return (
    <MenuLayout title={t("menu.title")}>
      <FirmBadge firm={info.firm} verified />
      <GlassCard className="menu-card" padding="lg">
        <h1 ref={heading} tabIndex={-1} className="menu-title">
          {t("menu.title")}
        </h1>
        <form className="menu-form" onSubmit={(e) => void submit(e)} noValidate>
          <TextField
            label={t("menu.login.lastName")}
            placeholder={t("menu.login.lastNamePlaceholder")}
            autoComplete="family-name"
            autoCapitalize="words"
            enterKeyHint="next"
            size="lg"
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
          />
          <DigitInput label={t("menu.login.last4")} value={digits} onChange={setDigits} />
          <Switch
            label={t("menu.login.remember")}
            description={t("menu.login.rememberHint")}
            checked={remember}
            onChange={setRemember}
          />
          {locked && lockedFor ? (
            <div className="menu-error">
              <p className="visually-hidden" role="alert">
                {lockMessage(lockedFor)}
              </p>
              <p aria-hidden="true">{lockMessage(remaining)}</p>
            </div>
          ) : message ? (
            <p className="menu-error" role="alert">
              {message}
            </p>
          ) : null}
          <Button type="submit" variant="primary" size="lg" block disabled={!ready}>
            {t("menu.login.submit")}
          </Button>
        </form>
        <p className="menu-help">{t("menu.login.help")}</p>
        {kvkk ? (
          <a className="menu-link" href={kvkk} target="_blank" rel="noopener noreferrer">
            {t("menu.login.privacy")}
          </a>
        ) : null}
      </GlassCard>
    </MenuLayout>
  );
}
