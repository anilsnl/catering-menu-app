import type { APIRoute } from "astro";
import tenant from "virtual:tenant";
import { robotsTxt } from "../lib/seo.ts";

export const GET: APIRoute = ({ site }) =>
  new Response(robotsTxt(site?.href ?? `https://${tenant.domains.root}/`), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
