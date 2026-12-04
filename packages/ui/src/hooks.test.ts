// Ortak React kancaları (#73): ekran genişliği. Önce yemekler, paketler ve yöneticiler ekranlarında
// ayrı kopyaları vardı.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { NARROW_QUERY, mediaQueryStore, useMediaQuery, useNarrow } from "./hooks.ts";

/** `matchMedia` taklidi: eşleşme değiştirilebilir, dinleyiciler sayılır. */
function fakeWindow(initial: boolean) {
  const listeners = new Set<() => void>();
  const asked: string[] = [];
  const mq = {
    matches: initial,
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  };
  return {
    listeners,
    asked,
    set(v: boolean) {
      mq.matches = v;
      for (const fn of listeners) fn();
    },
    win: {
      matchMedia: (q: string) => {
        asked.push(q);
        return mq;
      },
    },
  };
}

describe("medya sorgusu", () => {
  it("telefon kırılımı kabuktakiyle aynı (720 px)", () => {
    expect(NARROW_QUERY).toBe("(max-width: 720px)");
  });

  it("anlık değer ve değişiklik bildirimi; abonelik bırakılınca dinleyici kalkar", () => {
    const f = fakeWindow(false);
    const store = mediaQueryStore("(max-width: 720px)", f.win);
    expect(store.getSnapshot()).toBe(false);
    let calls = 0;
    const off = store.subscribe(() => calls++);
    f.set(true);
    expect(calls).toBe(1);
    expect(store.getSnapshot()).toBe(true);
    off();
    expect(f.listeners.size).toBe(0);
    expect(f.asked.every((q) => q === "(max-width: 720px)")).toBe(true);
  });

  it("sunucuda (pencere yok) false", () => {
    expect(mediaQueryStore("(max-width: 720px)", undefined).getSnapshot()).toBe(false);
    const Probe = () => `${useNarrow()}-${useMediaQuery("(min-width: 1px)")}`;
    expect(renderToStaticMarkup(createElement(Probe))).toBe("false-false");
  });
});
