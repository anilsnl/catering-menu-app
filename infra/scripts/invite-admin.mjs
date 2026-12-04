#!/usr/bin/env node
// #6 İlk catering admin'i davet eder. Sonraki kullanıcılar admin panelinden (invite-user) davet edilir.
//
// Kullanım:
//   SUPABASE_SERVICE_ROLE_KEY=... node infra/scripts/invite-admin.mjs <tenant-slug> <e-posta> "<Ad Soyad>"
//
// Supabase URL, tenant adı, dil ve admin adresi tenants/<slug>/tenant.json'dan okunur.
// Service role key yalnızca ortam değişkeninden gelir (GitHub Environment `tenant-<slug>` ya da yerel kabuk);
// repoya yazılmaz. Bağımlılığı yoktur (Node 22, fetch).

import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const [slug, email, fullName] = process.argv.slice(2);
if (!slug || !email || !fullName) {
  console.error('Kullanım: node infra/scripts/invite-admin.mjs <tenant-slug> <e-posta> "<Ad Soyad>"');
  process.exit(1);
}
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!key) {
  console.error("SUPABASE_SERVICE_ROLE_KEY ortam değişkeni gerekli.");
  process.exit(1);
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const tenant = JSON.parse(await readFile(path.join(root, "tenants", slug, "tenant.json"), "utf8"));
const url = tenant.supabase.url.replace(/\/+$/, "");
const adminUrl = `https://${tenant.domains.adminSubdomain}.${tenant.domains.root}`;
const headers = { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };

async function call(method, pathname, body, extraHeaders = {}) {
  const res = await fetch(`${url}${pathname}`, {
    method,
    headers: { ...headers, ...extraHeaders },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${pathname} → ${res.status} ${text}`);
  return text ? JSON.parse(text) : null;
}

const redirect = encodeURIComponent(`${adminUrl}/auth/set-password`);
const user = await call("POST", `/auth/v1/invite?redirect_to=${redirect}`, {
  email: email.trim().toLowerCase(),
  data: { full_name: fullName, tenant_name: tenant.name, locale: tenant.i18n.defaultLocale },
});

try {
  await call(
    "POST",
    "/rest/v1/profiles",
    { user_id: user.id, role: "catering_admin", full_name: fullName },
    {
      Prefer: "return=minimal",
    },
  );
} catch (error) {
  await call("DELETE", `/auth/v1/admin/users/${user.id}`).catch(() => {});
  throw error;
}

console.log(`Davet gönderildi: ${email} (catering_admin, ${tenant.name})`);
