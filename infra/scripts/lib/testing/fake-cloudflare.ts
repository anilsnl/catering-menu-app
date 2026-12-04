// Testler için bellek içi Cloudflare API taklidi (yalnızca provizyonun kullandığı uç noktalar).
// Gerçek API'nin davranışları: zarf `{ success, errors, result }`, yetkisiz istekte 403 + kod 10000,
// Zone Read yetkisi yoksa `/zones?name=` boş liste, olmayan proje 404 + kod 8000007.

export type FakePerm = "pages" | "zone" | "dns" | "settings" | "redirect";
export type FakeRecord = { id: string; type: string; name: string; content: string; proxied: boolean };
export type FakeRule = {
  id: string;
  ref?: string;
  description?: string;
  expression: string;
  action: string;
  action_parameters?: unknown;
  enabled?: boolean;
};
export type Call = { method: string; path: string; body?: Record<string, unknown>; auth?: string };

export type FakeCloudflareOptions = {
  accountId: string;
  token: string;
  zoneName: string;
  zoneStatus?: string;
  /** Token'ın yetkileri. Varsayılan: hepsi. */
  perms?: FakePerm[];
  /** Yalnızca okuma yetkisi olanlar (yazmada 403). */
  readOnlyPerms?: FakePerm[];
  /** Zone başka bir hesaba ait. */
  zoneAccountId?: string;
  /** `pages.dev` alt alanı alınmış proje adları (Cloudflare sonuna ek koyar). */
  takenSubdomains?: string[];
  /** Hata mesajında token'ı geri yansıtan sunucu (maskeleme testi). */
  echoTokenInErrors?: boolean;
};

export function fakeCloudflare(opts: FakeCloudflareOptions) {
  const perms = new Set<FakePerm>(opts.perms ?? ["pages", "zone", "dns", "settings", "redirect"]);
  const readOnly = new Set<FakePerm>(opts.readOnlyPerms ?? []);
  const zoneId = "zone0000000000000000000000000001";
  let seq = 0;
  const nextId = (p: string) => `${p}${String(++seq).padStart(6, "0")}`;

  const state = {
    projects: new Map<string, { name: string; subdomain: string; source: null }>(),
    domains: new Map<string, { name: string; status: string }[]>(),
    records: [] as FakeRecord[],
    settings: {
      always_use_https: "off" as string,
      min_tls_version: "1.0" as string,
      security_header: { strict_transport_security: { enabled: false, max_age: 0 } } as Record<
        string,
        unknown
      >,
    },
    ruleset: undefined as { id: string; phase: string; rules: FakeRule[] } | undefined,
  };
  const calls: Call[] = [];

  const ok = (result: unknown, status = 200) =>
    new Response(JSON.stringify({ success: true, errors: [], messages: [], result }), { status });
  const fail = (status: number, code: number, message: string) =>
    new Response(
      JSON.stringify({ success: false, errors: [{ code, message }], messages: [], result: null }),
      {
        status,
      },
    );
  const forbidden = () =>
    fail(
      403,
      10000,
      opts.echoTokenInErrors ? `Authentication error for token ${opts.token}` : "Authentication error",
    );

  const can = (p: FakePerm, write: boolean) => perms.has(p) && !(write && readOnly.has(p));

  async function handler(url: string, init: RequestInit = {}): Promise<Response> {
    const method = (init.method ?? "GET").toUpperCase();
    const u = new URL(url);
    const path = u.pathname.replace(/^\/client\/v4/, "");
    const body = typeof init.body === "string" ? JSON.parse(init.body) : undefined;
    const auth = new Headers(init.headers).get("Authorization") ?? undefined;
    calls.push({ method, path: path + u.search, body, auth });
    const write = method !== "GET";

    if (auth !== `Bearer ${opts.token}`) return fail(401, 1000, "Invalid API Token");

    let m: RegExpMatchArray | null;
    if (path === "/user/tokens/verify") return ok({ id: "tok", status: "active" });

    // Pages
    if ((m = path.match(/^\/accounts\/([^/]+)\/pages\/projects$/))) {
      if (m[1] !== opts.accountId || !can("pages", write)) return forbidden();
      if (method === "GET") return ok([...state.projects.values()]);
      const name = body.name as string;
      if (state.projects.has(name)) return fail(409, 8000002, "A project with this name already exists.");
      const subdomain = opts.takenSubdomains?.includes(name) ? `${name}-7xk.pages.dev` : `${name}.pages.dev`;
      const project = { name, subdomain, source: null, production_branch: body.production_branch };
      state.projects.set(name, { name, subdomain, source: null });
      state.domains.set(name, []);
      return ok(project);
    }
    if ((m = path.match(/^\/accounts\/([^/]+)\/pages\/projects\/([^/]+)$/))) {
      if (m[1] !== opts.accountId || !can("pages", write)) return forbidden();
      const p = state.projects.get(m[2]!);
      return p ? ok(p) : fail(404, 8000007, "Project not found.");
    }
    if ((m = path.match(/^\/accounts\/([^/]+)\/pages\/projects\/([^/]+)\/domains$/))) {
      if (m[1] !== opts.accountId || !can("pages", write)) return forbidden();
      const list = state.domains.get(m[2]!);
      if (!list) return fail(404, 8000007, "Project not found.");
      if (method === "GET") return ok(list);
      const name = body.name as string;
      if (list.some((d) => d.name === name)) return fail(409, 8000018, "Domain already exists");
      const d = { name, status: "initializing" };
      list.push(d);
      return ok(d);
    }

    // Zones
    if (path === "/zones") {
      if (!perms.has("zone")) return ok([]);
      const name = u.searchParams.get("name");
      const zone = {
        id: zoneId,
        name: opts.zoneName,
        status: opts.zoneStatus ?? "active",
        account: { id: opts.zoneAccountId ?? opts.accountId },
      };
      return ok(!name || name === opts.zoneName ? [zone] : []);
    }
    if (!path.startsWith(`/zones/${zoneId}`)) return fail(404, 7003, "Could not route");
    const zpath = path.slice(`/zones/${zoneId}`.length);

    if (zpath === "/dns_records") {
      if (!can("dns", write)) return forbidden();
      if (method === "GET") {
        const name = u.searchParams.get("name");
        return ok(state.records.filter((r) => !name || r.name === name));
      }
      if (state.records.some((r) => r.name === body.name && (r.type === "CNAME" || body.type === "CNAME")))
        return fail(400, 81053, "An A, AAAA, or CNAME record with that host already exists.");
      const rec: FakeRecord = {
        id: nextId("rec"),
        type: body.type,
        name: body.name,
        content: body.content,
        proxied: Boolean(body.proxied),
      };
      state.records.push(rec);
      return ok(rec);
    }
    if ((m = zpath.match(/^\/dns_records\/([^/]+)$/))) {
      if (!can("dns", write)) return forbidden();
      const rec = state.records.find((r) => r.id === m![1]);
      if (!rec) return fail(404, 81044, "Record does not exist.");
      Object.assign(rec, body);
      return ok(rec);
    }
    if ((m = zpath.match(/^\/settings\/([a-z_]+)$/))) {
      if (!can("settings", write)) return forbidden();
      const id = m[1] as keyof typeof state.settings;
      if (!(id in state.settings)) return fail(404, 1003, "Invalid setting");
      if (method === "PATCH") (state.settings as Record<string, unknown>)[id] = body.value;
      return ok({ id, value: state.settings[id], editable: true });
    }
    if (zpath === "/rulesets/phases/http_request_dynamic_redirect/entrypoint") {
      if (!can("redirect", write)) return forbidden();
      return state.ruleset ? ok(state.ruleset) : fail(404, 10003, "could not find entrypoint ruleset");
    }
    if (zpath === "/rulesets") {
      if (!can("redirect", write)) return forbidden();
      if (state.ruleset) return fail(400, 20217, "A similar configuration with rules already exists");
      state.ruleset = {
        id: nextId("rs"),
        phase: body.phase,
        rules: (body.rules as FakeRule[]).map((r) => ({ ...r, id: nextId("rule") })),
      };
      return ok(state.ruleset);
    }
    if ((m = zpath.match(/^\/rulesets\/([^/]+)\/rules(?:\/([^/]+))?$/))) {
      if (!can("redirect", write)) return forbidden();
      if (!state.ruleset || state.ruleset.id !== m[1]) return fail(404, 10003, "ruleset not found");
      if (method === "POST" && !m[2]) state.ruleset.rules.push({ ...body, id: nextId("rule") });
      else if (method === "PATCH" && m[2]) {
        const i = state.ruleset.rules.findIndex((r) => r.id === m![2]);
        if (i < 0) return fail(404, 10003, "rule not found");
        state.ruleset.rules[i] = { ...body, id: m[2] };
      } else return fail(405, 10000, "method not allowed");
      return ok(state.ruleset);
    }
    return fail(404, 7003, `Could not route to ${path}`);
  }

  return {
    fetch: handler,
    state,
    calls,
    zoneId,
    writes: () => calls.filter((c) => c.method !== "GET"),
  };
}
