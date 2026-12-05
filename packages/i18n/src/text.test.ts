// Ortak metin yardımcıları (#73): admin ekranları ve menü uygulaması `useText`'i buradan kurar.
import { describe, expect, it } from "vitest";
import { createText } from "./text.ts";

const opts = { defaultLocale: "tr", timeZone: "Europe/Istanbul" };
const t = (k: string) => k;

describe("createText", () => {
  it("t ve dil olduğu gibi döner", () => {
    const tx = createText(t, "en", opts);
    expect(tx.t).toBe(t);
    expect(tx.lang).toBe("en");
  });

  it("çevrilebilir içerik aktif dilde, yoksa varsayılan dilde, o da yoksa ilk dolu değerde", () => {
    const tx = createText(t, "en", opts);
    expect(tx.text({ tr: "Mercimek", en: "Lentil" })).toBe("Lentil");
    expect(tx.text({ tr: "Mercimek", en: " " })).toBe("Mercimek");
    expect(tx.text({ de: "Linsen" })).toBe("Linsen");
  });

  it("veritabanından gelen biçimsiz değer (null, dizi, metin) boş metin olur", () => {
    const tx = createText(t, "tr", opts);
    expect(tx.text(null)).toBe("");
    expect(tx.text(undefined)).toBe("");
    expect(tx.text(["tr"])).toBe("");
    expect(tx.text("Mercimek")).toBe("");
    expect(tx.text({ tr: 3 })).toBe("");
  });

  it("dil adları: arayüz dilinde ve kendi dilinde, baş harf büyük", () => {
    const tr = createText(t, "tr", opts);
    expect(tr.languageName("tr")).toBe("Türkçe");
    expect(tr.languageName("en")).toBe("İngilizce");
    expect(tr.nativeName("en")).toBe("English");
    expect(createText(t, "en", opts).languageName("tr")).toBe("Turkish");
    expect(tr.nativeName("bu-dil-yok-!!")).toBe("bu-dil-yok-!!");
  });

  it("tarih ve saat tenant'ın saat diliminde", () => {
    const tx = createText(t, "tr", opts);
    expect(tx.fmt.time(new Date("2026-12-04T09:00:00Z"))).toBe("12:00");
    expect(createText(t, "tr", { ...opts, timeZone: "UTC" }).fmt.time(new Date("2026-12-04T09:00:00Z"))).toBe(
      "09:00",
    );
  });
});
