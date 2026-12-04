import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { memoryLogger } from "./log.ts";
import {
  ALL_STEPS,
  expectedBuckets,
  localMigrations,
  provisionSupabase,
  type SupabaseOptions,
  type SupabaseStep,
} from "./supabase.ts";
import { findRepoRoot, type TenantConfig } from "./tenant.ts";
import { fakeSupabase, sha256, type FakeSupabaseOptions } from "./testing/fake-supabase.ts";

const repoRoot = findRepoRoot(import.meta.dirname);
const REF = "abcdefghijklmnopqrst";
const SECRETS = {
  accessToken: "sbp_test_access_token_0123456789",
  dbPassword: "db-Passw0rd-Gizli!",
  publishToken: "github_pat_11TESTPUBLISH0000000",
  serviceKey: "eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.c2lnbmF0dXJl",
};
const LOCAL = localMigrations(repoRoot);
const BUCKETS = expectedBuckets(repoRoot);

function tenant(locale: "tr" | "en" = "tr"): TenantConfig {
  return {
    slug: "ornek-yemek",
    name: "Örnek Yemek",
    i18n: { defaultLocale: locale, locales: ["tr", "en"] },
    timezone: "Europe/Istanbul",
    domains: { root: "ornekyemek.test", adminSubdomain: "panel", menuSubdomain: "menu", www: true },
    brand: { logo: "assets/logo.svg", favicon: "assets/favicon.png", accent: "#FF9F0A" },
    supabase: { projectRef: REF, url: `https://${REF}.supabase.co`, anonKey: "sb_publishable_x" },
    cloudflare: { accountId: "0123456789abcdef0123456789abcdef" },
    features: { landing: true, firmPortal: true, coBranding: true, excelImport: true },
    defaults: { cutoffTime: "10:30", workdays: [1, 2, 3, 4, 5] },
  };
}

function setup(fakeOpts: Partial<FakeSupabaseOptions> = {}, t = tenant()) {
  const fake = fakeSupabase({
    ref: REF,
    accessToken: SECRETS.accessToken,
    serviceKey: SECRETS.serviceKey,
    localMigrations: LOCAL,
    buckets: BUCKETS,
    ...fakeOpts,
  });
  const run = async (over: Partial<SupabaseOptions> = {}) => {
    const { log, lines, masked } = memoryLogger();
    const result = await provisionSupabase({
      tenant: t,
      repoRoot,
      env: {
        accessToken: SECRETS.accessToken,
        dbPassword: SECRETS.dbPassword,
        publishToken: SECRETS.publishToken,
      },
      repo: "sahip/catering-menu-app",
      admin: { email: "Yonetici@Ornek.test", name: "Ayşe Yılmaz" },
      steps: ALL_STEPS,
      dryRun: false,
      log,
      fetch: fake.fetch,
      cli: fake.cli,
      ...over,
    });
    return { result, lines, masked, output: lines.join("\n") };
  };
  return { fake, run };
}

const cliCommands = (fake: ReturnType<typeof fakeSupabase>) =>
  fake.cliCalls.map((c) => c.args.slice(0, 2).join(" "));

describe("yerel kaynaklar", () => {
  it("migration'ları dosya adından okur", () => {
    const files = readdirSync(join(repoRoot, "supabase/migrations")).filter((f) => f.endsWith(".sql"));
    expect(LOCAL).toHaveLength(files.length);
    expect(LOCAL[0]).toEqual({ version: "20261204142112", name: "init_schema" });
  });

  it("beklenen bucket'ları migration'dan çıkarır (#8)", () => {
    expect([...BUCKETS].sort()).toEqual(["brand", "dishes", "firm-logos", "landing", "packages"]);
  });
});

describe("provisionSupabase", () => {
  it("boş projeyi kurar: migration'lar, bucket kontrolü, Auth, secret'lar, fonksiyonlar, ilk yönetici", async () => {
    const { fake, run } = setup();
    const { result } = await run();
    expect(result.exitCode).toBe(0);

    expect(cliCommands(fake)).toEqual(["link " + REF, "db push", "functions deploy", "functions deploy"]);
    expect(fake.state.migrations.map((m) => m.version)).toEqual(LOCAL.map((m) => m.version));
    expect(fake.state.deployed.sort()).toEqual(["invite-user", "publish-landing"]);

    expect(Object.fromEntries(fake.state.secrets)).toEqual({
      ADMIN_URL: "https://panel.ornekyemek.test",
      TENANT_NAME: "Örnek Yemek",
      TENANT_SLUG: "ornek-yemek",
      DEFAULT_LOCALE: "tr",
      LOCALES: "tr,en",
      PUBLISH_GITHUB_REPO: "sahip/catering-menu-app",
      PUBLISH_GITHUB_TOKEN: SECRETS.publishToken,
    });

    expect(fake.state.auth).toMatchObject({
      site_url: "https://panel.ornekyemek.test",
      uri_allow_list: "https://panel.ornekyemek.test/**",
      disable_signup: true,
      external_anonymous_users_enabled: false,
      password_min_length: 10,
      mailer_subjects_invite: "Örnek Yemek: menü paneline davetiniz",
      mailer_subjects_recovery: "Örnek Yemek: şifre sıfırlama",
    });
    expect(fake.state.auth.mailer_templates_invite_content).toContain("{{ .Data.tenant_name }}");
    expect(fake.state.auth.mailer_templates_invite_content).not.toMatch(/^<!--/);

    expect(fake.state.users).toHaveLength(1);
    expect(fake.state.users[0]).toMatchObject({
      email: "yonetici@ornek.test",
      user_metadata: { full_name: "Ayşe Yılmaz", tenant_name: "Örnek Yemek", locale: "tr" },
    });
    expect(fake.state.profiles).toEqual([
      { user_id: fake.state.users[0]!.id, role: "catering_admin", full_name: "Ayşe Yılmaz" },
    ]);
    const invite = fake.calls.find((c) => c.url.includes("/auth/v1/invite"))!;
    expect(new URL(invite.url).searchParams.get("redirect_to")).toBe(
      "https://panel.ornekyemek.test/auth/set-password",
    );
  });

  it("ikinci çalıştırma migration, secret, Auth ve yönetici tarafında hiçbir şey yazmaz", async () => {
    const { fake, run } = setup();
    await run();
    const writes = fake.writes().length;
    const cli = fake.cliCalls.length;
    const { result, output } = await run();
    expect(result.exitCode).toBe(0);
    expect(fake.writes().length).toBe(writes);
    // Fonksiyonlar her çalıştırmada yeniden deploy edilir (kod değişmiş olabilir); başka CLI çağrısı yok.
    expect(fake.cliCalls.slice(cli).map((c) => c.args.slice(0, 2).join(" "))).toEqual([
      "functions deploy",
      "functions deploy",
    ]);
    expect(output).toContain("Uzak veritabanı güncel");
    expect(output).toMatch(/İlk yönetici: zaten var/);
  });

  it("ikinci çalıştırma yalnızca yeni migration'ları uygular", async () => {
    const [last, ...restReversed] = [...LOCAL].reverse();
    const { fake, run } = setup({ migrations: restReversed.reverse() });
    const { result, output } = await run({ steps: ["migrations"] });
    expect(result.exitCode).toBe(0);
    expect(output).toContain(`1 bekleyen migration`);
    expect(output).toContain(`${last!.version}_${last!.name}`);
    expect(output).not.toContain(`${LOCAL[0]!.version}_${LOCAL[0]!.name}`);
    expect(cliCommands(fake)).toEqual(["link " + REF, "db push"]);
    expect(fake.cliCalls[1]!.args).toEqual(["db", "push", "--remote", "--yes"]);
  });

  it("uzakta repoda olmayan migration varsa hiçbir şey yapmadan durur", async () => {
    const { fake, run } = setup({ migrations: [...LOCAL, { version: "20990101000000", name: "elle" }] });
    const { result, output } = await run();
    expect(result.exitCode).toBe(3);
    expect(output).toContain("20990101000000");
    expect(fake.cliCalls).toEqual([]);
    expect(fake.writes()).toEqual([]);
  });

  it("başarısız db push'ta sonraki adımları çalıştırmaz", async () => {
    const { fake, run } = setup({ failPush: true });
    const { result } = await run();
    expect(result.exitCode).toBe(1);
    expect(fake.state.deployed).toEqual([]);
    expect(fake.state.secrets.size).toBe(0);
  });

  it("--dry-run hiçbir şey yazmaz ve CLI çağırmaz; yapılacakları listeler", async () => {
    const { fake, run } = setup();
    const { result, output } = await run({ dryRun: true });
    expect(result.exitCode).toBe(0);
    expect(fake.writes()).toEqual([]);
    expect(fake.cliCalls).toEqual([]);
    expect(output).toContain(`${LOCAL.length} bekleyen migration`);
    expect(output).toMatch(/\+ secret TENANT_SLUG/);
    expect(output).toMatch(/~ Auth site_url/);
    expect(output).toMatch(/\+ deploy invite-user/);
    expect(output).toMatch(/\+ davet yonetici@ornek\.test/);
    expect(output).toMatch(/Dry run: hiçbir değişiklik yapılmadı/);
  });

  it("bekleyen migration varken veritabanı şifresi yoksa söyler ve CLI çağırmaz", async () => {
    const { fake, run } = setup();
    const { result, output } = await run({ env: { accessToken: SECRETS.accessToken } });
    expect(result.exitCode).toBe(2);
    expect(output).toContain("SUPABASE_DB_PASSWORD");
    expect(fake.cliCalls).toEqual([]);
  });

  it("geçersiz erişim token'ını söyler", async () => {
    const { run } = setup();
    const { result, output } = await run({ env: { accessToken: "sbp_yanlis_token_000000000" } });
    expect(result.exitCode).toBe(2);
    expect(output).toContain("SUPABASE_ACCESS_TOKEN geçersiz");
    expect(output).not.toContain("sbp_yanlis_token_000000000");
  });

  it("yetkisiz işlemi adıyla söyler", async () => {
    const { run } = setup({ forbidden: [/\/config\/auth$/] });
    const { result, output } = await run({ steps: ["auth"] });
    expect(result.exitCode).toBe(2);
    expect(output).toMatch(/Auth ayarları.*yetki/);
  });

  it("duraklatılmış projede durur", async () => {
    const { fake, run } = setup({ status: "INACTIVE" });
    const { result, output } = await run();
    expect(result.exitCode).toBe(2);
    expect(output).toMatch(/duraklatılmış/);
    expect(fake.cliCalls).toEqual([]);
  });

  describe("secret'lar", () => {
    it("hiçbir secret log'a yazılmaz (API hatası ve CLI çıktısı dahil); servis anahtarı maskeye bildirilir", async () => {
      const { run } = setup({ leakyCli: true });
      const { output, masked } = await run({
        env: {
          accessToken: SECRETS.accessToken,
          dbPassword: SECRETS.dbPassword,
          publishToken: SECRETS.publishToken,
          deployHookUrl: "https://api.cloudflare.com/client/v4/pages/webhooks/deploy_hooks/gizli-hook-id",
        },
      });
      for (const secret of [...Object.values(SECRETS), "gizli-hook-id"]) expect(output).not.toContain(secret);
      expect(output).toContain("***");
      expect(masked).toContain(SECRETS.serviceKey);
    });

    it("geçersiz token'lı Management API hatası da maskelenir", async () => {
      const { run } = setup();
      const { output } = await run({ env: { accessToken: "sbp_baska_token_9999999999" } });
      expect(output).not.toContain("sbp_baska_token_9999999999");
    });

    it("secret'lar CLI'ya argüman olarak değil, ortam değişkeni olarak gider", async () => {
      const { fake, run } = setup();
      await run();
      for (const call of fake.cliCalls) {
        for (const s of Object.values(SECRETS)) expect(call.args.join(" ")).not.toContain(s);
        expect(call.env.SUPABASE_ACCESS_TOKEN).toBe(SECRETS.accessToken);
      }
      const push = fake.cliCalls.find((c) => c.args[0] === "db")!;
      expect(push.env.SUPABASE_DB_PASSWORD).toBe(SECRETS.dbPassword);
      const deploy = fake.cliCalls.find((c) => c.args[0] === "functions")!;
      expect(deploy.env.SUPABASE_DB_PASSWORD).toBeUndefined();
    });

    it("yalnızca değişen secret'ı yazar (özet karşılaştırması)", async () => {
      const { fake, run } = setup();
      await run({ steps: ["secrets"] });
      const before = fake.writes().length;
      const { output } = await run({
        steps: ["secrets"],
        env: { accessToken: SECRETS.accessToken, publishToken: "github_pat_11YENITOKEN000000000" },
      });
      const posts = fake.writes().slice(before);
      expect(posts).toHaveLength(1);
      expect(posts[0]!.body).toEqual([
        { name: "PUBLISH_GITHUB_TOKEN", value: "github_pat_11YENITOKEN000000000" },
      ]);
      expect(output).toMatch(/~ secret PUBLISH_GITHUB_TOKEN/);
      expect(fake.state.secrets.get("PUBLISH_GITHUB_TOKEN")).toBe("github_pat_11YENITOKEN000000000");
      expect(sha256("x")).toHaveLength(64);
    });

    it("Yayınla token'ı yoksa uyarır, repo bilinmiyorsa durur", async () => {
      const { run } = setup();
      const noToken = await run({ steps: ["secrets"], env: { accessToken: SECRETS.accessToken } });
      expect(noToken.result.exitCode).toBe(0);
      expect(noToken.output).toMatch(/PUBLISH_GITHUB_TOKEN yok.*Yayınla/);

      const noRepo = await run({ steps: ["secrets"], repo: undefined });
      expect(noRepo.result.exitCode).toBe(2);
      expect(noRepo.output).toContain("GITHUB_REPOSITORY");
    });

    it("PUBLISH_GITHUB_EVENT verilirse function secret'ına yazar, geçersizse durur", async () => {
      const { fake, run } = setup();
      await run({
        steps: ["secrets"],
        env: {
          accessToken: SECRETS.accessToken,
          publishToken: SECRETS.publishToken,
          publishEvent: "workflow_dispatch",
        },
      });
      expect(fake.state.secrets.get("PUBLISH_GITHUB_EVENT")).toBe("workflow_dispatch");
      const bad = await run({
        steps: ["secrets"],
        env: { accessToken: SECRETS.accessToken, publishToken: SECRETS.publishToken, publishEvent: "push" },
      });
      expect(bad.result.exitCode).toBe(2);
    });
  });

  describe("Auth", () => {
    it("mevcut yönlendirme adreslerini korur; konu satırı tenant'ın varsayılan dilinde", async () => {
      const { fake, run } = setup({}, tenant("en"));
      fake.state.auth.uri_allow_list = "http://localhost:5173/**";
      await run({ steps: ["auth"] });
      expect(fake.state.auth.uri_allow_list).toBe(
        "http://localhost:5173/**,https://panel.ornekyemek.test/**",
      );
      expect(fake.state.auth.mailer_subjects_invite).toBe("Örnek Yemek: your invitation to the menu panel");
    });

    it("özel SMTP yoksa davet e-postası için uyarır", async () => {
      const { run } = setup();
      const { output } = await run({ steps: ["auth"] });
      expect(output).toMatch(/SMTP/);
    });
  });

  describe("Storage", () => {
    it("bucket eksikse hata verir", async () => {
      const { fake, run } = setup({ migrations: LOCAL });
      fake.state.buckets = [{ id: "dishes", public: true }];
      const { result, output } = await run({ steps: ["storage"] });
      expect(result.exitCode).toBe(1);
      expect(output).toContain("firm-logos");
    });
  });

  describe("ilk yönetici", () => {
    it("e-posta verilmezse ve yönetici yoksa uyarır, davet etmez", async () => {
      const { fake, run } = setup();
      const { result, output } = await run({ steps: ["admin"], admin: undefined });
      expect(result.exitCode).toBe(0);
      expect(output).toContain("--admin-email");
      expect(fake.state.users).toEqual([]);
    });

    it("davet edilmiş ama profili olmayan kullanıcıyı tamamlar", async () => {
      const { fake, run } = setup();
      fake.state.users.push({ id: "11111111-1111-4111-8111-111111111111", email: "yonetici@ornek.test" });
      const { result } = await run({ steps: ["admin"] });
      expect(result.exitCode).toBe(0);
      expect(fake.state.profiles[0]!.user_id).toBe("11111111-1111-4111-8111-111111111111");
    });

    it("profil yazılamazsa bu çalıştırmada davet edilen kullanıcıyı geri alır", async () => {
      const { fake, run } = setup({ failProfileInsert: true });
      const { result } = await run({ steps: ["admin"] });
      expect(result.exitCode).toBe(1);
      expect(fake.state.users).toEqual([]);
    });
  });

  it("adım listesi doğrulanır", async () => {
    const { run } = setup();
    const { result } = await run({ steps: ["yok" as SupabaseStep] });
    expect(result.exitCode).toBe(2);
  });
});
