import { describe, expect, it } from "vitest";
import { flattenKeys, resources, t } from "./index";

describe("i18n", () => {
  it("en.json, tr.json'daki tüm anahtarları içerir", () => {
    const missing = flattenKeys(resources.tr).filter((k) => !flattenKeys(resources.en).includes(k));
    expect(missing).toEqual([]);
  });

  it("aktif dilde olmayan anahtar varsayılan dile düşer, o da yoksa anahtarı döner", () => {
    expect(t("admin.title", "en")).toBe("Admin panel");
    expect(t("admin.title")).toBe("Yönetim paneli");
    expect(t("yok.boyle.bir.anahtar", "en")).toBe("yok.boyle.bir.anahtar");
  });
});
