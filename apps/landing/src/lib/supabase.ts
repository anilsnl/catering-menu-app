// Supabase yardımcıları (görsel adresi, RPC istemcisi) ortak paketten, kaynak olarak.
// Landing'in `@cma/supabase` bağımlılığı yok: eklemek pnpm-lock.yaml değişikliği ister (paralel
// çalışmada ortak dosya). Bağımlılık eklenince bu dosya `@cma/supabase/images` ve `/rpc`'yi
// yeniden dışa aktarır; kod tekrar yazılmaz.
export { imageSrcSet, imageUrl, type ImageBucket } from "../../../../packages/supabase/src/images.ts";
export { createRpc, RpcError } from "../../../../packages/supabase/src/rpc.ts";
