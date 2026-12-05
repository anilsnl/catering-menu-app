// QR üretimi (`uqr`, MIT, bağımlılıksız). Kütüphane ilk QR çizileceği zaman yüklenir.
// Hata düzeltme H (%30): ortadaki tenant ikonu QR genişliğinin %22'sini (alanın ~%5'i) kaplar.
import { useEffect, useState } from "react";

export type QrMatrix = { size: number; data: readonly (readonly boolean[])[] };

/** Ortadaki ikonun QR genişliğine oranı (H seviyesinin taşıyabileceğinin çok altında). */
export const LOGO_RATIO = 0.22;
/** Okuyucuların istediği sessiz bölge (modül). */
export const QUIET_ZONE = 4;

const cache = new Map<string, Promise<QrMatrix>>();

export function encodeQr(value: string): Promise<QrMatrix> {
  let p = cache.get(value);
  if (!p) {
    p = import("uqr").then(({ encode }) => {
      const r = encode(value, { ecc: "H", border: 0 });
      return { size: r.size, data: r.data };
    });
    cache.set(value, p);
  }
  return p;
}

/** Koyu modüller tek SVG yolu; yatay komşular birleşir. */
export function qrPath(m: QrMatrix): string {
  let d = "";
  m.data.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      if (!row[x]) {
        x++;
        continue;
      }
      const start = x;
      while (x < row.length && row[x]) x++;
      d += `M${start} ${y}h${x - start}v1h-${x - start}z`;
    }
  });
  return d;
}

/** Değerin QR matrisi; yüklenirken `null`. */
export function useQr(value: string): QrMatrix | null {
  const [state, setState] = useState<{ value: string; m: QrMatrix } | null>(null);
  useEffect(() => {
    let live = true;
    void encodeQr(value).then((m) => live && setState({ value, m }));
    return () => {
      live = false;
    };
  }, [value]);
  return state?.value === value ? state.m : null;
}
