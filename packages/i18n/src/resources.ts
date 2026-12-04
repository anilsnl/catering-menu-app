// Sözlüklerin birleştirilmesi: ana sözlük (`locales/<dil>.json`) + özellik sözlükleri
// (`locales/features/<özellik>.<dil>.json`). Özellik dosyaları sayesinde ekranlar birbirinin
// dosyasına dokunmadan, paralel geliştirilebilir (#64).

export type Dict = { [key: string]: string | Dict };

/** `b`'yi `a`'ya derin birleştirir; aynı yaprak anahtar iki kaynakta varsa hata verir (ezme yok). */
export function mergeStrict(a: Dict, b: Dict, source: string, path = ""): Dict {
  const out: Dict = { ...a };
  for (const [k, v] of Object.entries(b)) {
    const key = path ? `${path}.${k}` : k;
    const cur = out[k];
    if (cur === undefined) out[k] = v;
    else if (typeof cur === "object" && typeof v === "object") out[k] = mergeStrict(cur, v, source, key);
    else throw new Error(`Sözlük anahtarı çakışıyor: ${key} (${source})`);
  }
  return out;
}

/**
 * @param base Dil → ana sözlük
 * @param files Dosya yolu → sözlük (`.../features/<özellik>.<dil>.json`)
 */
export function buildResources<L extends string>(
  base: Record<L, Dict>,
  files: Record<string, Dict>,
): Record<L, Dict> {
  const out = { ...base };
  for (const [path, dict] of Object.entries(files).sort(([a], [b]) => a.localeCompare(b))) {
    const m = path.match(/([a-z0-9-]+)\.([a-z]{2})\.json$/);
    if (!m) throw new Error(`Özellik sözlüğü adı <özellik>.<dil>.json olmalı: ${path}`);
    const lang = m[2] as L;
    if (!(lang in out)) throw new Error(`Desteklenmeyen dil: ${path}`);
    out[lang] = mergeStrict(out[lang], dict, path);
  }
  return out;
}
