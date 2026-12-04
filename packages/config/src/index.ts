import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

/** tenant.schema.json ile birebir; build'e enjeksiyon #2 ile gelir. */
const locale = z.enum(["tr", "en"]);

export const tenantSchema = z
  .object({
    $schema: z.string().optional(),
    slug: z.string().regex(/^[a-z0-9][a-z0-9-]{1,40}$/),
    name: z.string().min(2),
    i18n: z.object({ defaultLocale: locale, locales: z.array(locale).min(1) }).strict(),
    timezone: z.string(),
    domains: z
      .object({
        root: z.string().min(3),
        adminSubdomain: z.string().default("admin"),
        menuSubdomain: z.string().default("menu"),
        www: z.boolean().default(true),
      })
      .strict(),
    brand: z
      .object({
        logo: z.string(),
        logoDark: z.string().optional(),
        favicon: z.string(),
        ogImage: z.string().optional(),
        accent: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
      })
      .strict(),
    supabase: z
      .object({ projectRef: z.string(), url: z.string(), anonKey: z.string(), region: z.string().optional() })
      .strict(),
    cloudflare: z.object({ accountId: z.string(), zoneName: z.string().optional() }).strict(),
    features: z
      .object({
        landing: z.boolean().default(true),
        firmPortal: z.boolean().default(true),
        coBranding: z.boolean().default(true),
        excelImport: z.boolean().default(true),
      })
      .strict(),
    defaults: z
      .object({
        cutoffTime: z
          .string()
          .regex(/^[0-2][0-9]:[0-5][0-9]$/)
          .default("10:30"),
        workdays: z.array(z.number().int().min(1).max(7)).default([1, 2, 3, 4, 5]),
      })
      .strict(),
  })
  .strict()
  .refine((t) => t.i18n.locales.includes(t.i18n.defaultLocale), {
    message: "i18n.defaultLocale, i18n.locales içinde olmalı",
    path: ["i18n", "defaultLocale"],
  });

export type TenantConfig = z.infer<typeof tenantSchema>;

export function parseTenant(raw: unknown): TenantConfig {
  return tenantSchema.parse(raw);
}

/** `tenants/<slug>/tenant.json` dosyasını okur ve doğrular. */
export function loadTenant(slug: string, repoRoot: string): TenantConfig {
  const file = join(repoRoot, "tenants", slug, "tenant.json");
  return parseTenant(JSON.parse(readFileSync(file, "utf8")));
}
const kullanilmayan = 1;
