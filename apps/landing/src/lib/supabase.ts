// Supabase helpers (image URLs, RPC client) from the shared package, consumed as source.
// The landing has no `@cma/supabase` dependency: adding one changes pnpm-lock.yaml (a shared file
// during parallel work). Once the dependency is added, this file re-exports `@cma/supabase/images`
// and `/rpc` instead; no code is duplicated.
export {
  imageSrcSet,
  imageUrl,
  isImageKey,
  logoBackdrop,
  type ImageBucket,
} from "../../../../packages/supabase/src/images.ts";
export { createRpc, RpcError } from "../../../../packages/supabase/src/rpc.ts";
