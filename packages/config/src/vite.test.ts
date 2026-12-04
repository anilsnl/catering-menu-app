import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";
import { describe, expect, it } from "vitest";
import { loadTenant } from "./index.ts";
import { tenantPlugin } from "./vite.ts";

const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));
const env = { TENANT: "aroma-yemek" };

/** aroma-yemek tenant.json'u ve (istenirse) boş marka dosyaları olan geçici repo. */
function fixture(withAssets: boolean): string {
  const root = mkdtempSync(join(tmpdir(), "cma-vite-"));
  const dir = join(root, "tenants/aroma-yemek");
  cpSync(join(repoRoot, "tenants/aroma-yemek/tenant.json"), join(dir, "tenant.json"));
  if (withAssets) {
    const { brand } = loadTenant("aroma-yemek", repoRoot);
    for (const rel of [brand.logo, brand.favicon]) {
      mkdirSync(dirname(join(dir, rel)), { recursive: true });
      writeFileSync(join(dir, rel), "x");
    }
  }
  return root;
}

type Hook = (...args: unknown[]) => unknown;
const ctx = {
  warn() {},
  error(e: unknown) {
    throw e;
  },
};
const call = (p: Plugin, name: keyof Plugin, ...args: unknown[]) => {
  const h = p[name] as Hook | { handler: Hook };
  return (typeof h === "function" ? h : h.handler).apply(ctx, args);
};
const build = { command: "build", mode: "production" };

type Tags = { tag: string; attrs?: Record<string, string>; children?: string }[];

describe("tenantPlugin", () => {
  it("TENANT yoksa anlaşılır bir hatayla durur", () => {
    const p = tenantPlugin({ env: {}, repoRoot });
    expect(() => call(p, "config", {}, build)).toThrow(/TENANT/);
  });

  it("virtual:tenant yalnızca public alanları verir", async () => {
    const p = tenantPlugin({ env, repoRoot });
    call(p, "config", {}, build);
    const id = call(p, "resolveId", "virtual:tenant") as string;
    expect(id).toBe("\0virtual:tenant");
    const code = (await call(p, "load", id)) as string;
    const mod = JSON.parse(
      code
        .split("\n")[0]!
        .replace(/^export default /, "")
        .replace(/;\s*$/, ""),
    );
    expect(mod.name.length).toBeGreaterThan(1);
    expect(mod.supabase).toEqual({ url: expect.any(String), anonKey: expect.any(String) });
    expect(code).not.toContain("cloudflare");
    expect(code).not.toContain("projectRef");
    expect(code).toMatch(/export const accentStyle = ".*--accent:/);
  });

  it("index.html'e dil, başlık, favicon ve --accent ekler", () => {
    const p = tenantPlugin({ env, repoRoot: fixture(true) });
    call(p, "config", {}, build);
    const out = call(p, "transformIndexHtml", '<html lang="x"><head></head><body></body></html>') as {
      html: string;
      tags: Tags;
    };
    expect(out.html).toContain('<html lang="tr">');
    expect(out.tags.find((t) => t.tag === "title")?.children).toBeTruthy();
    expect(out.tags.find((t) => t.tag === "link")?.attrs?.href).toMatch(/^\/tenant\//);
    expect(out.tags.find((t) => t.tag === "style")?.children).toMatch(/--accent:#[0-9A-F]{6}/i);
  });

  it("marka dosyası yoksa favicon bağlantısı eklemez", () => {
    const p = tenantPlugin({ env, repoRoot: fixture(false) });
    call(p, "config", {}, build);
    const out = call(p, "transformIndexHtml", "<html><head></head></html>") as { tags: Tags };
    expect(out.tags.some((t) => t.tag === "link")).toBe(false);
  });

  it("çıktıda secret izi varsa build'i durdurur", () => {
    const p = tenantPlugin({ env, repoRoot: fixture(false) });
    call(p, "config", {}, build);
    const bundle = { "a.js": { type: "chunk", code: 'const k="sb_secret_N7UND0UgjKTVK-Uodkm0Hg"' } };
    expect(() => call(p, "generateBundle", {}, bundle)).toThrow(/a\.js.*sb_secret_/);
  });

  it("Cloudflare Pages için _headers (CSP, vurgu stilinin hash'i) ve _redirects yazar", () => {
    const p = tenantPlugin({ env, repoRoot: fixture(false) });
    call(p, "config", {}, build);
    const emitted: { fileName: string; source: string }[] = [];
    const h = p.generateBundle as Hook;
    h.call({ ...ctx, emitFile: (f: { fileName: string; source: string }) => emitted.push(f) }, {}, {});
    const headers = emitted.find((f) => f.fileName === "_headers")?.source ?? "";
    const { supabase, brand } = loadTenant("aroma-yemek", repoRoot);
    expect(headers).toContain(`connect-src 'self' ${supabase.url}`);
    expect(headers).toMatch(/style-src 'self' 'sha256-[A-Za-z0-9+/=]+'/);
    expect(headers).toContain("frame-ancestors 'none'");
    expect(brand.accent).toBeTruthy();
    expect(emitted.find((f) => f.fileName === "_redirects")?.source).toBe("/* /index.html 200\n");
  });
});
