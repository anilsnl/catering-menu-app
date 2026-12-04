import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ROUTES } from "../navigation.ts";
import { featureKey } from "./registry.ts";

describe("admin sayfa kaydı", () => {
  it("klasör adı bölüm anahtarıdır", () => {
    expect(featureKey("./dishes/Page.tsx")).toBe("dishes");
  });

  it("her özellik klasörü bilinen bir bölüme ait ve Page.tsx içerir", () => {
    const dir = import.meta.dirname;
    const folders = readdirSync(dir).filter((f) => statSync(join(dir, f)).isDirectory());
    const keys = ROUTES.map((r) => r.key);
    for (const f of folders) {
      expect(keys, `features/${f}`).toContain(f);
      expect(existsSync(join(dir, f, "Page.tsx")), `features/${f}/Page.tsx`).toBe(true);
    }
  });
});
