// QR'ı PNG olarak indirme (#15): beyaz zemin, sessiz bölge, ortada tenant ikonu. Tarayıcıda canvas ile;
// ikon aynı kökenden geldiği için canvas kirlenmez.
import { LOGO_RATIO, QUIET_ZONE, encodeQr } from "./encode.ts";

/** Paletteki siyah ve beyaz (tokens.css); canvas CSS değişkeni okuyamaz, hesaplanmış değer alınır. */
function paletteColor(name: "--palette-black" | "--palette-white", fallback: string) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

async function loadImage(src: string): Promise<HTMLImageElement | null> {
  const img = new Image();
  img.src = src;
  try {
    await img.decode();
    return img;
  } catch {
    return null;
  }
}

/** QR'ın PNG'si; kenar uzunluğu yaklaşık `target` piksel (modül başına tam sayı piksel). */
export async function qrPng(value: string, { logo, target = 1200 }: { logo?: string; target?: number } = {}) {
  const m = await encodeQr(value);
  const modules = m.size + QUIET_ZONE * 2;
  const scale = Math.max(4, Math.floor(target / modules));
  const side = modules * scale;
  const canvas = document.createElement("canvas");
  canvas.width = side;
  canvas.height = side;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  const white = paletteColor("--palette-white", "white");
  ctx.fillStyle = white;
  ctx.fillRect(0, 0, side, side);
  ctx.fillStyle = paletteColor("--palette-black", "black");
  m.data.forEach((row, y) =>
    row.forEach((on, x) => {
      if (on) ctx.fillRect((x + QUIET_ZONE) * scale, (y + QUIET_ZONE) * scale, scale, scale);
    }),
  );
  const img = logo ? await loadImage(logo) : null;
  if (img) {
    const box = Math.round(m.size * scale * LOGO_RATIO);
    const at = Math.round((side - box) / 2);
    const pad = Math.round(box * 0.1);
    ctx.fillStyle = white;
    ctx.beginPath();
    ctx.roundRect(at, at, box, box, box * 0.22);
    ctx.fill();
    ctx.drawImage(img, at + pad, at + pad, box - pad * 2, box - pad * 2);
  }
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("png"))), "image/png"),
  );
}

/** Blob'u dosya olarak indirir. */
export function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
