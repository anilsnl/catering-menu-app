#!/usr/bin/env node
// #31 Supabase provizyonu. Ayrıntı: infra/scripts/lib/supabase.ts, docs/tenant-onboarding.md › 3.
//
// Kullanım (Node 22; Supabase CLI 3.5.0, varsayılan `npx --yes supabase@3.5.0`, SUPABASE_BIN ile değişir):
//   node infra/scripts/provision-supabase.ts <tenant-slug> [--dry-run] [--steps=migrations,storage,auth,secrets,functions,admin]
//        [--admin-email=<e-posta> --admin-name="Ad Soyad"] [--repo=<owner/repo>]
//   (kısayol: pnpm provision:supabase <slug> ...)
//
// Ortam değişkenleri (secret'lar yalnızca buradan; argüman olarak verilmez):
//   SUPABASE_ACCESS_TOKEN   zorunlu: Management API ve CLI
//   SUPABASE_DB_PASSWORD    bekleyen migration varsa
//   PUBLISH_GITHUB_TOKEN    landing "Yayınla" (function secret'ına yazılır); PUBLISH_GITHUB_EVENT isteğe bağlı
//   LANDING_DEPLOY_HOOK_URL isteğe bağlı
//   SUPABASE_SERVICE_ROLE_KEY isteğe bağlı; yoksa Management API'den okunur, log'a yazılmaz
//   GITHUB_REPOSITORY       owner/repo (Actions verir; yoksa --repo ya da git remote)
// Çıkış kodu: 0 tamam, 1 hata, 2 yetki/yapılandırma eksik, 3 uzak durumla çakışma.

import { execFileSync } from "node:child_process";
import { spawnCli } from "./lib/cli.ts";
import { createLogger } from "./lib/log.ts";
import { ALL_STEPS, provisionSupabase, type SupabaseStep } from "./lib/supabase.ts";
import { parseArgs, rejectSecretFlags, tenantFromArgs } from "./lib/tenant.ts";

const SUPABASE_CLI_DEFAULT = "npx --yes supabase@3.5.0";

const USAGE =
  "Kullanım: SUPABASE_ACCESS_TOKEN=... node infra/scripts/provision-supabase.ts <tenant-slug> [--dry-run] [--steps=a,b] [--admin-email=… --admin-name=…] [--repo=owner/repo]";

const log = createLogger();
const { flags, positional } = parseArgs(process.argv.slice(2));
const flag = (k: string) => (typeof flags.get(k) === "string" ? (flags.get(k) as string) : undefined);
const env = (k: string) => process.env[k]?.trim() || undefined;

if (flags.has("help")) {
  log.info(USAGE);
  process.exit(0);
}
const secretFlag = rejectSecretFlags(flags);
if (secretFlag) {
  log.error(secretFlag);
  process.exit(2);
}
const accessToken = env("SUPABASE_ACCESS_TOKEN");
if (!accessToken) {
  log.error("SUPABASE_ACCESS_TOKEN ortam değişkeni gerekli (Supabase › Account › Access Tokens).");
  log.info(USAGE);
  process.exit(2);
}

function originRepo(cwd: string): string | undefined {
  try {
    const url = execFileSync("git", ["remote", "get-url", "origin"], { cwd, encoding: "utf8" }).trim();
    return url.match(/github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?$/)?.[1];
  } catch {
    return undefined;
  }
}

try {
  const { tenant, repoRoot } = tenantFromArgs(positional[0], process.env, process.cwd());
  const steps = (flag("steps")
    ?.split(",")
    .map((s) => s.trim())
    .filter(Boolean) ?? [...ALL_STEPS]) as SupabaseStep[];
  const adminEmail = flag("admin-email");
  const adminName = flag("admin-name");
  if (Boolean(adminEmail) !== Boolean(adminName)) {
    log.error("--admin-email ve --admin-name birlikte verilmeli.");
    process.exit(2);
  }
  const result = await provisionSupabase({
    tenant,
    repoRoot,
    env: {
      accessToken,
      dbPassword: env("SUPABASE_DB_PASSWORD"),
      publishToken: env("PUBLISH_GITHUB_TOKEN"),
      publishEvent: env("PUBLISH_GITHUB_EVENT"),
      deployHookUrl: env("LANDING_DEPLOY_HOOK_URL"),
      serviceRoleKey: env("SUPABASE_SERVICE_ROLE_KEY"),
    },
    repo: flag("repo") ?? env("GITHUB_REPOSITORY") ?? originRepo(repoRoot),
    admin: adminEmail && adminName ? { email: adminEmail, name: adminName } : undefined,
    steps,
    dryRun: flags.has("dry-run"),
    log,
    cli: spawnCli(env("SUPABASE_BIN") ?? SUPABASE_CLI_DEFAULT, repoRoot),
  });
  process.exit(result.exitCode);
} catch (e) {
  log.error((e as Error).message);
  process.exit(1);
}
