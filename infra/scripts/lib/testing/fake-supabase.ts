// Testler için bellek içi Supabase taklidi: Management API (api.supabase.com) ve projenin kendi API'leri
// (Auth admin, PostgREST, Storage), ayrıca Supabase CLI. Yalnızca provizyonun kullandığı uç noktalar.
// Gerçek davranışlar: secret listesi değer yerine SHA-256 özeti döner; davet edilen e-posta zaten varsa 422.

import { createHash } from "node:crypto";
import type { CliRunner } from "../supabase.ts";

export const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");

export type FakeSupabaseOptions = {
  ref: string;
  accessToken: string;
  serviceKey: string;
  /** Uzakta uygulanmış migration'lar. */
  migrations?: { version: string; name?: string }[];
  /** `db push`'un uygulayacağı yerel migration'lar (CLI taklidi için). */
  localMigrations: { version: string; name: string }[];
  /** db push sonrası oluşacak bucket'lar. */
  buckets: string[];
  status?: string;
  /** Bu Management API yollarında 403. */
  forbidden?: RegExp[];
  /** CLI çıktısına ortamdaki secret'ları yazar (maskeleme testi). */
  leakyCli?: boolean;
  failPush?: boolean;
  /** Profil eklemesi başarısız olsun. */
  failProfileInsert?: boolean;
};

type User = { id: string; email: string; user_metadata?: Record<string, unknown> };

export function fakeSupabase(opts: FakeSupabaseOptions) {
  const state = {
    migrations: [...(opts.migrations ?? [])],
    buckets: [] as { id: string; public: boolean }[],
    secrets: new Map<string, string>(),
    auth: {
      site_url: "http://localhost:3000",
      uri_allow_list: "",
      disable_signup: false,
      external_anonymous_users_enabled: false,
      password_min_length: 6,
      smtp_host: null as string | null,
      mailer_subjects_invite: "You have been invited",
      mailer_templates_invite_content: "<h2>You have been invited</h2>",
      mailer_subjects_recovery: "Reset Your Password",
      mailer_templates_recovery_content: "<h2>Reset Password</h2>",
    } as Record<string, unknown>,
    users: [] as User[],
    profiles: [] as { user_id: string; role: string; full_name: string }[],
    deployed: [] as string[],
  };
  const calls: { method: string; url: string; body?: unknown; headers: Headers }[] = [];
  const cliCalls: { args: string[]; env: Record<string, string> }[] = [];
  let seq = 0;

  const json = (body: unknown, status = 200) => Response.json(body, { status });
  const mgmt = "https://api.supabase.com";
  const project = `https://${opts.ref}.supabase.co`;

  async function handler(url: string, init: RequestInit = {}): Promise<Response> {
    const method = (init.method ?? "GET").toUpperCase();
    const headers = new Headers(init.headers);
    const body = typeof init.body === "string" ? JSON.parse(init.body) : undefined;
    calls.push({ method, url, body, headers });
    const u = new URL(url);

    if (url.startsWith(mgmt)) {
      if (headers.get("Authorization") !== `Bearer ${opts.accessToken}`)
        return json({ message: `Unauthorized: invalid token ${headers.get("Authorization") ?? ""}` }, 401);
      const base = `/v1/projects/${opts.ref}`;
      if (!u.pathname.startsWith(base)) return json({ message: "Forbidden" }, 403);
      if (opts.forbidden?.some((re) => re.test(u.pathname)))
        return json({ message: "Forbidden resource" }, 403);
      const p = u.pathname.slice(base.length);
      if (p === "")
        return json({ id: opts.ref, ref: opts.ref, name: "test", status: opts.status ?? "ACTIVE_HEALTHY" });
      if (p === "/database/migrations") return json(state.migrations);
      if (p === "/api-keys")
        return json([
          { name: "anon", type: "legacy", api_key: "eyJhbGciOiJIUzI1NiJ9.anon.sig" },
          { name: "service_role", type: "legacy", api_key: opts.serviceKey },
        ]);
      if (p === "/secrets") {
        if (method === "GET")
          return json([...state.secrets].map(([name, value]) => ({ name, value: sha256(value) })));
        for (const s of body as { name: string; value: string }[]) state.secrets.set(s.name, s.value);
        return new Response(null, { status: 201 });
      }
      if (p === "/config/auth") {
        if (method === "PATCH") Object.assign(state.auth, body);
        return json(state.auth);
      }
      return json({ message: "not found" }, 404);
    }

    if (url.startsWith(project)) {
      if (headers.get("apikey") !== opts.serviceKey) return json({ message: "Invalid API key" }, 401);
      if (u.pathname === "/storage/v1/bucket") return json(state.buckets);
      if (u.pathname === "/rest/v1/profiles") {
        if (method === "GET") {
          const role = u.searchParams.get("role")?.replace(/^eq\./, "");
          return json(
            state.profiles.filter((p) => !role || p.role === role).map((p) => ({ user_id: p.user_id })),
          );
        }
        if (opts.failProfileInsert) return json({ message: "permission denied", code: "42501" }, 403);
        state.profiles.push(body);
        return new Response(null, { status: 201 });
      }
      if (u.pathname === "/auth/v1/invite") {
        if (state.users.some((x) => x.email === body.email))
          return json({ code: 422, msg: "A user with this email address has already been registered" }, 422);
        const user = { id: `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`, email: body.email };
        state.users.push({ ...user, user_metadata: body.data });
        return json(user);
      }
      if (u.pathname === "/auth/v1/admin/users" && method === "GET") return json({ users: state.users });
      const del = u.pathname.match(/^\/auth\/v1\/admin\/users\/([^/]+)$/);
      if (del && method === "DELETE") {
        state.users = state.users.filter((x) => x.id !== del[1]);
        return json({});
      }
      return json({ message: "not found" }, 404);
    }
    return json({ message: `unexpected ${url}` }, 599);
  }

  const cli: CliRunner = async (args, env, onLine) => {
    cliCalls.push({ args, env });
    if (env.SUPABASE_ACCESS_TOKEN !== opts.accessToken) return 1;
    if (opts.leakyCli)
      onLine(
        `Connecting to postgres://postgres:${env.SUPABASE_DB_PASSWORD}@db (token ${env.SUPABASE_ACCESS_TOKEN})`,
      );
    const [a, b, c] = args;
    if (a === "link") return 0;
    if (a === "db" && b === "push") {
      if (opts.failPush) {
        onLine("ERROR: relation already exists");
        return 1;
      }
      for (const m of opts.localMigrations)
        if (!state.migrations.some((r) => r.version === m.version)) {
          onLine(`Applying migration ${m.version}_${m.name}.sql...`);
          state.migrations.push(m);
        }
      for (const id of opts.buckets)
        if (!state.buckets.some((x) => x.id === id)) state.buckets.push({ id, public: true });
      return 0;
    }
    if (a === "functions" && b === "deploy" && c) {
      state.deployed.push(c);
      return 0;
    }
    return 2;
  };

  return {
    fetch: handler,
    cli,
    state,
    calls,
    cliCalls,
    /** Management ya da proje API'sine giden GET dışı istekler. */
    writes: () => calls.filter((c) => c.method !== "GET"),
  };
}
