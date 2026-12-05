import { safeImageProps } from "@cma/supabase/images";
import { Button, DishImage, IconButton } from "@cma/ui";
import { useEffect, useId, useRef, useState, type PointerEvent } from "react";
import tenant from "virtual:tenant";
import {
  DEFAULT_CROP,
  cropRect,
  describeImageError,
  drawCrop,
  readImage,
  type Crop,
  type SourceImage,
} from "../../shared/images/index.ts";
import { useText } from "../../shared/useText.ts";

export type PhotoValue =
  { kind: "keep" } | { kind: "remove" } | { kind: "new"; source: SourceImage; crop: Crop };

const PREVIEW_PX = 600;
/** Kısa kenar en az bu kadar olmalı (panel yardım metniyle aynı). */
export const MIN_SOURCE_PX = 800;
/** Yemek fotoğrafı karedir. */
export const DISH_ASPECT = 1;

function CropIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M6 2v16h16M2 6h16v16" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
    </svg>
  );
}

function Range({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="dishes-range">
      <span className="cma-field__label">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.currentTarget.value))}
      />
    </label>
  );
}

/**
 * Fotoğraf seçimi ve kare kırpma. Sürükleyerek konumlandırma; klavye için yakınlaştırma ve
 * konum kaydırıcıları ("Kırp"). Yükleme kaydederken yapılır (DishForm).
 */
export function PhotoField({
  existingKey,
  value,
  onChange,
}: {
  existingKey: string | null;
  value: PhotoValue;
  onChange: (v: PhotoValue) => void;
}) {
  const { t } = useText();
  const fileRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const [cropOpen, setCropOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hintId = useId();
  const cropId = useId();

  const fresh = value.kind === "new" ? value : null;
  const hasPhoto = fresh !== null || (value.kind === "keep" && existingKey !== null);

  useEffect(() => {
    if (fresh && canvasRef.current)
      drawCrop(canvasRef.current, fresh.source, { aspect: DISH_ASPECT, crop: fresh.crop, width: PREVIEW_PX });
  }, [fresh]);

  const setCrop = (patch: Partial<Crop>) => {
    if (fresh) onChange({ ...fresh, crop: { ...fresh.crop, ...patch } });
  };

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      const source = await readImage(file, { minSide: MIN_SOURCE_PX });
      onChange({ kind: "new", source, crop: DEFAULT_CROP });
    } catch (e) {
      const { key, params } = describeImageError(e);
      setError(t(key, params));
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function onPointerMove(e: PointerEvent<HTMLCanvasElement>) {
    if (!fresh || !drag.current) return;
    const { width, height } = fresh.source;
    const { sw: side } = cropRect(width, height, DISH_ASPECT, fresh.crop);
    const scale = side / e.currentTarget.getBoundingClientRect().width;
    const dx = (e.clientX - drag.current.x) * scale;
    const dy = (e.clientY - drag.current.y) * scale;
    drag.current = { x: e.clientX, y: e.clientY };
    const clamp = (v: number) => Math.min(1, Math.max(0, v));
    setCrop({
      x: width > side ? clamp(fresh.crop.x - dx / (width - side)) : fresh.crop.x,
      y: height > side ? clamp(fresh.crop.y - dy / (height - side)) : fresh.crop.y,
    });
  }

  return (
    <fieldset className="dishes-photo">
      <legend className="visually-hidden">{t("admin.dishes.photo.label")}</legend>
      <div className="dishes-photo__frame">
        {fresh ? (
          <div role="img" aria-label={t("admin.dishes.photo.preview")} className="dishes-photo__view">
            <canvas
              ref={canvasRef}
              className="dishes-photo__canvas"
              aria-hidden="true"
              onPointerDown={(e) => {
                drag.current = { x: e.clientX, y: e.clientY };
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerMove={onPointerMove}
              onPointerUp={() => (drag.current = null)}
              onPointerCancel={() => (drag.current = null)}
            />
          </div>
        ) : (
          <DishImage
            alt={hasPhoto ? t("admin.dishes.photo.preview") : ""}
            size="fill"
            className="dishes-photo__image"
            {...(value.kind === "keep"
              ? safeImageProps(tenant.supabase.url, "dishes", existingKey, { size: 800, sizes: "300px" })
              : {})}
          />
        )}
        <div className="dishes-photo__actions">
          <Button className="dishes-photo__pick" onClick={() => fileRef.current?.click()}>
            {t(hasPhoto ? "admin.dishes.photo.change" : "admin.dishes.photo.choose")}
          </Button>
          {fresh ? (
            <IconButton
              label={t("admin.dishes.photo.crop")}
              icon={<CropIcon />}
              aria-expanded={cropOpen}
              aria-controls={cropId}
              onClick={() => setCropOpen((o) => !o)}
            />
          ) : null}
          {hasPhoto ? (
            <IconButton
              label={t("admin.dishes.photo.remove")}
              icon={<TrashIcon />}
              onClick={() => {
                setCropOpen(false);
                onChange({ kind: "remove" });
              }}
            />
          ) : null}
        </div>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        aria-describedby={hintId}
        onChange={(e) => void onFile(e.currentTarget.files?.[0])}
      />
      <p id={hintId} className="cma-field__hint">
        {t(fresh ? "admin.dishes.photo.dragHint" : "admin.dishes.photo.hint")}
      </p>
      {fresh ? (
        <div id={cropId} className="dishes-crop" hidden={!cropOpen}>
          <Range
            label={t("admin.dishes.photo.zoom")}
            value={fresh.crop.zoom}
            min={1}
            max={3}
            step={0.05}
            onChange={(zoom) => setCrop({ zoom })}
          />
          <Range
            label={t("admin.dishes.photo.horizontal")}
            value={Math.round(fresh.crop.x * 100)}
            min={0}
            max={100}
            step={1}
            onChange={(x) => setCrop({ x: x / 100 })}
          />
          <Range
            label={t("admin.dishes.photo.vertical")}
            value={Math.round(fresh.crop.y * 100)}
            min={0}
            max={100}
            step={1}
            onChange={(y) => setCrop({ y: y / 100 })}
          />
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="cma-field__error">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
