import { describe, expect, it } from "vitest";
import { cateringMark, firmBadge } from "./coBranding.ts";

const SUPABASE = "https://x.supabase.co";
const FIRM_ID = "00000000-0000-0000-0000-00000000f001";
const HASH = "0123456789abcdef0123456789abcdef";

describe("catering markası koyu zeminde (#23)", () => {
  it("koyu zemin logosu varsa o, kapsülsüz", () => {
    expect(cateringMark({ logo: "/tenant/logo.svg", logoDark: "/tenant/logo-dark.svg" })).toEqual({
      kind: "logo",
      src: "/tenant/logo-dark.svg",
      capsule: false,
    });
  });
  it("yalnızca açık zemin logosu varsa açık kapsülde", () => {
    expect(cateringMark({ logo: "/tenant/logo.svg" })).toEqual({
      kind: "logo",
      src: "/tenant/logo.svg",
      capsule: true,
    });
  });
  it("logo yoksa ad metni", () => {
    expect(cateringMark({})).toEqual({ kind: "text" });
  });
});

describe("firma rozeti", () => {
  const firm = (logo_path: string | null) => ({ name: "Aksoy Lojistik", logo_path });

  it("özellik kapalıysa hiç yok", () => {
    expect(firmBadge(firm(`${FIRM_ID}/${HASH}`), { enabled: false, supabaseUrl: SUPABASE })).toBeNull();
    expect(firmBadge(firm(null), { enabled: false, supabaseUrl: SUPABASE })).toBeNull();
  });

  it("logosuz firmada yalnızca ad (metin)", () => {
    expect(firmBadge(firm(null), { enabled: true, supabaseUrl: SUPABASE })).toEqual({
      name: "Aksoy Lojistik",
      logo: null,
    });
  });

  it("logo 400 px; koyu zeminde okunmayan logo açık kapsülde", () => {
    expect(firmBadge(firm(`${FIRM_ID}/${HASH}`), { enabled: true, supabaseUrl: SUPABASE })?.logo).toEqual({
      src: `${SUPABASE}/storage/v1/object/public/firm-logos/${FIRM_ID}/${HASH}/400.webp`,
      capsule: false,
    });
    expect(
      firmBadge(firm(`${FIRM_ID}/${HASH}_light-png`), { enabled: true, supabaseUrl: SUPABASE })?.logo,
    ).toEqual({
      src: `${SUPABASE}/storage/v1/object/public/firm-logos/${FIRM_ID}/${HASH}_light-png/400.png`,
      capsule: true,
    });
    // Açık çizimli logo koyu ekranda zaten okunur
    expect(
      firmBadge(firm(`${FIRM_ID}/${HASH}_dark`), { enabled: true, supabaseUrl: SUPABASE })?.logo?.capsule,
    ).toBe(false);
  });

  it("bozuk anahtar logoyu düşürür, rozet metinle kalır", () => {
    expect(firmBadge(firm("../x"), { enabled: true, supabaseUrl: SUPABASE })).toEqual({
      name: "Aksoy Lojistik",
      logo: null,
    });
  });
});
