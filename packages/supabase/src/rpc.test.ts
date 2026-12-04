import { describe, expect, it, vi } from "vitest";
import { createRpc, RpcError } from "./rpc";

const config = { url: "https://x.supabase.co/", anonKey: "sb_publishable_abc" };

describe("createRpc", () => {
  it("POST /rest/v1/rpc/<fn>; key yalnızca apikey başlığında, çerez gönderilmez", async () => {
    const fetchMock = vi.fn(async () => new Response('{"ok":true}', { status: 200 }));
    const rpc = createRpc(config, fetchMock as unknown as typeof fetch);
    await expect(rpc("employee_login", { p_firm_slug: "a" })).resolves.toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://x.supabase.co/rest/v1/rpc/employee_login");
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("omit");
    expect(init.headers).toEqual({
      apikey: "sb_publishable_abc",
      "Content-Type": "application/json",
      Accept: "application/json",
    });
    expect(JSON.parse(init.body as string)).toEqual({ p_firm_slug: "a" });
  });

  it("ağ ve HTTP hatalarını ayırır", async () => {
    const down = createRpc(config, (async () => {
      throw new TypeError("Failed to fetch");
    }) as typeof fetch);
    await expect(down("f", {})).rejects.toMatchObject({ kind: "network" });
    const err = createRpc(config, (async () => new Response("{}", { status: 500 })) as typeof fetch);
    await expect(err("f", {})).rejects.toEqual(new RpcError("http", 500));
  });

  it("fonksiyon adı yalnızca tanımlayıcı olabilir (yol enjeksiyonu yok)", async () => {
    const rpc = createRpc(config, vi.fn() as unknown as typeof fetch);
    await expect(rpc("../../auth/v1/user", {})).rejects.toThrow(/Geçersiz/);
  });
});
