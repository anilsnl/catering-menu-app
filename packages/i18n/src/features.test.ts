// Özellik sözlükleri yalnızca ait oldukları uygulamanın paketine girer (#75).
import { describe, expect, it } from "vitest";
import adminFeatures from "./features/admin.ts";
import landingFeatures from "./features/landing.ts";
import menuFeatures from "./features/menu.ts";
import { flattenKeys } from "./index.ts";
import en from "./locales/en.json" with { type: "json" };
import tr from "./locales/tr.json" with { type: "json" };
import { buildResources, type Dict } from "./resources.ts";

const all = import.meta.glob<Dict>("./locales/features/*.json", { eager: true, import: "default" });
const fileName = (path: string) => path.split("/").pop() ?? path;
const names = (files: Record<string, Dict>) => Object.keys(files).map(fileName).sort();

describe("özellik sözlükleri", () => {
  it("names the app in the file name: admin-, menu- or landing-<feature>.<locale>.json", () => {
    for (const name of names(all)) expect(name).toMatch(/^(admin|menu|landing)-[a-z0-9-]+\.(tr|en)\.json$/);
  });

  it("her uygulama yalnızca kendi önekini yükler ve hiçbir dosya dışarıda kalmaz", () => {
    expect(names(adminFeatures).every((n) => n.startsWith("admin-"))).toBe(true);
    expect(names(menuFeatures).every((n) => n.startsWith("menu-"))).toBe(true);
    expect(names(landingFeatures).every((n) => n.startsWith("landing-"))).toBe(true);
    expect([...names(adminFeatures), ...names(menuFeatures), ...names(landingFeatures)].sort()).toEqual(
      names(all),
    );
  });

  it("ana sözlükle birleşince en, tr'deki tüm anahtarları içerir (ve tersi)", () => {
    const r = buildResources({ tr, en }, all);
    const trKeys = flattenKeys(r.tr);
    const enKeys = flattenKeys(r.en);
    expect(trKeys.filter((k) => !enKeys.includes(k))).toEqual([]);
    expect(enKeys.filter((k) => !trKeys.includes(k))).toEqual([]);
  });
});
