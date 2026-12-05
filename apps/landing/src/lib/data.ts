// Build boyunca tek okuma: bütün sayfalar (diller, vCard'lar, site haritası) aynı içeriği kullanır.
import tenant from "virtual:tenant";
import { loadContent, type LandingContent } from "./content.ts";

let cached: Promise<LandingContent> | undefined;

export const getContent = () => (cached ??= loadContent({ supabase: tenant.supabase }));
