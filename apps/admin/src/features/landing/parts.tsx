// Landing ekranının bölümleri arasında ortak küçük parçalar (#28).
import { Button, TextField } from "@cma/ui";
import { useId, useState, type ReactNode } from "react";
import {
  ImageError,
  describeImageError,
  prepareImage,
  readImage,
  uploadImage,
} from "../../shared/images/index.ts";
import { useText } from "../../shared/useText.ts";
import type { I18n } from "./form.ts";

export type Tx = ReturnType<typeof useText>;

/** Slider 16:9 (tam genişlik), özel öne çıkan görsel 4:3 (kart). Kısa kenar en az 600 px. */
export const SLIDE_ASPECT = 16 / 9;
export const FEATURED_ASPECT = 4 / 3;
const MIN_SIDE = 600;

/** Görseli tarayıcıda hazırlar (WebP; Safari'de JPEG) ve `landing` bucket'ına yükler; anahtarı döner. */
export async function uploadLandingImage(file: File, aspect: number): Promise<string> {
  const src = await readImage(file, { minSide: MIN_SIDE });
  let img;
  try {
    img = await prepareImage(src, { bucket: "landing", aspect });
  } finally {
    src.bitmap.close();
  }
  return uploadImage(img);
}

/** Sunucu hatası → sözlük anahtarı. */
export const errorKey = (err: unknown, fallback: "save" | "delete" | "order" = "save") =>
  `admin.landing.errors.${(err as { code?: string })?.code === "42501" ? "forbidden" : fallback}`;

/** Görsel ekleme hatası → metin: görsel hatası ortak sözlükten (`admin.images.errors.*`), kayıt hatası bizden. */
export function addErrorText(tx: Tx, err: unknown): string {
  if (!(err instanceof ImageError)) return tx.t(errorKey(err));
  const { key, params } = describeImageError(err);
  return tx.t(key, params);
}

/** Çevrilebilir alan: seçili içerik dilinin değeri; etiket dili söyler. */
export function LangField({
  tx,
  lang,
  label,
  value,
  onChange,
  hint,
  error,
  id,
  placeholder,
}: {
  tx: Tx;
  lang: string;
  label: string;
  value: I18n;
  onChange: (next: I18n) => void;
  hint?: string;
  error?: string;
  id?: string;
  placeholder?: string;
}) {
  return (
    <TextField
      key={lang}
      id={id}
      lang={lang}
      label={tx.t("admin.landing.fieldLang", { label, language: tx.languageName(lang) })}
      value={value[lang] ?? ""}
      placeholder={placeholder}
      hint={hint}
      error={error}
      onChange={(e) => onChange({ ...value, [lang]: e.currentTarget.value })}
    />
  );
}

/** Dosya seçici: düğme görünümlü etiket, gerçek `input type=file`. */
export function UploadButton({
  label,
  busy,
  disabled,
  describedBy,
  onFile,
}: {
  label: string;
  busy: boolean;
  disabled?: boolean;
  describedBy?: string;
  onFile: (file: File) => Promise<void>;
}) {
  return (
    <label
      className="cma-btn cma-btn--secondary cma-btn--md lp-file"
      aria-busy={busy || undefined}
      data-disabled={disabled || undefined}
    >
      {label}
      <input
        type="file"
        className="visually-hidden"
        accept="image/jpeg,image/png,image/webp,image/avif"
        aria-describedby={describedBy}
        disabled={busy || disabled}
        onChange={(e) => {
          const input = e.currentTarget;
          const file = input.files?.[0];
          if (!file) return;
          void onFile(file).finally(() => {
            input.value = "";
          });
        }}
      />
    </label>
  );
}

/**
 * Klavyeyle sıralama: "Bir öne al" / "Bir sonraya al". Uçta düğme odakta kalsın diye `disabled`
 * değil `aria-disabled`; tıklama yok sayılır.
 */
export function MoveButtons({
  tx,
  index,
  count,
  busy,
  onMove,
}: {
  tx: Tx;
  index: number;
  count: number;
  busy: boolean;
  onMove: (delta: -1 | 1) => void;
}) {
  const first = index <= 0;
  const last = index >= count - 1;
  return (
    <>
      <Button
        aria-disabled={first || busy || undefined}
        onClick={() => !first && !busy && onMove(-1)}
      >
        {tx.t("admin.landing.move.earlier")}
      </Button>
      <Button aria-disabled={last || busy || undefined} onClick={() => !last && !busy && onMove(1)}>
        {tx.t("admin.landing.move.later")}
      </Button>
    </>
  );
}

/** Sil → satır içinde onay ("Evet, sil" / "Vazgeç"). Onay açılınca odak "Vazgeç"te. */
export function DeleteButton({
  tx,
  name,
  busy,
  onConfirm,
}: {
  tx: Tx;
  name: string;
  busy: boolean;
  onConfirm: () => Promise<void>;
}) {
  const [asking, setAsking] = useState(false);
  const id = useId();
  if (!asking)
    return (
      <Button
        variant="destructive"
        aria-disabled={busy || undefined}
        onClick={() => {
          if (busy) return;
          setAsking(true);
          requestAnimationFrame(() => document.getElementById(`${id}-cancel`)?.focus());
        }}
      >
        {tx.t("admin.landing.remove.button")}
      </Button>
    );
  return (
    <div className="lp-confirm" role="group" aria-labelledby={`${id}-q`}>
      <p id={`${id}-q`} className="lp-confirm__q">
        {tx.t("admin.landing.remove.confirm", { name })}
      </p>
      <Button
        variant="destructive"
        aria-disabled={busy || undefined}
        onClick={() => {
          if (!busy) void onConfirm().finally(() => setAsking(false));
        }}
      >
        {tx.t("admin.landing.remove.yes")}
      </Button>
      <Button id={`${id}-cancel`} variant="plain" onClick={() => setAsking(false)}>
        {tx.t("admin.landing.remove.cancel")}
      </Button>
    </div>
  );
}

export type Notice = { kind: "status" | "alert"; text: string } | null;

/** Canlı bölgeler her zaman DOM'da: durum `role="status"`, hata `role="alert"`. */
export function NoticeLines({ notice, className }: { notice: Notice; className?: string }) {
  return (
    <div className={className}>
      <p role="status" className="lp-status">
        {notice?.kind === "status" ? notice.text : ""}
      </p>
      <p role="alert" className="lp-error">
        {notice?.kind === "alert" ? notice.text : ""}
      </p>
    </div>
  );
}

/** Başlıklı cam bölüm (bölge). */
export function Section({
  title,
  aside,
  actions,
  children,
  className,
}: {
  title: string;
  aside?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const id = useId();
  return (
    <section className={`lp-card glass ${className ?? ""}`} aria-labelledby={id}>
      <div className="lp-card__head">
        <h2 id={id} className="lp-card__title">
          {title}
        </h2>
        {aside ? <p className="lp-card__aside secondary">{aside}</p> : null}
        {actions ? <div className="lp-card__actions">{actions}</div> : null}
      </div>
      {children}
    </section>
  );
}
