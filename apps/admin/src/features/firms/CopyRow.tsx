import { Button } from "@cma/ui";
import { useText } from "./useText.ts";

/** Etiket, değer ve "Kopyala". Sonuç çağıranın canlı bölgesinden duyurulur. */
export function CopyRow({
  label,
  display,
  value,
  copyLabel,
  onResult,
}: {
  label: string;
  /** Görünen (kısaltılmış olabilir); kopyalanan `value`. */
  display: string;
  value: string;
  /** Düğmenin erişilebilir adı ("Giriş adresini kopyala"); görünen metin "Kopyala". */
  copyLabel: string;
  onResult: (ok: boolean) => void;
}) {
  const { t } = useText();
  return (
    <div className="fm-row">
      <span className="fm-row__text">
        <span className="fm-row__label">{label}</span>
        <span className="fm-row__value">{display}</span>
      </span>
      <Button
        className="fm-copy"
        aria-label={copyLabel}
        onClick={() =>
          void navigator.clipboard.writeText(value).then(
            () => onResult(true),
            () => onResult(false),
          )
        }
      >
        {t("admin.firms.copy")}
      </Button>
    </div>
  );
}
