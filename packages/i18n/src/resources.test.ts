import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { flattenKeys } from "./index.ts";
import { buildResources, mergeStrict } from "./resources.ts";

describe("özellik sözlükleri", () => {
  it("ana sözlüğe derin birleştirilir", () => {
    const r = buildResources(
      { tr: { admin: { title: "Panel" } }, en: { admin: { title: "Panel" } } },
      {
        "./locales/features/admin-dishes.tr.json": { admin: { dishes: { title: "Yemekler" } } },
        "./locales/features/admin-dishes.en.json": { admin: { dishes: { title: "Dishes" } } },
      },
    );
    expect(r.tr).toEqual({ admin: { title: "Panel", dishes: { title: "Yemekler" } } });
  });

  it("var olan anahtarı ezemez", () => {
    expect(() => mergeStrict({ admin: { title: "A" } }, { admin: { title: "B" } }, "x.tr.json")).toThrow(
      /admin\.title/,
    );
  });

  it("dosya adı <özellik>.<dil>.json olmalı ve dil desteklenmeli", () => {
    expect(() => buildResources({ tr: {} }, { "./features/yanlis.json": {} })).toThrow();
    expect(() => buildResources({ tr: {} }, { "./features/a.de.json": {} })).toThrow(/Desteklenmeyen/);
  });

  it("her özellik dosyası tüm dillerde var ve aynı anahtarlara sahip", () => {
    const dir = join(import.meta.dirname, "locales/features");
    const files = readdirSync(dir).filter((f) => f.endsWith(".json"));
    const features = new Set(files.map((f) => f.split(".")[0]));
    for (const feature of features) {
      const keys = (lang: string) =>
        files.includes(`${feature}.${lang}.json`)
          ? flattenKeys(JSON.parse(readFileSync(join(dir, `${feature}.${lang}.json`), "utf8"))).sort()
          : null;
      expect(keys("tr"), `${feature}.tr.json`).not.toBeNull();
      expect(keys("en"), `${feature}.en.json`).toEqual(keys("tr"));
    }
  });
});
