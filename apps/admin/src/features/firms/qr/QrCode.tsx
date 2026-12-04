import { cx } from "./cx.ts";
import { QUIET_ZONE, qrPath, useQr } from "./encode.ts";
import "./qr.css";

/**
 * Siyah-beyaz QR (sessiz bölge dahil) ve ortada tenant ikonu. Ölçü kapsayıcıdan (`width`); SVG olduğu için
 * baskıda keskin. Erişilebilir adı çağıran verir (ör. "Aksoy Lojistik QR kodu").
 */
export function QrCode({
  value,
  label,
  logo,
  className,
}: {
  value: string;
  label: string;
  logo?: string;
  className?: string;
}) {
  const m = useQr(value);
  const box = m ? m.size + QUIET_ZONE * 2 : 1;
  return (
    <div className={cx("fq-qr", className)} role="img" aria-label={label} data-ready={m ? "" : undefined}>
      {m ? (
        <svg
          className="fq-qr__svg"
          viewBox={`${-QUIET_ZONE} ${-QUIET_ZONE} ${box} ${box}`}
          shapeRendering="crispEdges"
          aria-hidden="true"
          focusable="false"
        >
          <rect className="fq-qr__bg" x={-QUIET_ZONE} y={-QUIET_ZONE} width={box} height={box} />
          <path className="fq-qr__dots" d={qrPath(m)} />
        </svg>
      ) : null}
      {m && logo ? (
        <span className="fq-qr__logo" aria-hidden="true">
          <img src={logo} alt="" />
        </span>
      ) : null}
    </div>
  );
}
