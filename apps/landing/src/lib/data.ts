// Read once per build: every page (locales, vCards, sitemap) uses the same content.
import tenant from "virtual:tenant";
import { loadContent, type LandingContent } from "./content.ts";

let cached: Promise<LandingContent> | undefined;

export const getContent = () => (cached ??= loadContent({ supabase: tenant.supabase }));
