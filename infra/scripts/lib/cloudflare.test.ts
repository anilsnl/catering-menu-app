import { describe, expect, it } from "vitest";
import { provisionCloudflare, PERMISSIONS, REDIRECT_REF } from "./cloudflare.ts";
import { memoryLogger } from "./log.ts";
import { fakeCloudflare, type FakeCloudflareOptions } from "./testing/fake-cloudflare.ts";
import type { TenantConfig } from "./tenant.ts";

const ACCOUNT = "0123456789abcdef0123456789abcdef";
const TOKEN = "cf-test-token-Zx81QmVtq7Lp";

function tenant(overrides: Partial<TenantConfig["domains"]> = {}): TenantConfig {
  return {
    slug: "ornek-yemek",
    name: "Örnek Yemek",
    i18n: { defaultLocale: "tr", locales: ["tr", "en"] },
    timezone: "Europe/Istanbul",
    domains: {
      root: "ornekyemek.test",
      adminSubdomain: "admin",
      menuSubdomain: "menu",
      www: true,
      ...overrides,
    },
    brand: { logo: "assets/logo.svg", favicon: "assets/favicon.png", accent: "#FF9F0A" },
    supabase: {
      projectRef: "abcdefghijklmnopqrst",
      url: "https://abcdefghijklmnopqrst.supabase.co",
      anonKey: "x",
    },
    cloudflare: { accountId: ACCOUNT, zoneName: "ornekyemek.test" },
    features: { landing: true, firmPortal: true, coBranding: true, excelImport: true },
    defaults: { cutoffTime: "10:30", workdays: [1, 2, 3, 4, 5] },
  };
}

function setup(fake: Partial<FakeCloudflareOptions> = {}, t = tenant()) {
  const cf = fakeCloudflare({ accountId: ACCOUNT, token: TOKEN, zoneName: "ornekyemek.test", ...fake });
  const run = async (dryRun = false) => {
    const { log, lines } = memoryLogger();
    const result = await provisionCloudflare({ tenant: t, token: TOKEN, dryRun, fetch: cf.fetch, log });
    return { result, lines, output: lines.join("\n") };
  };
  return { cf, run };
}

describe("provisionCloudflare", () => {
  it("boş hesapta projeleri, alan adlarını, DNS'i, güvenlik ayarlarını ve www yönlendirmesini kurar", async () => {
    const { cf, run } = setup();
    const { result } = await run();
    expect(result.exitCode).toBe(0);

    expect([...cf.state.projects.keys()].sort()).toEqual([
      "ornek-yemek-admin",
      "ornek-yemek-landing",
      "ornek-yemek-menu",
    ]);
    expect(cf.state.domains.get("ornek-yemek-landing")!.map((d) => d.name)).toEqual(["ornekyemek.test"]);
    expect(cf.state.domains.get("ornek-yemek-admin")!.map((d) => d.name)).toEqual(["admin.ornekyemek.test"]);
    expect(cf.state.domains.get("ornek-yemek-menu")!.map((d) => d.name)).toEqual(["menu.ornekyemek.test"]);

    const dns = Object.fromEntries(cf.state.records.map((r) => [r.name, r]));
    expect(dns["ornekyemek.test"]).toMatchObject({
      type: "CNAME",
      content: "ornek-yemek-landing.pages.dev",
      proxied: true,
    });
    expect(dns["admin.ornekyemek.test"]).toMatchObject({
      type: "CNAME",
      content: "ornek-yemek-admin.pages.dev",
    });
    expect(dns["menu.ornekyemek.test"]).toMatchObject({
      type: "CNAME",
      content: "ornek-yemek-menu.pages.dev",
    });
    expect(dns["www.ornekyemek.test"]).toMatchObject({ type: "A", proxied: true });

    expect(cf.state.settings.always_use_https).toBe("on");
    expect(cf.state.settings.min_tls_version).toBe("1.2");
    expect(cf.state.settings.security_header).toMatchObject({
      strict_transport_security: { enabled: true, max_age: 31536000 },
    });

    const rule = cf.state.ruleset!.rules.find((r) => r.ref === REDIRECT_REF)!;
    expect(rule.expression).toBe('(http.host eq "www.ornekyemek.test")');
    expect(JSON.stringify(rule.action_parameters)).toContain('concat(\\"https://ornekyemek.test\\"');
  });

  it("alan adını DNS kaydından önce ekler (Pages, önce eklenmeyen alan adında 522 verir)", async () => {
    const { cf, run } = setup();
    await run();
    const order = cf.writes().map((c) => c.path);
    const domain = order.findIndex((p) => p.endsWith("/ornek-yemek-admin/domains"));
    const record = cf
      .writes()
      .findIndex((c) => c.path.endsWith("/dns_records") && c.body?.name === "admin.ornekyemek.test");
    expect(domain).toBeGreaterThanOrEqual(0);
    expect(record).toBeGreaterThan(domain);
  });

  it("ikinci çalıştırma değişiklik yapmaz (idempotent)", async () => {
    const { cf, run } = setup();
    await run();
    const before = cf.writes().length;
    const { result, output } = await run();
    expect(result.exitCode).toBe(0);
    expect(cf.writes().length).toBe(before);
    expect(result.steps.every((s) => s.action === "ok")).toBe(true);
    expect(output).toContain("Değişiklik yok");
  });

  it("alınmış pages.dev alt alanında DNS gerçek alt alana gider", async () => {
    const { cf, run } = setup({ takenSubdomains: ["ornek-yemek-menu"] });
    expect((await run()).result.exitCode).toBe(0);
    expect(cf.state.records.find((r) => r.name === "menu.ornekyemek.test")!.content).toBe(
      "ornek-yemek-menu-7xk.pages.dev",
    );
    // ve ikinci çalıştırmada bunu çakışma saymaz
    const again = await run();
    expect(again.result.exitCode).toBe(0);
  });

  describe("--dry-run", () => {
    it("hiçbir kaynak oluşturmaz, yapılacakları listeler", async () => {
      const { cf, run } = setup();
      const { result, output } = await run(true);
      expect(result.exitCode).toBe(0);
      expect(cf.writes()).toEqual([]);
      expect(cf.state.projects.size).toBe(0);
      expect(output).toContain("+ Pages projesi ornek-yemek-landing");
      expect(output).toContain("+ DNS admin.ornekyemek.test");
      expect(output).toContain("~ Always Use HTTPS");
      expect(output).toMatch(/Dry run: hiçbir değişiklik yapılmadı/);
    });

    it("kurulu hesapta da yazma yapmaz", async () => {
      const { cf, run } = setup();
      await run();
      const before = cf.writes().length;
      await run(true);
      expect(cf.writes().length).toBe(before);
    });
  });

  describe("eksik yetki", () => {
    it("hangi yetkilerin eksik olduğunu söyler ve hiçbir şey değiştirmez", async () => {
      const { cf, run } = setup({ perms: ["pages", "zone", "redirect"] });
      const { result, output } = await run();
      expect(result.exitCode).toBe(2);
      expect(result.missing.sort()).toEqual([PERMISSIONS.dns, PERMISSIONS.settings].sort());
      expect(output).toContain("Zone › DNS › Edit");
      expect(output).toContain("Zone › Zone Settings › Edit");
      expect(output).not.toContain("Cloudflare Pages › Edit");
      expect(cf.writes()).toEqual([]);
    });

    it("Pages yetkisi yoksa söyler", async () => {
      const { run } = setup({ perms: ["zone", "dns", "settings", "redirect"] });
      const { result, output } = await run();
      expect(result.exitCode).toBe(2);
      expect(output).toContain("Account › Cloudflare Pages › Edit");
    });

    it("www açıkken Single Redirect yetkisini ister, kapalıyken istemez", async () => {
      const perms = ["pages", "zone", "dns", "settings"] as const;
      const withWww = await setup({ perms: [...perms] }).run();
      expect(withWww.result.exitCode).toBe(2);
      expect(withWww.output).toContain("Zone › Single Redirect › Edit");

      const noWww = setup({ perms: [...perms] }, tenant({ www: false }));
      const r = await noWww.run();
      expect(r.result.exitCode).toBe(0);
      expect(noWww.cf.state.records.some((x) => x.name.startsWith("www."))).toBe(false);
      expect(noWww.cf.state.ruleset).toBeUndefined();
    });

    it("zone görünmüyorsa Zone Read yetkisini ve nameserver adımını söyler", async () => {
      const { run } = setup({ perms: ["pages", "dns", "settings", "redirect"] });
      const { result, output } = await run();
      expect(result.exitCode).toBe(2);
      expect(output).toContain("Zone › Zone › Read");
      expect(output).toMatch(/ornekyemek\.test.*(eklenmemiş|görünmüyor)/);
    });

    it("okuma yetkisi olup yazma yetkisi olmayanı yazarken söyler", async () => {
      const { run } = setup({ readOnlyPerms: ["pages"] });
      const { result, output } = await run();
      expect(result.exitCode).toBe(2);
      expect(output).toContain("Account › Cloudflare Pages › Edit");
    });

    it("geçersiz token'ı söyler", async () => {
      const cf = fakeCloudflare({
        accountId: ACCOUNT,
        token: "baska-token-123456",
        zoneName: "ornekyemek.test",
      });
      const { log, lines } = memoryLogger();
      const result = await provisionCloudflare({
        tenant: tenant(),
        token: TOKEN,
        dryRun: false,
        fetch: cf.fetch,
        log,
      });
      expect(result.exitCode).toBe(2);
      expect(lines.join("\n")).toMatch(/CLOUDFLARE_API_TOKEN geçersiz/);
    });

    it("zone başka hesaptaysa durur", async () => {
      const { cf, run } = setup({ zoneAccountId: "ffffffffffffffffffffffffffffffff" });
      const { result, output } = await run();
      expect(result.exitCode).toBe(2);
      expect(output).toMatch(/başka bir Cloudflare hesabında/);
      expect(cf.writes()).toEqual([]);
    });
  });

  describe("DNS çakışması", () => {
    it("başka yere giden kayıtta durur, raporlar ve hiçbir şeyi değiştirmez", async () => {
      const { cf, run } = setup();
      cf.state.records.push({
        id: "x1",
        type: "A",
        name: "admin.ornekyemek.test",
        content: "203.0.113.10",
        proxied: false,
      });
      const { result, output } = await run();
      expect(result.exitCode).toBe(3);
      expect(result.conflicts).toHaveLength(1);
      expect(output).toContain("admin.ornekyemek.test");
      expect(output).toContain("A 203.0.113.10");
      expect(output).toMatch(/Hiçbir değişiklik yapılmadı/);
      expect(cf.writes()).toEqual([]);
    });

    it("proje varken kayıt başka hedefe gidiyorsa da çakışmadır", async () => {
      const { cf, run } = setup();
      await run();
      const before = cf.writes().length;
      cf.state.records.find((r) => r.name === "admin.ornekyemek.test")!.content = "eski-panel.example.net";
      const { result, output } = await run();
      expect(result.exitCode).toBe(3);
      expect(output).toContain("CNAME eski-panel.example.net");
      expect(cf.writes().length).toBe(before);
    });

    it("www için müşterinin mevcut kaydı da çakışmadır", async () => {
      const { cf, run } = setup();
      cf.state.records.push({
        id: "x2",
        type: "CNAME",
        name: "www.ornekyemek.test",
        content: "ornekyemek.test",
        proxied: true,
      });
      expect((await run()).result.exitCode).toBe(3);
    });

    it("doğru hedefe giden ama proxy'siz kaydı proxied yapar", async () => {
      const { cf, run } = setup();
      await run();
      const rec = cf.state.records.find((r) => r.name === "menu.ornekyemek.test")!;
      rec.proxied = false;
      const { result } = await run();
      expect(result.exitCode).toBe(0);
      expect(rec.proxied).toBe(true);
      expect(cf.writes().at(-1)).toMatchObject({ method: "PATCH", body: { proxied: true } });
    });
  });

  it("müşterinin mevcut yönlendirme kurallarına dokunmaz, kendi kuralını ekler", async () => {
    const { cf, run } = setup();
    cf.state.ruleset = {
      id: "rs-musteri",
      phase: "http_request_dynamic_redirect",
      rules: [
        { id: "r1", ref: "musteri", expression: '(http.request.uri.path eq "/eski")', action: "redirect" },
      ],
    };
    expect((await run()).result.exitCode).toBe(0);
    expect(cf.state.ruleset.rules.map((r) => r.ref)).toEqual(["musteri", REDIRECT_REF]);
    expect(cf.writes().some((c) => c.method === "PUT")).toBe(false);
  });

  it("değişmiş yönlendirme kuralını günceller", async () => {
    const { cf, run } = setup();
    await run();
    cf.state.ruleset!.rules[0]!.enabled = false;
    await run();
    expect(cf.state.ruleset!.rules[0]!.enabled).toBe(true);
    expect(cf.writes().at(-1)!.method).toBe("PATCH");
  });

  it("mevcut daha güçlü güvenlik ayarlarını düşürmez", async () => {
    const { cf, run } = setup();
    cf.state.settings.min_tls_version = "1.3";
    cf.state.settings.security_header = {
      strict_transport_security: {
        enabled: true,
        max_age: 63072000,
        include_subdomains: true,
        preload: true,
      },
    };
    await run();
    expect(cf.state.settings.min_tls_version).toBe("1.3");
    expect(cf.state.settings.security_header).toMatchObject({
      strict_transport_security: { max_age: 63072000, include_subdomains: true, preload: true },
    });
  });

  it("tenant.json'da hesap ID'si yoksa API'ye gitmeden durur", async () => {
    const t = tenant();
    t.cloudflare.accountId = "TODO";
    const cf = fakeCloudflare({ accountId: ACCOUNT, token: TOKEN, zoneName: "ornekyemek.test" });
    const { log, lines } = memoryLogger();
    const result = await provisionCloudflare({
      tenant: t,
      token: TOKEN,
      dryRun: false,
      fetch: cf.fetch,
      log,
    });
    expect(result.exitCode).toBe(2);
    expect(lines.join("\n")).toContain("cloudflare.accountId");
    expect(cf.calls).toEqual([]);
  });

  it("token hiçbir çıktıda görünmez; yalnızca Authorization başlığında gider", async () => {
    // Yazma yetkisi olmayan token: sunucunun token'ı geri yansıttığı hata mesajı çıktıya yazılır.
    const { cf, run } = setup({ echoTokenInErrors: true, readOnlyPerms: ["pages"] });
    const { output } = await run();
    expect(output).not.toContain(TOKEN);
    expect(output).toContain("***");
    expect(cf.calls.every((c) => c.auth === `Bearer ${TOKEN}` && !c.path.includes(TOKEN))).toBe(true);
  });
});
