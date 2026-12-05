import { imageSrcSet, imageUrl } from "@cma/supabase/images";
import { Button, DishImage } from "@cma/ui";
import { useEffect, useId, useState } from "react";
import tenant from "virtual:tenant";
import { describeImageError, prepareImage, readImage, uploadImage } from "../../shared/images/index.ts";
import { useText } from "../../shared/useText.ts";

/** Paket kapağı 4:3, ortadan kırpılır. */
const COVER_ASPECT = 4 / 3;

/** Görseli hazırlar ve `packages` bucket'ına yükler; anahtarı ve önizleme için 800 px görseli döner. */
async function uploadCover(file: File): Promise<{ key: string; preview: Blob }> {
  const src = await readImage(file);
  let img;
  try {
    img = await prepareImage(src, { bucket: "packages", aspect: COVER_ASPECT });
  } finally {
    src.bitmap.close();
  }
  const key = await uploadImage(img);
  const preview = (img.files.find((f) => f.size === 800) ?? img.files[0])!.blob;
  return { key, preview };
}

type Status = { kind: "idle" } | { kind: "working" } | { kind: "ready" } | { kind: "error"; message: string };

/**
 * Kapak görseli: seçilen dosya tarayıcıda küçültülüp (WebP; Safari'de JPEG) hemen yüklenir; anahtar formda tutulur ve
 * paket kaydedilince `cover_path` olur. Yükleme durumu `role="status"`, hata `role="alert"` ile duyurulur.
 */
export function CoverField({
  value,
  packageName,
  onChange,
}: {
  value: string | null;
  packageName: string;
  onChange: (key: string | null) => void;
}) {
  const { t } = useText();
  const hintId = useId();
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [preview, setPreview] = useState<{ key: string; url: string } | null>(null);

  useEffect(() => () => (preview ? URL.revokeObjectURL(preview.url) : undefined), [preview]);

  async function pick(file: File | undefined) {
    if (!file) return;
    setStatus({ kind: "working" });
    try {
      const { key, preview: blob } = await uploadCover(file);
      setPreview({ key, url: URL.createObjectURL(blob) });
      onChange(key);
      setStatus({ kind: "ready" });
    } catch (e) {
      const { key, params } = describeImageError(e);
      setStatus({ kind: "error", message: t(key, params) });
    }
  }

  const local = preview && preview.key === value ? preview.url : null;
  const alt = t("admin.packages.coverAlt", { name: packageName });
  const label = value ? t("admin.packages.coverChange") : t("admin.packages.coverChoose");

  return (
    <section className="pk-section" aria-labelledby={`${hintId}-title`}>
      <h3 id={`${hintId}-title`} className="pk-section__title">
        {t("admin.packages.cover")}
      </h3>
      {value ? (
        <DishImage
          size="fill"
          className="pk-cover"
          alt={alt}
          {...(local
            ? { src: local }
            : {
                src: imageUrl(tenant.supabase.url, "packages", value, 800),
                srcSet: imageSrcSet(tenant.supabase.url, "packages", value),
                sizes: "(max-width: 720px) 100vw, 400px",
              })}
        />
      ) : null}
      <div className="pk-cover__actions">
        <label
          className="cma-btn cma-btn--secondary cma-btn--md pk-file"
          aria-busy={status.kind === "working"}
        >
          {label}
          <input
            type="file"
            className="visually-hidden"
            accept="image/jpeg,image/png,image/webp,image/avif"
            aria-describedby={hintId}
            disabled={status.kind === "working"}
            onChange={(e) => {
              const input = e.currentTarget;
              void pick(input.files?.[0]).finally(() => {
                input.value = "";
              });
            }}
          />
        </label>
        {value ? (
          <Button
            variant="plain"
            onClick={() => {
              onChange(null);
              setStatus({ kind: "idle" });
            }}
          >
            {t("admin.packages.coverRemove")}
          </Button>
        ) : null}
      </div>
      <p id={hintId} className="pk-hint">
        {t("admin.packages.coverHint")}
      </p>
      <p role="status" className="pk-hint">
        {status.kind === "working"
          ? t("admin.packages.coverWorking")
          : status.kind === "ready"
            ? t("admin.packages.coverReady")
            : ""}
      </p>
      {status.kind === "error" ? (
        <p role="alert" className="pk-error">
          {status.message}
        </p>
      ) : null}
    </section>
  );
}
