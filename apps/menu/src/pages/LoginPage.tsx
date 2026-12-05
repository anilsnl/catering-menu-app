import { useTranslation } from "@cma/i18n/react";
import { Button, DigitInput, GlassCard, Switch, TextField } from "@cma/ui";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { loadMenu } from "../menu/load.ts";
import { canRemember, employeeLogin, firmLoginInfo, sessions, type FirmLoginInfo } from "../api.ts";
import { FirmBadge } from "../components/Brand.tsx";
import { MenuLayout } from "../components/MenuLayout.tsx";
import { installMoment } from "../pwa/state.ts";
import { formatCountdown, takeQrFromUrl } from "../session.ts";
import { FirmCodeForm } from "./FirmCodeForm.tsx";

/** Stores the QR token from the address on the device and removes it from the address; else the stored one. */
function resolveQr(slug: string): string | null {
  const { qr, rest } = takeQrFromUrl(window.location.search);
  if (qr) {
    sessions.saveQr(slug, qr);
    window.history.replaceState(window.history.state, "", window.location.pathname + rest);
  }
  return qr ?? sessions.qr(slug);
}

/** Only https links are shown (an address entered by an admin cannot be `javascript:`). */
const safeUrl = (url: string | null | undefined) => {
  try {
    return url && new URL(url).protocol === "https:" ? url : undefined;
  } catch {
    return undefined;
  }
};

type FirmState = { key: string; result: FirmLoginInfo | "error" };
type LoginError = "invalid" | "network" | null;

/** One sign-in page per firm: another firm in the address starts over with that firm's token. */
export function LoginPage() {
  const slug = (useParams().firmSlug ?? "").toLowerCase();
  return <FirmLogin key={slug} slug={slug} />;
}

function FirmLogin({ slug }: { slug: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [qr, setQr] = useState(() => resolveQr(slug));
  /** The firm code was accepted on this page: focus moves to the sign-in heading once it renders. */
  const focusTitle = useRef(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [firm, setFirm] = useState<FirmState | null>(null);

  const [lastName, setLastName] = useState("");
  const [digits, setDigits] = useState("");
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<LoginError>(null);
  const [lockedUntil, setLockedUntil] = useState<number | null>(null);
  /** Lock duration (seconds) when the lock started: read out to screen readers once. */
  const [lockedFor, setLockedFor] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const storageNoteId = useId();

  const firmKey = `${slug}|${qr}|${attempt}`;
  useEffect(() => {
    // No token on this device (first launch of an iOS home screen app, cleared storage): nothing to check
    if (!qr) return;
    const ctrl = new AbortController();
    firmLoginInfo(slug, qr, ctrl.signal)
      .then((result) => setFirm({ key: firmKey, result }))
      .catch((e: Error) => e.name !== "AbortError" && setFirm({ key: firmKey, result: "error" }));
    return () => ctrl.abort();
  }, [slug, qr, firmKey]);

  // The menu screen chunk downloads in the background while the user types
  useEffect(() => {
    const id = window.setTimeout(() => void loadMenu(), 1500);
    return () => window.clearTimeout(id);
  }, []);

  // Lock countdown: once per second
  useEffect(() => {
    if (!lockedUntil) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [lockedUntil]);

  const info = firm?.key === firmKey ? firm.result : null;
  const resolved = info !== null;
  // A new lookup (firm code entered here, or "retry" after a failure) replaces the view: once it is shown, move
  // focus to its heading instead of leaving it on <body> (WCAG 2.4.3).
  useEffect(() => {
    if (!resolved || !focusTitle.current) return;
    focusTitle.current = false;
    titleRef.current?.focus();
  }, [resolved]);

  if (sessions.load(slug)) return <Navigate to={`/${slug}/menu`} replace />;

  /** Firm code entered on this page: the token is stored on the device and never enters the address. */
  function onFirmFound(foundSlug: string, token: string) {
    sessions.saveQr(foundSlug, token);
    if (foundSlug !== slug) return void navigate(`/${encodeURIComponent(foundSlug)}`);
    focusTitle.current = true;
    setQr(token);
  }

  const remaining = lockedUntil ? Math.max(0, (lockedUntil - now) / 1000) : 0;
  const locked = remaining > 0;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!qr || locked) return;
    setBusy(true);
    setError(null);
    try {
      const r = await employeeLogin({
        slug,
        qr,
        lastName: lastName.trim(),
        last4: digits,
        remember: remember && canRemember,
      });
      if (r.ok) {
        sessions.save(
          slug,
          { token: r.token, expiresAt: r.expires_at, firstName: r.employee.first_name, firm: r.firm },
          remember,
        );
        installMoment();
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
      // Network or server error (RpcError): the details are not wrong, the connection is
      setError("network");
    } finally {
      setBusy(false);
    }
  }

  if (!qr) {
    return (
      <MenuLayout title={t("menu.pwa.verify.title")}>
        <GlassCard className="menu-card" padding="lg">
          <h1 className="menu-title">{t("menu.pwa.verify.title")}</h1>
          {/* Without storage the token is gone after every reload: "type it once" would not hold (#166) */}
          <p className="secondary">{t(canRemember ? "menu.pwa.verify.body" : "menu.storage.verifyBody")}</p>
          <FirmCodeForm intro={false} onFound={onFirmFound} />
        </GlassCard>
      </MenuLayout>
    );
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
          <h1 ref={titleRef} className="menu-title" tabIndex={-1}>
            {title}
          </h1>
          {info === "error" ? (
            <Button
              onClick={() => {
                focusTitle.current = true;
                setAttempt((a) => a + 1);
              }}
            >
              {t("common.retry")}
            </Button>
          ) : (
            <p className="secondary">
              {info.error === "inactive" ? t("menu.firm.inactiveBody") : t("menu.firm.invalidBody")}
            </p>
          )}
          {/* The QR was renewed or mistyped: the code on the poster recovers in place (also in the installed app) */}
          {info !== "error" && info.error === "invalid" ? <FirmCodeForm onFound={onFirmFound} /> : null}
        </GlassCard>
      </MenuLayout>
    );
  }

  const canSubmit = lastName.trim().length >= 2 && digits.length === 4 && !locked && !busy;
  const kvkk = safeUrl(info.kvkk_url);
  // While locked, screen readers hear the message once with the initial duration; the visible countdown
  // updates every second but is not in a live region (so it is not read out every second).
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
        <h1 ref={titleRef} className="menu-title" tabIndex={-1}>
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
          {/* With storage blocked nothing outlives the page, so "remember me" cannot be offered (#166). A disabled
              switch leaves the tab order, so the reason is a note of its own that also describes the submit button */}
          <Switch
            className="menu-remember"
            label={t("menu.login.remember")}
            description={canRemember ? t("menu.login.rememberHint") : undefined}
            checked={remember && canRemember}
            onChange={setRemember}
            disabled={!canRemember}
          />
          {canRemember ? null : (
            <p id={storageNoteId} className="menu-help">
              {t("menu.storage.rememberBlocked")}
            </p>
          )}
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
          <Button
            type="submit"
            variant="primary"
            size="lg"
            block
            disabled={!canSubmit}
            aria-describedby={canRemember ? undefined : storageNoteId}
          >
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
