import { cx } from "../util.ts";

export type BarDatum = { label: string; value: number; highlight?: boolean };

export type BarChartProps = {
  /** Grafik başlığı (figcaption, sözlükten). */
  label: string;
  data: readonly BarDatum[];
  /** Ölçek üst sınırı; verilmezse en büyük değer. */
  max?: number;
  format?: (value: number) => string;
  className?: string;
};

/**
 * Basit sütun grafik. Her sütunun etiketi ve değeri metin olarak yazılır; ekran okuyucu ve
 * renk körlüğü için ayrı tablo gerekmez.
 */
export function BarChart({ label, data, max, format = String, className }: BarChartProps) {
  const top = max ?? Math.max(1, ...data.map((d) => d.value));
  return (
    <figure className={cx("cma-bars", className)}>
      <figcaption className="cma-bars__caption">{label}</figcaption>
      <ul className="cma-bars__list">
        {data.map((d) => (
          <li key={d.label} className={cx("cma-bars__item", d.highlight && "cma-bars__item--highlight")}>
            <span className="cma-bars__value">{format(d.value)}</span>
            <span className="cma-bars__track">
              <span className="cma-bars__bar" style={{ height: `${Math.max(2, (d.value / top) * 100)}%` }} />
            </span>
            <span className="cma-bars__label">{d.label}</span>
          </li>
        ))}
      </ul>
    </figure>
  );
}
