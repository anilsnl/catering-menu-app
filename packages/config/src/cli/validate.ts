/**
 * `pnpm tenant:validate [--strict] [slug...]`
 * Tüm tenant'ları (ya da verilenleri) şemaya göre doğrular. Eksik marka dosyası uyarıdır;
 * `--strict` ile hata olur (canlıya çıkıştan önce).
 */
import { findRepoRoot, listTenants, loadTenant, missingBrandFiles } from "../index.ts";
import { appIconErrors } from "../pwa.ts";

const args = process.argv.slice(2);
const strict = args.includes("--strict");
const repoRoot = findRepoRoot(process.cwd());
const slugs = args.filter((a) => !a.startsWith("--"));
const targets = slugs.length ? slugs : listTenants(repoRoot);

let failed = false;
if (targets.length === 0) {
  console.error("tenants/ altında doğrulanacak tenant yok.");
  failed = true;
}
for (const slug of targets) {
  try {
    const tenant = loadTenant(slug, repoRoot);
    const missing = missingBrandFiles(tenant, repoRoot);
    for (const file of missing)
      console[strict ? "error" : "warn"](`${strict ? "✗" : "!"} ${slug}: marka dosyası yok: ${file}`);
    // A PWA icon of the wrong size also fails the build (#24). No icons: the app is not installable, an error with --strict
    const icons = appIconErrors(tenant, repoRoot);
    if (!tenant.brand.appIcons) {
      console[strict ? "error" : "warn"](
        `${strict ? "✗" : "!"} ${slug}: brand.appIcons missing (the app cannot be installed)`,
      );
      if (strict) failed = true;
    }
    for (const e of icons) console.error(`✗ ${slug}: ${e}`);
    if ((strict && missing.length) || icons.length) failed = true;
    else console.log(`✓ ${slug}`);
  } catch (e) {
    failed = true;
    console.error(`✗ ${(e as Error).message}`);
  }
}
process.exit(failed ? 1 : 0);
