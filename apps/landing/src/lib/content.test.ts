import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { contentSource, emptyContent, loadContent, parseContent } from "./content.ts";

const SUPABASE = { url: "https://ornek.supabase.co", anonKey: "sb_publishable_test" };
const FIXTURE = fileURLToPath(new URL("../fixtures/content.json", import.meta.url));

describe("parseContent", () => {
  it("bozuk ve tehlikeli değerler sayfaya girmez", () => {
    const c = parseContent({
      settings: {
        slogan_i18n: { tr: "  Taze ", en: "", de: 5 },
        whatsapp_phone: "0532 123 45 67",
        map_url: "javascript:alert(1)",
        address: "  ",
      },
      slides: [{ image_path: "../gizli" }, { image_path: "a".repeat(32), title_i18n: { tr: "Bir" } }],
      featured: [
        { image_path: "b".repeat(32), image_bucket: "packages", title_i18n: { tr: "Kova" } },
        { image_path: null, title_i18n: {} },
      ],
      contacts: [
        { full_name: "Ali", phone: "+905321234567", email: "yanlis", show_whatsapp: true },
        { full_name: "Veli", phone: "123", show_whatsapp: true },
        { full_name: " " },
      ],
      clients: [{ name: "Firma", logo_path: "f/<script>" }],
    });
    expect(c.settings).toEqual({
      slogan_i18n: { tr: "Taze" },
      whatsapp_phone: null,
      whatsapp_message_i18n: {},
      address: null,
      map_url: null,
      opening_hours_i18n: {},
    });
    expect(c.slides).toEqual([{ image_path: "a".repeat(32), title_i18n: { tr: "Bir" }, subtitle_i18n: {} }]);
    // İzin verilmeyen bucket: görsel düşer, başlık kalır
    expect(c.featured).toEqual([
      { image_path: null, image_bucket: null, title_i18n: { tr: "Kova" }, subtitle_i18n: {}, tags: [] },
    ]);
    expect(c.contacts).toEqual([
      { full_name: "Ali", title_i18n: {}, phone: "+905321234567", email: null, show_whatsapp: true },
      { full_name: "Veli", title_i18n: {}, phone: null, email: null, show_whatsapp: false },
    ]);
    expect(c.clients).toEqual([]);
  });

  it("boş ya da geçersiz yanıt boş içeriktir", () => {
    expect(parseContent(null)).toEqual(emptyContent());
    expect(parseContent("x")).toEqual(emptyContent());
  });
});

describe("içerik kaynağı", () => {
  it("ortam değişkenine göre", () => {
    expect(contentSource({})).toEqual({ kind: "supabase", required: false });
    expect(contentSource({ LANDING_CONTENT: "live" })).toEqual({ kind: "supabase", required: true });
    expect(contentSource({ LANDING_CONTENT: "empty" })).toEqual({ kind: "empty" });
    expect(contentSource({ LANDING_CONTENT_FILE: "x.json", LANDING_CONTENT: "live" })).toEqual({
      kind: "file",
      path: "x.json",
    });
    expect(() => contentSource({ LANDING_CONTENT: "taslak" })).toThrow(/live/);
  });

  it("tenant deploy workflow'unda Supabase zorunlu (yayındaki site boş içerikle ezilmez)", () => {
    expect(
      contentSource({
        GITHUB_WORKFLOW_REF: "anilsnl/catering-menu-app/.github/workflows/deploy-tenant.yml@refs/heads/main",
      }),
    ).toEqual({ kind: "supabase", required: true });
    expect(
      contentSource({
        GITHUB_WORKFLOW_REF: "anilsnl/catering-menu-app/.github/workflows/ci.yml@refs/pull/1/merge",
      }),
    ).toEqual({
      kind: "supabase",
      required: false,
    });
  });
});

describe("loadContent", () => {
  it("yalnızca landing_content RPC'si, publishable key ile", async () => {
    const fetchImpl = vi.fn(
      async () => new Response(JSON.stringify({ slides: [{ image_path: "a".repeat(32) }] })),
    );
    const c = await loadContent({ env: {}, supabase: SUPABASE, fetchImpl });
    expect(c.slides).toHaveLength(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://ornek.supabase.co/rest/v1/rpc/landing_content");
    expect(init.method).toBe("POST");
    expect(init.headers).toMatchObject({ apikey: "sb_publishable_test" });
    expect(init.headers).not.toHaveProperty("Authorization");
  });

  it("erişim yoksa (CI, ağsız makine) uyarı ve boş içerik; build kırılmaz", async () => {
    const warn = vi.fn();
    const fetchImpl = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    await expect(loadContent({ env: {}, supabase: SUPABASE, fetchImpl, warn })).resolves.toEqual(
      emptyContent(),
    );
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/boş içerikle/));
  });

  it("live ve deploy'da erişim hatası build'i kırar", async () => {
    const fetchImpl = vi.fn(async () => new Response("{}", { status: 503 }));
    await expect(
      loadContent({ env: { LANDING_CONTENT: "live" }, supabase: SUPABASE, fetchImpl }),
    ).rejects.toThrow(/landing_content\(\) okunamadı/);
    await expect(
      loadContent({
        env: { GITHUB_WORKFLOW_REF: "o/r/.github/workflows/deploy-tenant.yml@refs/heads/main" },
        supabase: SUPABASE,
        fetchImpl,
      }),
    ).rejects.toThrow();
  });

  it("fixture dosyası ve boş kip ağa çıkmaz", async () => {
    const fetchImpl = vi.fn();
    const c = await loadContent({ env: { LANDING_CONTENT_FILE: FIXTURE }, supabase: SUPABASE, fetchImpl });
    expect(c.slides).toHaveLength(4);
    expect(c.contacts.map((x) => x.full_name)).toEqual(["Ayşe Yılmaz", "Mehmet Demir"]);
    expect(await loadContent({ env: { LANDING_CONTENT: "empty" }, supabase: SUPABASE, fetchImpl })).toEqual(
      emptyContent(),
    );
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
