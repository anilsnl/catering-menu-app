# ADR 0001 — Ön yüz teknolojisi

- Durum: Kabul edildi
- Tarih: 2026-12-03

## Bağlam

Her tenant için üç site var: landing (SEO önemli), admin ve menü (ikisi de giriş arkasında). Barındırma müşterinin Cloudflare hesabında ve ücretsiz planda olacak. Next.js ile sunucu taraflı render (SSR) değerlendirildi.

Cloudflare Workers ücretsiz planı istek başına 10 ms CPU ve sıkıştırılmış 3 MB Worker boyutu ile sınırlı. Cloudflare'in kendi dokümanına göre SSR yapan iş yükleri genellikle 10–20 ms CPU kullanıyor. OpenNext ile paketlenen Next.js uygulamaları da 3 MB sınırına kolayca yaklaşıyor. Bu yüzden ücretsiz planda SSR güvenilir değil; her müşteriye aylık 5 USD'lik Workers Paid planı gerekir.

## Karar

- `apps/admin` ve `apps/menu`: **Vite + React + TypeScript** (SPA), Cloudflare Pages'te statik.
- `apps/landing`: **Astro** (statik). İçerik build sırasında Supabase'den çekilir. Admin'de "Yayınla" denince Cloudflare Pages deploy hook'u tetiklenir.
- Sunucu tarafında yapılacak işler (giriş, kapanış saati kontrolü, raporlar, Excel üretimi): **Supabase Edge Functions** ve **Postgres RPC**.
- Ortak kod: `packages/ui` (tasarım sistemi), `packages/config` (tenant şeması), `packages/supabase` (tipler + istemci).
- Monorepo: **pnpm workspaces + Turborepo**.

## Sonuçlar

- Her tenant tamamen ücretsiz planlarda çalışabilir.
- Landing SEO'lu ve hızlı; içerik değişikliği ~1 dk içinde yayına çıkar (yeniden build).
- İleride SSR gerekirse yalnızca ilgili uygulama Workers'a taşınır; Supabase tarafı değişmez.
