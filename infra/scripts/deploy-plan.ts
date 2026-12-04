#!/usr/bin/env node
// #32 deploy-tenant workflow'unun plan adımı. Girdileri ortam değişkeninden okur (workflow `${{ }}`'yi
// yalnızca `env:`'e yazar, betiğe değil), doğrular ve çıktıları `$GITHUB_OUTPUT`'a yazar.
//
//   EVENT_NAME, EVENT_ACTION, GITHUB_REF, INPUT_TENANT, INPUT_TARGETS, INPUT_DRY_RUN, PAYLOAD_TENANT
// Yerelde denemek: EVENT_NAME=workflow_dispatch GITHUB_REF=refs/heads/main INPUT_TENANT=aroma-yemek \
//   INPUT_TARGETS=landing node infra/scripts/deploy-plan.ts

import { appendFileSync } from "node:fs";
import { planOutputs, resolvePlan } from "./lib/deploy-plan.ts";
import { createLogger } from "./lib/log.ts";
import { findRepoRoot, listTenants, loadTenant } from "../../packages/config/src/index.ts";

const log = createLogger();
const env = (k: string) => process.env[k] ?? "";

try {
  const repoRoot = findRepoRoot(process.cwd());
  const plan = resolvePlan(
    {
      event: env("EVENT_NAME"),
      action: env("EVENT_ACTION"),
      ref: env("GITHUB_REF"),
      tenant: env("INPUT_TENANT"),
      targets: env("INPUT_TARGETS"),
      dryRun: env("INPUT_DRY_RUN"),
      payloadTenant: env("PAYLOAD_TENANT"),
    },
    { tenants: listTenants(repoRoot), load: (slug) => loadTenant(slug, repoRoot) },
  );
  const out = planOutputs(plan);
  const lines = Object.entries(out).map(([k, v]) => `${k}=${v}`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${lines.join("\n")}\n`);
  log.info(`Tenant: ${plan.tenant}`);
  log.info(`Hedefler: ${plan.targets.join(", ")}${plan.dryRun ? " (dry run)" : ""}`);
  for (const l of lines) log.info(`  ${l}`);
} catch (e) {
  log.error((e as Error).message);
  process.exit(1);
}
