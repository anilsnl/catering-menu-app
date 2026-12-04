// Görsel testlerinin ortak yardımcıları (#73): gerçekçi büyük fotoğraf ve WebP'siz tarayıcı taklidi.
import type { Page } from "@playwright/test";

/**
 * Fotoğrafa benzer, sıkıştırması zor bir JPEG (≥ 5 MB) tarayıcıda üretilir: renk geçişleri, yüzlerce
 * yumuşak leke, küçültmeden sonra da kalan orta ölçekli doku ve tane. 1200 px'e küçültüldüğünde en
 * yüksek kalitede hedefin (250 KB) üstündedir; böylece kalite merdiveni gerçekten sınanır.
 */
export async function bigPhotoJpeg(page: Page): Promise<Buffer> {
  const b64 = await page.evaluate(async () => {
    const w = 4000;
    const h = 3000;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d")!;
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, "#c8743a");
    g.addColorStop(0.5, "#e9c46a");
    g.addColorStop(1, "#5a7d3a");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    let s = 1;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 1500; i++) {
      const x = rnd() * w;
      const y = rnd() * h;
      const r = 20 + rnd() * 260;
      const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, `hsla(${Math.floor(rnd() * 60)}, ${40 + rnd() * 50}%, ${25 + rnd() * 50}%, 0.55)`);
      rg.addColorStop(1, "hsla(0, 0%, 50%, 0)");
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Orta ölçekli doku: 1/6 çözünürlükte gürültü, büyütülerek
    const t = document.createElement("canvas");
    t.width = w / 6;
    t.height = h / 6;
    const tc = t.getContext("2d")!;
    const ti = tc.createImageData(t.width, t.height);
    for (let i = 0; i < ti.data.length; i += 4) {
      const v = rnd() * 255;
      ti.data[i] = v;
      ti.data[i + 1] = v * 0.8;
      ti.data[i + 2] = v * 0.6;
      ti.data[i + 3] = 90;
    }
    tc.putImageData(ti, 0, 0);
    ctx.drawImage(t, 0, 0, w, h);
    // Tane
    const img = ctx.getImageData(0, 0, w, h);
    for (let i = 0; i < img.data.length; i += 4) {
      const n = (rnd() - 0.5) * 24;
      img.data[i] = img.data[i]! + n;
      img.data[i + 1] = img.data[i + 1]! + n;
      img.data[i + 2] = img.data[i + 2]! + n;
    }
    ctx.putImageData(img, 0, 0);
    const blob = await new Promise<Blob>((res) => c.toBlob((b) => res(b!), "image/jpeg", 0.95));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000)
      bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  });
  return Buffer.from(b64, "base64");
}

/**
 * Safari taklidi: canvas WebP kodlayamaz, istenen türü yok sayıp PNG döner (WebKit'in gerçek
 * davranışı). Sayfa betiklerinden önce çalışır.
 */
export async function withoutWebpEncoder(page: Page) {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (callback, type, quality) {
      return original.call(this, callback, type === "image/webp" ? "image/png" : type, quality);
    };
  });
}

export const isWebp = (b: Buffer) =>
  b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP";
export const isJpeg = (b: Buffer) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
