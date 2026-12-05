import { imageUrl, logoBackdrop, withLogoBackdrop, type LogoBackdrop } from "@cma/supabase/images";
import { Button, SegmentedControl } from "@cma/ui";
import { useEffect, useId, useRef, useState } from "react";
import tenant from "virtual:tenant";
import {
  ImageError,
  describeImageError,
  drawCrop,
  prepareImage,
  readImage,
  uploadImage,
  type SourceImage,
} from "../../shared/images/index.ts";
import { setFirmLogo } from "./api.ts";
import { logoAspect, needsBackdrop, type LogoShape } from "./logo.ts";
import "./logo.css";
import { useText } from "./useText.ts";

/** Kısa kenar en az: küçük logolar 400 px'e büyütülür, bundan küçüğü bulanık olur. */
const MIN_SOURCE_PX = 48;
/** Zemin hesabı için küçültülmüş genişlik (piksel sayısı yeter, hız önemli). */
const SAMPLE_PX = 96;
const PREVIEW_PX = 400;

type Picked = { source: SourceImage; shape: LogoShape; preview: string; backdrop: LogoBackdrop };
type Busy = null | "save" | "remove";

/** Seçilen görselin kırpılmış önizlemesi (data: adresi) ve gereken zemin. */
function analyse(source: SourceImage, shape: LogoShape): Omit<Picked, "source" | "shape"> {
  const aspect = logoAspect(source.width, source.height, shape);
  const canvas = document.createElement("canvas");
  drawCrop(canvas, source, { aspect, width: SAMPLE_PX });
  const ctx = canvas.getContext("2d");
  const backdrop = ctx ? needsBackdrop(ctx.getImageData(0, 0, canvas.width, canvas.height).data) : null;
  drawCrop(canvas, source, { aspect, width: PREVIEW_PX });
  return { preview: canvas.toDataURL("image/png"), backdrop };
}

/**
 * Firma logosu (#23): catering yöneticisi Firmalar detayında, firma yetkilisi QR afişi sayfasında kendi
 * firması için. Görsel tarayıcıda hazırlanır (ortak modül: WebP, üretilemezse PNG; tek boyut 400 px),
 * oran "olduğu gibi" ya da kare. Koyu ya da açık zeminde okunup okunmadığı piksellerden hesaplanır ve
 * anahtara yazılır; menü buna göre açık kapsül kullanır. Seçim `set_firm_logo` ile (yetki sunucuda).
 * `features.coBranding` kapalıysa çağıran bu bölümü göstermez.
 */
export function FirmLogo({
  firmId,
  firmName,
  logoPath,
  onChange,
  headingLevel = 3,
}: {
  firmId: string;
  firmName: string;
  logoPath: string | null;
  onChange: (key: string | null) => void;
  headingLevel?: 2 | 3;
}) {
  const { t } = useText();
  const fileRef = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  // İşlemden sonra odaklanacak düğme (kaybolan düğmenin yerine); render sonrası uygulanır
  const focusNext = useRef<"choose" | "change" | null>(null);
  const titleId = useId();
  const hintId = useId();
  const chooseId = useId();
  const changeId = useId();

  useEffect(() => {
    if (!focusNext.current) return;
    document.getElementById(focusNext.current === "choose" ? chooseId : changeId)?.focus();
    focusNext.current = null;
  });

  const Heading = headingLevel === 2 ? "h2" : "h3";
  const saved = logoPath ? savedUrl(logoPath) : null;
  const current = picked
    ? { src: picked.preview, backdrop: picked.backdrop }
    : logoPath && saved
      ? { src: saved, backdrop: logoBackdrop(logoPath) }
      : null;

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError("");
    setNotice("");
    try {
      const source = await readImage(file, { minSide: MIN_SOURCE_PX });
      setPicked({ source, shape: "free", ...analyse(source, "free") });
    } catch (e) {
      const { key, params } = describeImageError(e);
      setError(t(key, params));
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function setShape(shape: LogoShape) {
    if (picked) setPicked({ ...picked, shape, ...analyse(picked.source, shape) });
  }

  async function save() {
    if (!picked || busy) return;
    setBusy("save");
    setError("");
    try {
      const { source, shape, backdrop } = picked;
      const img = await prepareImage(source, {
        bucket: "firm-logos",
        folder: firmId,
        aspect: logoAspect(source.width, source.height, shape),
        sizes: [400],
      });
      const key = withLogoBackdrop(img.key, backdrop);
      await uploadImage({ ...img, key });
      await setFirmLogo(firmId, key);
      source.bitmap.close();
      setPicked(null);
      onChange(key);
      setNotice(t("admin.firms.logo.saved"));
      focusNext.current = "change";
    } catch (e) {
      setError(failure(e));
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (busy) return;
    setBusy("remove");
    setError("");
    setNotice("");
    try {
      await setFirmLogo(firmId, null);
      onChange(null);
      setNotice(t("admin.firms.logo.removed"));
      focusNext.current = "choose";
    } catch (e) {
      setError(failure(e));
    } finally {
      setBusy(null);
    }
  }

  function cancel() {
    picked?.source.bitmap.close();
    setPicked(null);
    setError("");
    focusNext.current = logoPath ? "change" : "choose";
  }

  function failure(e: unknown) {
    if (e instanceof ImageError) {
      const { key, params } = describeImageError(e);
      return t(key, params);
    }
    if ((e as { code?: string }).code === "42501") return t("admin.firms.logo.errors.forbidden");
    return t("admin.firms.logo.errors.save");
  }

  const badgeText = t("admin.firms.logo.badge", { firm: firmName });
  return (
    <section className="fm-section fl" aria-labelledby={titleId}>
      <Heading id={titleId} className="fm-section__title">
        {t("admin.firms.logo.title")}
      </Heading>
      <p className="secondary fm-section__note">{t("admin.firms.logo.note", { firm: firmName })}</p>

      <div className="fl-previews">
        <figure className="fl-preview fl-preview--screen">
          <span className="fl-badge glass">
            {current ? (
              <span className={current.backdrop === "light" ? "fl-logo fl-logo--light" : "fl-logo"}>
                <img src={current.src} alt={t("admin.firms.logo.alt", { firm: firmName })} />
              </span>
            ) : null}
            <span className="fl-badge__name">{badgeText}</span>
          </span>
          <figcaption>{t("admin.firms.logo.onMenu")}</figcaption>
        </figure>
        {current ? (
          <figure className="fl-preview fl-preview--paper">
            <span className={current.backdrop === "dark" ? "fl-logo fl-logo--dark" : "fl-logo"}>
              <img src={current.src} alt="" />
            </span>
            <figcaption>{t("admin.firms.logo.onPoster")}</figcaption>
          </figure>
        ) : null}
      </div>

      {!current ? <p className="secondary fl-note">{t("admin.firms.logo.none")}</p> : null}
      {current?.backdrop ? (
        <p className="secondary fl-note">
          {t(current.backdrop === "light" ? "admin.firms.logo.capsuleLight" : "admin.firms.logo.capsuleDark")}
        </p>
      ) : null}

      {picked ? (
        <>
          <SegmentedControl
            label={t("admin.firms.logo.shape")}
            showLabel
            value={picked.shape}
            onChange={setShape}
            options={(["free", "square"] as const).map((s) => ({
              value: s,
              label: t(`admin.firms.logo.shapes.${s}`),
            }))}
          />
          <div className="fl-actions">
            <Button variant="primary" aria-disabled={busy !== null || undefined} onClick={() => void save()}>
              {busy === "save" ? t("admin.firms.logo.saving") : t("admin.firms.logo.save")}
            </Button>
            <Button onClick={() => !busy && cancel()} aria-disabled={busy !== null || undefined}>
              {t("admin.firms.logo.cancel")}
            </Button>
          </div>
        </>
      ) : (
        <div className="fl-actions">
          <Button
            id={logoPath ? changeId : chooseId}
            aria-describedby={hintId}
            onClick={() => !busy && fileRef.current?.click()}
            aria-disabled={busy !== null || undefined}
          >
            {t(logoPath ? "admin.firms.logo.change" : "admin.firms.logo.choose")}
          </Button>
          {logoPath ? (
            <Button
              variant="destructive"
              aria-disabled={busy !== null || undefined}
              onClick={() => void remove()}
            >
              {busy === "remove" ? t("admin.firms.logo.removing") : t("admin.firms.logo.remove")}
            </Button>
          ) : null}
        </div>
      )}
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/webp,image/jpeg"
        hidden
        onChange={(e) => void onFile(e.currentTarget.files?.[0])}
      />
      <p id={hintId} className="cma-field__hint">
        {t("admin.firms.logo.hint")}
      </p>
      <p role="status" className="fm-notice">
        {notice}
      </p>
      {error ? (
        <p role="alert" className="fm-error">
          {error}
        </p>
      ) : null}
    </section>
  );
}

/** Kayıtlı logonun adresi; bozuk anahtar görsel göstermez. */
function savedUrl(key: string): string | null {
  try {
    return imageUrl(tenant.supabase.url, "firm-logos", key, 400);
  } catch {
    return null;
  }
}
