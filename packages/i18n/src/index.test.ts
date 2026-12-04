import { describe, expect, it } from "vitest";
import {
  createFormatters,
  createI18n,
  detectLocale,
  flattenKeys,
  localized,
  resources,
  t,
  type LocaleStorage,
} from "./index.ts";

function memoryStorage(
  initial: Record<string, string> = {},
): LocaleStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => {
      data[k] = v;
    },
  };
}

describe("sözlükler", () => {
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

describe("detectLocale", () => {
  const tenant = { locales: ["tr", "en"] as const, defaultLocale: "tr" as const };

  it("önce kayıtlı tercih", () => {
    expect(detectLocale({ ...tenant, stored: "en", browser: ["tr-TR"] })).toBe("en");
  });

  it("kayıtlı tercih tenant'ta yoksa tarayıcı dili (bölge eki atılır)", () => {
    expect(detectLocale({ ...tenant, stored: "de", browser: ["de-DE", "en-US"] })).toBe("en");
  });

  it("tarayıcı dili desteklenmiyorsa tenant varsayılanı", () => {
    expect(detectLocale({ ...tenant, stored: null, browser: ["de-DE"] })).toBe("tr");
  });

  it("tenant'ın desteklemediği dil seçilmez", () => {
    expect(detectLocale({ locales: ["tr"], defaultLocale: "tr", stored: "en", browser: ["en-US"] })).toBe(
      "tr",
    );
  });
});

describe("createI18n", () => {
  it("yalnızca tenant'ın dillerini yükler", () => {
    const i18n = createI18n({
      locales: ["tr"],
      defaultLocale: "tr",
      storage: memoryStorage(),
      browser: ["en"],
    });
    expect(i18n.language).toBe("tr");
    expect(i18n.hasResourceBundle("tr", "translation")).toBe(true);
    expect(i18n.hasResourceBundle("en", "translation")).toBe(false);
  });

  it("uygulamanın verdiği özellik sözlüklerini ana sözlüğe ekler; vermezse yüklemez", () => {
    const base = { locales: ["tr"] as const, defaultLocale: "tr" as const, browser: [] };
    const features = { "./locales/features/admin-ornek.tr.json": { admin: { ornek: { baslik: "Örnek" } } } };
    expect(createI18n({ ...base, storage: memoryStorage(), features }).t("admin.ornek.baslik")).toBe("Örnek");
    expect(createI18n({ ...base, storage: memoryStorage() }).t("admin.ornek.baslik")).toBe(
      "admin.ornek.baslik",
    );
    expect(createI18n({ ...base, storage: memoryStorage(), features }).t("admin.title")).toBe(
      "Yönetim paneli",
    );
  });

  it("dil değişimi anında uygulanır ve kalıcıdır", async () => {
    const storage = memoryStorage();
    const opts = { locales: ["tr", "en"] as const, defaultLocale: "tr" as const, storage, browser: [] };
    const first = createI18n(opts);
    expect(first.t("admin.title")).toBe("Yönetim paneli");
    await first.changeLanguage("en");
    expect(first.t("admin.title")).toBe("Admin panel");
    // Sayfa yeniden açılınca tercih okunur
    expect(createI18n(opts).language).toBe("en");
  });

  it("aktif dilde eksik anahtar varsayılan dile düşer", () => {
    const i18n = createI18n({
      locales: ["tr", "en"],
      defaultLocale: "tr",
      storage: memoryStorage(),
      browser: ["en"],
    });
    i18n.addResource("tr", "translation", "test.yalnizTr", "Sadece Türkçe");
    expect(i18n.t("test.yalnizTr")).toBe("Sadece Türkçe");
  });
});

describe("localized", () => {
  it("istenen dil yoksa varsayılan dile düşer", () => {
    expect(localized({ tr: "Mercimek" }, "en", "tr")).toBe("Mercimek");
  });

  it("istenen dil varsa onu verir", () => {
    expect(localized({ tr: "Mercimek", en: "Lentil soup" }, "en", "tr")).toBe("Lentil soup");
  });

  it("boş çeviriyi yok sayar, varsayılan da yoksa ilk dolu değere düşer", () => {
    expect(localized({ tr: "", en: "Lentil soup" }, "tr", "tr")).toBe("Lentil soup");
    expect(localized({ en: "  " }, "en", "tr")).toBe("");
    expect(localized(null, "tr", "tr")).toBe("");
  });
});

describe("createFormatters", () => {
  // 2026-12-09 Çarşamba; İstanbul'da 01:30, UTC'de hâlâ 8 Aralık
  const d = new Date("2026-12-08T22:30:00Z");

  it("gün etiketi tenant saat dilimine göre: Türkçe", () => {
    expect(createFormatters("tr", "Europe/Istanbul").dayLabel(d)).toBe("9 Aralık Çarşamba");
  });

  it("gün etiketi tenant saat dilimine göre: İngilizce", () => {
    expect(createFormatters("en", "Europe/Istanbul").dayLabel(d)).toBe("Wednesday, 9 December");
  });

  it("saat ve sayı", () => {
    const f = createFormatters("tr", "Europe/Istanbul");
    expect(f.time(d)).toBe("01:30");
    expect(f.number(1234.5)).toBe("1.234,5");
    expect(createFormatters("en", "UTC").number(1234.5)).toBe("1,234.5");
  });
});
