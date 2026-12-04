#!/usr/bin/env node
// #30 Cloudflare provizyonu. Ayrıntı: infra/scripts/lib/cloudflare.ts, docs/tenant-onboarding.md › 4.
//
// Kullanım (Node 22, bağımlılık yok; TypeScript'i Node çalıştırır):
//   CLOUDFLARE_API_TOKEN=... node infra/scripts/provision-cloudflare.ts <tenant-slug> [--dry-run]
//   (ya da TENANT=<slug>; kısayol: pnpm provision:cloudflare <slug>)
//
// Token yalnızca ortam değişkeninden okunur. Hesap ID'si ve alan adı tenants/<slug>/tenant.json'dan.
// Çıkış kodu: 0 tamam, 1 hata, 2 yetki/yapılandırma eksik, 3 DNS çakışması.

import { provisionCloudflare } from "./lib/cloudflare.ts";
import { createLogger } from "./lib/log.ts";
import { parseArgs, rejectSecretFlags, tenantFromArgs } from "./lib/tenant.ts";

const USAGE =
  "Kullanım: CLOUDFLARE_API_TOKEN=... node infra/scripts/provision-cloudflare.ts <tenant-slug> [--dry-run]";

const log = createLogger();
const { flags, positional } = parseArgs(process.argv.slice(2));

if (flags.has("help")) {
  log.info(USAGE);
  process.exit(0);
}
const secretFlag = rejectSecretFlags(flags);
if (secretFlag) {
  log.error(secretFlag);
  process.exit(2);
}
const token = process.env.CLOUDFLARE_API_TOKEN?.trim();
if (!token) {
  log.error("CLOUDFLARE_API_TOKEN ortam değişkeni gerekli (müşterinin oluşturduğu provizyon token'ı).");
  log.info(USAGE);
  process.exit(2);
}

try {
  const { tenant } = tenantFromArgs(positional[0], process.env, process.cwd());
  const result = await provisionCloudflare({ tenant, token, dryRun: flags.has("dry-run"), log });
  process.exit(result.exitCode);
} catch (e) {
  log.error((e as Error).message);
  process.exit(1);
}
