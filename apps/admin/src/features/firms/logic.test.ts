import adminDictionaries from "@cma/i18n/features/admin";
import { describe, expect, it } from "vitest";
import {
  FIRM_HINTS,
  errorKey,
  firmInsertValues,
  firmLoginUrl,
  firmUpdateValues,
  menuHost,
  quotaUsage,
  slugify,
  toTimeInput,
  validateFirm,
  type FirmForm,
} from "./logic.ts";

const DOMAINS = { root: "ornek.test", menuSubdomain: "menu", adminSubdomain: "admin", www: true };

const form = (over: Partial<FirmForm> = {}): FirmForm => ({
  name: "Aksoy Lojistik",
  slug: "aksoy-lojistik",
  packageId: "p1",
  quota: "200",
  cutoff: "",
  delivery: "12:00",
  active: true,
  ...over,
});

describe("slugify", () => {
  it("Türkçe karakterleri sadeleştirir, boşluk ve işaretleri tireye çevirir", () => {
    expect(slugify("Aksoy Lojistik")).toBe("aksoy-lojistik");
    expect(slugify("Çağdaş Gıda & Şürekâ İnşaat")).toBe("cagdas-gida-sureka-insaat");
    expect(slugify("  Öz Işık  A.Ş. ")).toBe("oz-isik-a-s");
    expect(slugify("IŞIK")).toBe("isik");
  });

  it("sunucunun slug kuralına uyar (en fazla 61 karakter, tireyle başlamaz/bitmez)", () => {
    const long = slugify("Çok ".repeat(40));
    expect(long.length).toBeLessThanOrEqual(61);
    expect(long).toMatch(/^[a-z0-9][a-z0-9-]{1,60}$/);
    expect(long.endsWith("-")).toBe(false);
    expect(slugify("---")).toBe("");
  });
});

describe("validateFirm", () => {
  it("geçerli formu veritabanı değerlerine çevirir; boş kapanış saati varsayılana düşer", () => {
    const v = validateFirm(form(), { activeCount: 184 });
    expect(v).toEqual({ ok: true, value: expect.any(Object) });
    if (!v.ok) return;
    expect(firmInsertValues(v.value)).toEqual({
      name: "Aksoy Lojistik",
      slug: "aksoy-lojistik",
      package_id: "p1",
      quota: 200,
      cutoff_time: null,
      delivery_time: "12:00",
      is_active: true,
    });
  });

  it("kontenjan aktif çalışan sayısının altına inemez", () => {
    const v = validateFirm(form({ quota: "183" }), { activeCount: 184 });
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.errors.quota).toBe("belowActive");
    expect(validateFirm(form({ quota: "184" }), { activeCount: 184 }).ok).toBe(true);
    const neg = validateFirm(form({ quota: "-1" }), { activeCount: 0 });
    if (!neg.ok) expect(neg.errors.quota).toBe("invalid");
    const frac = validateFirm(form({ quota: "12.5" }), { activeCount: 0 });
    if (!frac.ok) expect(frac.errors.quota).toBe("invalid");
  });

  it("ad, adres, paket ve saat kuralları", () => {
    const v = validateFirm(
      form({ name: " A ", slug: "Aksoy Lojistik", packageId: "", cutoff: "12:30", delivery: "12:00" }),
      { activeCount: 0 },
    );
    expect(v).toEqual({
      ok: false,
      errors: { name: true, slug: true, package: true, times: true },
    });
  });
});

describe("adres", () => {
  it("menü alanı tenant'tan; QR adresi slug ve token taşır", () => {
    expect(menuHost(DOMAINS)).toBe("menu.ornek.test");
    expect(firmLoginUrl(DOMAINS, "aksoy-lojistik", "abc123")).toBe(
      "https://menu.ornek.test/aksoy-lojistik?q=abc123",
    );
    expect(menuHost({ ...DOMAINS, menuSubdomain: "yemek", root: "ornek.com.tr" })).toBe("yemek.ornek.com.tr");
  });
});

describe("yardımcılar", () => {
  it("saat: veritabanı 10:30:00 → alan 10:30", () => {
    expect(toTimeInput("10:30:00")).toBe("10:30");
    expect(toTimeInput(null)).toBe("");
  });

  it("kontenjan doluluğu", () => {
    expect(quotaUsage(184, 200)).toEqual({ percent: 92, full: false });
    expect(quotaUsage(40, 40)).toEqual({ percent: 100, full: true });
    expect(quotaUsage(0, 0)).toEqual({ percent: 0, full: false });
  });

  it("hata ipuçları sözlük anahtarına eşlenir", () => {
    const E = "admin.firms.errors.";
    expect(errorKey({ hint: "quota_below_active" })).toBe(`${E}quota_below_active`);
    expect(errorKey({ hint: "firm_not_found" })).toBe(`${E}firm_not_found`);
    expect(
      errorKey({ code: "23505", message: 'duplicate key value violates unique constraint "firms_slug_key"' }),
    ).toBe(`${E}slugTaken`);
    expect(
      errorKey({
        code: "23514",
        message: 'new row ... violates check constraint "firms_cutoff_before_delivery"',
      }),
    ).toBe(`${E}cutoffAfterDelivery`);
    expect(errorKey({ code: "42501" })).toBe(`${E}forbidden`);
    expect(errorKey(new Error("x"))).toBe(`${E}generic`);
  });
});

describe("address lock (#99)", () => {
  const value = () => {
    const v = validateFirm(form(), { activeCount: 0 });
    if (!v.ok) throw new Error("fixture form must be valid");
    return v.value;
  };

  it("sets the address only when a firm is created", () => {
    expect(firmInsertValues(value())).toMatchObject({ slug: "aksoy-lojistik" });
    expect(firmUpdateValues(value())).not.toHaveProperty("slug");
    expect(firmUpdateValues(value())).toEqual({
      name: "Aksoy Lojistik",
      package_id: "p1",
      quota: 200,
      cutoff_time: null,
      delivery_time: "12:00",
      is_active: true,
    });
  });

  it("does not validate the address of an existing firm, since it cannot be edited", () => {
    const legacy = form({ slug: "Legacy_Address" });
    expect(validateFirm(legacy, { activeCount: 0 })).toMatchObject({ ok: false, errors: { slug: true } });
    expect(validateFirm(legacy, { activeCount: 0, slugLocked: true }).ok).toBe(true);
  });

  it("maps the server's slug_readonly rejection to its own message", () => {
    expect(
      errorKey({
        code: "P0001",
        hint: "slug_readonly",
        message: "Firm address cannot change",
        details: null,
      }),
    ).toBe("admin.firms.errors.slug_readonly");
  });

  it("has a message for every firm error hint in every dictionary", () => {
    const firmDictionaries = Object.entries(adminDictionaries).filter(([path]) =>
      /\/admin-firms\.[a-z]{2}\.json$/.test(path),
    );
    expect(firmDictionaries.map(([path]) => path.split("/").pop())).toEqual([
      "admin-firms.en.json",
      "admin-firms.tr.json",
    ]);
    for (const [path, dict] of firmDictionaries)
      for (const hint of FIRM_HINTS)
        expect(messageAt(dict, `admin.firms.errors.${hint}`), `${path} › ${hint}`).toEqual(
          expect.any(String),
        );
  });
});

/** The value at a dotted key of a nested dictionary. */
function messageAt(dict: unknown, key: string): unknown {
  return key
    .split(".")
    .reduce<unknown>(
      (node, part) =>
        node && typeof node === "object" ? (node as Record<string, unknown>)[part] : undefined,
      dict,
    );
}
