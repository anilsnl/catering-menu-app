// Vitest (Node): trigger.ts saf modül; Deno'ya özgü hiçbir şey kullanmaz.
import { describe, expect, it, vi } from "vitest";
import { resolveTrigger, triggerBuild } from "./trigger.ts";

const TOKEN = "github_pat_11TEST0000000000000000000000";
const env = (values: Record<string, string>) => (key: string): string => values[key] ?? "";

const github = {
  PUBLISH_GITHUB_TOKEN: TOKEN,
  PUBLISH_GITHUB_REPO: "sahip/catering-menu-app",
  TENANT_SLUG: "ornek-yemek",
};

describe("resolveTrigger", () => {
  it("GitHub ayarları tamsa varsayılan olarak workflow_dispatch seçer (karar #95, open-questions 15)", () => {
    expect(resolveTrigger(env(github))).toEqual({
      ok: true,
      trigger: {
        kind: "github",
        event: "workflow_dispatch",
        token: TOKEN,
        repo: "sahip/catering-menu-app",
        workflow: "deploy-tenant.yml",
        ref: "main",
        tenant: "ornek-yemek",
      },
    });
  });

  it("PUBLISH_GITHUB_EVENT=repository_dispatch ile isteğe bağlı yolu seçer (token Contents: write ister)", () => {
    const r = resolveTrigger(env({ ...github, PUBLISH_GITHUB_EVENT: "repository_dispatch" }));
    expect(r.ok && r.trigger.kind === "github" && r.trigger.event).toBe("repository_dispatch");
  });

  it("deploy hook tanımlıysa onu kullanır (Git'e bağlı proje için opsiyonel yol)", () => {
    const r = resolveTrigger(
      env({ ...github, LANDING_DEPLOY_HOOK_URL: "https://api.cloudflare.com/hook/abc" }),
    );
    expect(r).toEqual({ ok: true, trigger: { kind: "hook", url: "https://api.cloudflare.com/hook/abc" } });
  });

  it("hiçbiri yoksa yapılandırılmamış sayar", () => {
    expect(resolveTrigger(env({}))).toEqual({ ok: false, problem: "missing" });
  });

  it.each([
    ["https olmayan hook", { LANDING_DEPLOY_HOOK_URL: "http://x.test/hook" }],
    ["repo biçimi", { ...github, PUBLISH_GITHUB_REPO: "sadece-ad" }],
    ["tenant slug'ı", { ...github, TENANT_SLUG: "Büyük Harf" }],
    ["workflow adı", { ...github, PUBLISH_GITHUB_WORKFLOW: "../x.yml" }],
    ["token eksik", { ...github, PUBLISH_GITHUB_TOKEN: "" }],
    ["bilinmeyen olay", { ...github, PUBLISH_GITHUB_EVENT: "push" }],
  ])("geçersiz yapılandırmayı reddeder: %s", (_, values) => {
    const r = resolveTrigger(env(values));
    expect(r.ok).toBe(false);
  });
});

describe("triggerBuild", () => {
  it("GitHub repository_dispatch (isteğe bağlı): publish-landing olayı, yalnızca tenant bilgisi", async () => {
    const fetchFn = vi.fn(() => Promise.resolve(new Response(null, { status: 204 })));
    const r = resolveTrigger(env({ ...github, PUBLISH_GITHUB_EVENT: "repository_dispatch" }));
    if (!r.ok) throw new Error("beklenmedi");
    expect(await triggerBuild(r.trigger, fetchFn)).toEqual({ ok: true, status: 204 });

    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.github.com/repos/sahip/catering-menu-app/dispatches");
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("Authorization")).toBe(`Bearer ${TOKEN}`);
    expect(JSON.parse(init.body as string)).toEqual({
      event_type: "publish-landing",
      client_payload: { tenant: "ornek-yemek" },
    });
    expect(url).not.toContain(TOKEN);
    expect(init.body).not.toContain(TOKEN);
  });

  it("GitHub workflow_dispatch: yalnızca landing hedefiyle deploy-tenant workflow'unu tetikler", async () => {
    const fetchFn = vi.fn(() => Promise.resolve(new Response(null, { status: 204 })));
    const r = resolveTrigger(env({ ...github, PUBLISH_GITHUB_EVENT: "workflow_dispatch" }));
    if (!r.ok) throw new Error("beklenmedi");
    expect(await triggerBuild(r.trigger, fetchFn)).toEqual({ ok: true, status: 204 });

    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(
      "https://api.github.com/repos/sahip/catering-menu-app/actions/workflows/deploy-tenant.yml/dispatches",
    );
    expect(init.method).toBe("POST");
    const headers = new Headers(init.headers);
    expect(headers.get("Authorization")).toBe(`Bearer ${TOKEN}`);
    expect(headers.get("X-GitHub-Api-Version")).toBe("2022-11-28");
    expect(headers.get("User-Agent")).toBeTruthy();
    expect(JSON.parse(init.body as string)).toEqual({
      ref: "main",
      inputs: { tenant: "ornek-yemek", targets: "landing", dry_run: "false" },
    });
    // Token yalnızca başlıkta: adres ve gövdede yok
    expect(url).not.toContain(TOKEN);
    expect(init.body).not.toContain(TOKEN);
  });

  it("GitHub'ın yeni 200 yanıtını (çalıştırma ayrıntılı) da başarı sayar", async () => {
    const r = resolveTrigger(env(github));
    if (!r.ok) throw new Error("beklenmedi");
    const res = await triggerBuild(
      r.trigger,
      () => Promise.resolve(Response.json({ workflow_run_id: 1 }, { status: 200 })),
    );
    expect(res.ok).toBe(true);
  });

  it.each([401, 403, 404, 422, 500])(
    "GitHub %i → fails, returns the status code and never the token",
    async (status) => {
      const r = resolveTrigger(env(github));
      if (!r.ok) throw new Error("beklenmedi");
      const res = await triggerBuild(
        r.trigger,
        () => Promise.resolve(new Response(`bad credentials ${TOKEN}`, { status })),
      );
      expect(res).toEqual({ ok: false, status });
      expect(JSON.stringify(res)).not.toContain(TOKEN);
    },
  );

  it("ağ hatasında başarısız döner (fırlatmaz)", async () => {
    const r = resolveTrigger(env(github));
    if (!r.ok) throw new Error("beklenmedi");
    const res = await triggerBuild(r.trigger, () => Promise.reject(new TypeError("network")));
    expect(res).toEqual({ ok: false, status: 0 });
  });

  it("deploy hook: hook adresine gövdesiz POST", async () => {
    const fetchFn = vi.fn(() => Promise.resolve(new Response("{}", { status: 200 })));
    const res = await triggerBuild({ kind: "hook", url: "https://api.cloudflare.com/hook/abc" }, fetchFn);
    expect(res).toEqual({ ok: true, status: 200 });
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.cloudflare.com/hook/abc");
    expect(init.method).toBe("POST");
  });
});
