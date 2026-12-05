import { describe, expect, it } from "vitest";
import {
  cleanI18n,
  contactDraft,
  featuredTitleMissing,
  nextSort,
  publishOutcome,
  reorder,
  settingsDraft,
  validateContact,
  validateSettings,
  type Settings,
} from "./form.ts";

const LOCALES = ["tr", "en"] as const;

const S: Settings = {
  slogan_i18n: { tr: "Her gün taze" },
  whatsapp_phone: "+905321234567",
  whatsapp_message_i18n: { tr: "Merhaba", en: "Hello" },
  address: "Kağıthane, İstanbul",
  map_url: null,
  opening_hours_i18n: {},
  show_client_logos: false,
};

describe("cleanI18n", () => {
  it("boş ve yalnızca boşluk olan dilleri atar, kırpar", () => {
    expect(cleanI18n({ tr: "  Taze ", en: "  " })).toEqual({ tr: "Taze" });
    expect(cleanI18n({})).toEqual({});
  });
});

describe("genel ayarlar formu", () => {
  it("satırdan forma: tüm diller, telefon gösterim biçiminde", () => {
    expect(settingsDraft(S, LOCALES)).toEqual({
      slogan: { tr: "Her gün taze", en: "" },
      whatsappPhone: "+90 532 123 45 67",
      whatsappMessage: { tr: "Merhaba", en: "Hello" },
      address: "Kağıthane, İstanbul",
      mapUrl: "",
      openingHours: { tr: "", en: "" },
      showClientLogos: false,
    });
  });

  it("değişiklik yoksa boş yama", () => {
    expect(validateSettings(S, settingsDraft(S, LOCALES))).toEqual({ errors: {}, patch: {} });
  });

  it("yalnızca değişen kolonlar; telefon E.164'e çevrilir", () => {
    const d = settingsDraft(S, LOCALES);
    const r = validateSettings(S, {
      ...d,
      whatsappPhone: "0532 765 43 21",
      openingHours: { tr: "Hafta içi 08.00–18.00", en: "" },
      showClientLogos: true,
    });
    expect(r.errors).toEqual({});
    expect(r.patch).toEqual({
      whatsapp_phone: "+905327654321",
      opening_hours_i18n: { tr: "Hafta içi 08.00–18.00" },
      show_client_logos: true,
    });
  });

  it("aynı numara farklı yazılırsa değişiklik sayılmaz", () => {
    const d = settingsDraft(S, LOCALES);
    expect(validateSettings(S, { ...d, whatsappPhone: "0532 123 45 67" }).patch).toEqual({});
  });

  it("boşaltılan alan null olur", () => {
    const d = settingsDraft(S, LOCALES);
    expect(validateSettings(S, { ...d, whatsappPhone: " ", address: "" }).patch).toEqual({
      whatsapp_phone: null,
      address: null,
    });
  });

  it("geçersiz telefon ve https olmayan harita bağlantısı reddedilir", () => {
    const d = settingsDraft(S, LOCALES);
    const r = validateSettings(S, { ...d, whatsappPhone: "123", mapUrl: "http://maps.example.com" });
    expect(r.errors).toEqual({ whatsappPhone: "phone", mapUrl: "url" });
    expect(r.patch).toEqual({});
    expect(validateSettings(S, { ...d, mapUrl: "maps.google.com" }).errors).toEqual({ mapUrl: "url" });
  });

  it("https harita bağlantısı kabul edilir", () => {
    const d = settingsDraft(S, LOCALES);
    expect(validateSettings(S, { ...d, mapUrl: " https://maps.app.goo.gl/abc " }).patch).toEqual({
      map_url: "https://maps.app.goo.gl/abc",
    });
  });
});

describe("kartvizit formu", () => {
  it("ad zorunlu; telefon E.164; e-posta biçimi", () => {
    const d = contactDraft(null, LOCALES);
    expect(validateContact(d)).toEqual({ errors: { fullName: "required" }, values: null });
    const r = validateContact({
      ...d,
      fullName: "  Ayşe Yılmaz ",
      phone: "0532 123 45 67",
      email: " ayse@ornek.com ",
      title: { tr: "Genel Müdür", en: "" },
    });
    expect(r).toEqual({
      errors: {},
      values: {
        full_name: "Ayşe Yılmaz",
        title_i18n: { tr: "Genel Müdür" },
        phone: "+905321234567",
        email: "ayse@ornek.com",
        show_whatsapp: false,
      },
    });
  });

  it("geçersiz telefon ve e-posta; WhatsApp telefonsuz açılamaz", () => {
    const d = { ...contactDraft(null, LOCALES), fullName: "Ali" };
    expect(validateContact({ ...d, phone: "12", email: "ali@" }).errors).toEqual({
      phone: "phone",
      email: "email",
    });
    expect(validateContact({ ...d, showWhatsapp: true }).errors).toEqual({ showWhatsapp: "needsPhone" });
  });

  it("satırdan forma", () => {
    expect(
      contactDraft(
        {
          id: "c1",
          full_name: "Ayşe",
          title_i18n: { tr: "Satış" },
          phone: "+905321234567",
          email: null,
          show_whatsapp: true,
          sort: 0,
        },
        LOCALES,
      ),
    ).toEqual({
      fullName: "Ayşe",
      title: { tr: "Satış", en: "" },
      phone: "+90 532 123 45 67",
      email: "",
      showWhatsapp: true,
    });
  });
});

describe("sıralama", () => {
  const items = [
    { id: "a", sort: 0 },
    { id: "b", sort: 0 },
    { id: "c", sort: 5 },
  ];

  it("bir öne / bir sonraya; yalnızca sırası değişenler yazılır", () => {
    const r = reorder(items, 2, -1)!;
    expect(r.items.map((i) => i.id)).toEqual(["a", "c", "b"]);
    expect(r.changes).toEqual([
      { id: "b", sort: 2 },
      { id: "c", sort: 1 },
    ]);
    expect(r.items.map((i) => i.sort)).toEqual([0, 1, 2]);
  });

  it("baştaki öne, sondaki sona gidemez", () => {
    expect(reorder(items, 0, -1)).toBeNull();
    expect(reorder(items, 2, 1)).toBeNull();
  });

  it("yeni öğe en sona", () => {
    expect(nextSort(items)).toBe(6);
    expect(nextSort([])).toBe(0);
  });
});

describe("öne çıkan yemek", () => {
  it("özel görselin varsayılan dilde başlığı yoksa eksik sayılır; kütüphane yemeği yemeğin adını kullanır", () => {
    expect(featuredTitleMissing({ dish_id: null, title_i18n: {} }, "tr")).toBe(true);
    expect(featuredTitleMissing({ dish_id: null, title_i18n: { en: "Chef" } }, "tr")).toBe(true);
    expect(featuredTitleMissing({ dish_id: null, title_i18n: { tr: "Şef tabağı" } }, "tr")).toBe(false);
    expect(featuredTitleMissing({ dish_id: "d1", title_i18n: {} }, "tr")).toBe(false);
  });
});

describe("Yayınla yanıtı", () => {
  it("202 → başladı", () => {
    expect(publishOutcome(202, { ok: true, published_at: "2026-12-05T10:00:00Z" })).toEqual({
      kind: "started",
      publishedAt: "2026-12-05T10:00:00Z",
    });
  });
  it("429 → bekle (saniye gövdeden)", () => {
    expect(publishOutcome(429, { error: "too_soon", retry_after: 42 })).toEqual({
      kind: "tooSoon",
      seconds: 42,
    });
    expect(publishOutcome(429, null)).toEqual({ kind: "tooSoon", seconds: 60 });
  });
  it("hatalar sözlük anahtarına", () => {
    expect(publishOutcome(502, { error: "deploy_hook_failed" })).toEqual({
      kind: "error",
      key: "buildFailed",
    });
    expect(publishOutcome(500, { error: "not_configured" })).toEqual({ kind: "error", key: "notConfigured" });
    expect(publishOutcome(403, { error: "forbidden" })).toEqual({ kind: "error", key: "forbidden" });
    expect(publishOutcome(401, { error: "unauthorized" })).toEqual({ kind: "error", key: "forbidden" });
    expect(publishOutcome(0, null)).toEqual({ kind: "error", key: "network" });
    expect(publishOutcome(500, { error: "publish_failed" })).toEqual({ kind: "error", key: "generic" });
  });
});
