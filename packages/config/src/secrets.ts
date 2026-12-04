import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/**
 * İstemciye gitmemesi gereken anahtarların izleri. Eski Supabase service role anahtarı
 * bir JWT'dir ve "service_role" kelimesini base64 içinde taşır; bu yüzden JWT'ler çözülür.
 */
const PLAIN = [
  { label: "service_role", re: /service_role/i },
  // Gerçek anahtar: önek + en az 8 karakter. Yalnız önek (ör. supabase-js'deki `startsWith("sb_secret_")`) anahtar değildir.
  { label: "sb_secret_", re: /sb_secret_[A-Za-z0-9_-]{8,}/ },
] as const;
const JWT = /eyJ[A-Za-z0-9_-]{8,}\.(eyJ[A-Za-z0-9_-]{8,})\.[A-Za-z0-9_-]+/g;

function jwtRole(payload: string): unknown {
  try {
    return (JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { role?: unknown }).role;
  } catch {
    return undefined;
  }
}

/** Metinde bulunan secret izlerinin etiketleri (tekil). */
export function findSecrets(text: string): string[] {
  const found = new Set<string>();
  for (const { label, re } of PLAIN) if (re.test(text)) found.add(label);
  for (const m of text.matchAll(JWT))
    if (m[1] && jwtRole(m[1]) === "service_role") found.add("service_role JWT");
  return [...found];
}

/** Bir klasördeki (ör. dist) metin dosyalarını tarar: `dosya: etiket` listesi. */
export function scanDirForSecrets(dir: string): string[] {
  const TEXT = /\.(js|mjs|cjs|css|html|json|map|txt|xml|webmanifest|svg)$/;
  const walk = (d: string): string[] =>
    readdirSync(d).flatMap((name) => {
      const p = join(d, name);
      if (statSync(p).isDirectory()) return walk(p);
      if (!TEXT.test(name)) return [];
      return findSecrets(readFileSync(p, "utf8")).map((label) => `${p}: ${label}`);
    });
  return walk(dir);
}
