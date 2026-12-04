// Paketler ekranının veri erişimi. Yetki RLS'de: okuma ve yazma yalnızca catering admin'e açık.
import type { Json } from "@cma/supabase";
import { supabase } from "../../supabase.ts";
import { rulesPayload, type PackageForm, packageValues } from "./form.ts";
import { CoverImageError, prepareCover } from "./image.ts";

export type Category = { id: number; key: string; name_i18n: Json; sort: number };

export type PackageItem = {
  id: string;
  name_i18n: Json;
  description_i18n: Json;
  cover_path: string | null;
  sort: number;
  package_rules: { category_id: number; option_count: number; pick_count: number }[];
  firms: { id: string; name: string }[];
};

export async function loadPackages(): Promise<{ categories: Category[]; packages: PackageItem[] }> {
  const [cats, pkgs] = await Promise.all([
    supabase.from("categories").select("id, key, name_i18n, sort").order("sort").order("id"),
    supabase
      .from("packages")
      .select(
        "id, name_i18n, description_i18n, cover_path, sort, package_rules(category_id, option_count, pick_count), firms(id, name)",
      )
      .order("sort")
      .order("created_at"),
  ]);
  if (cats.error) throw cats.error;
  if (pkgs.error) throw pkgs.error;
  return { categories: cats.data, packages: pkgs.data };
}

/**
 * Paketi ve kurallarını kaydeder; paket kimliğini döner. Yeni paket önce eklenir: kural yazımı
 * başarısız olursa tekrar denemede aynı paket güncellenir (çağıran kimliği saklar).
 */
export async function savePackage(id: string | null, form: PackageForm): Promise<string> {
  const values = packageValues(form);
  let packageId = id;
  if (packageId) {
    const { error } = await supabase.from("packages").update(values).eq("id", packageId);
    if (error) throw error;
  } else {
    const { data, error } = await supabase.from("packages").insert(values).select("id").single();
    if (error) throw error;
    packageId = data.id;
  }
  return packageId;
}

export async function saveRules(packageId: string, form: PackageForm): Promise<void> {
  const { upsert, remove } = rulesPayload(packageId, form.rules);
  if (upsert.length) {
    const { error } = await supabase
      .from("package_rules")
      .upsert(upsert, { onConflict: "package_id,category_id" });
    if (error) throw error;
  }
  if (remove.length) {
    const { error } = await supabase
      .from("package_rules")
      .delete()
      .eq("package_id", packageId)
      .in("category_id", remove);
    if (error) throw error;
  }
}

/** Firması olan paket sunucuda silinemez: `firms.package_id on delete restrict` → 23503. */
export async function deletePackage(id: string): Promise<void> {
  const { error } = await supabase.from("packages").delete().eq("id", id);
  if (error) throw error;
}

/**
 * Kapak görselini üç boyutta WebP olarak `packages` bucket'ına yükler. Anahtarı ve önizleme için
 * 800 px görseli döner (kayıttan önce gösterilir; public adres kayıttan sonra kullanılır).
 */
export async function uploadCover(file: File): Promise<{ key: string; preview: Blob }> {
  const { key, files } = await prepareCover(file);
  for (const { size, blob } of files) {
    const { error } = await supabase.storage.from("packages").upload(`${key}/${size}.webp`, blob, {
      contentType: "image/webp",
      cacheControl: "31536000",
      upsert: true,
    });
    if (error) throw new CoverImageError("upload");
  }
  const preview = files.find((f) => f.size === 800)?.blob ?? (files[0] as { blob: Blob }).blob;
  return { key, preview };
}
