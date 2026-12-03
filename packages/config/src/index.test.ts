import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { loadTenant, parseTenant } from "./index";

const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));

describe("tenant konfigürasyonu", () => {
  it.each(readdirSync(new URL("../../../tenants/", import.meta.url)))("%s geçerli", (slug) => {
    expect(loadTenant(slug, repoRoot).slug).toBe(slug);
  });

  it("varsayılan dil desteklenen diller arasında değilse reddeder", () => {
    const t = loadTenant("aroma-yemek", repoRoot);
    expect(() => parseTenant({ ...t, i18n: { defaultLocale: "en", locales: ["tr"] } })).toThrow();
  });

  it("bilinmeyen alanı reddeder", () => {
    const t = loadTenant("aroma-yemek", repoRoot);
    expect(() => parseTenant({ ...t, gizli: "x" })).toThrow();
  });
});
