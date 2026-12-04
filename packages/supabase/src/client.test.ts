import { describe, expect, it } from "vitest";
import { createSupabase } from "./client";

describe("createSupabase", () => {
  it("publishable key ile tipli istemci oluşturur", () => {
    const c = createSupabase(
      { url: "https://x.supabase.co", anonKey: "sb_publishable_abc" },
      { persistSession: false },
    );
    expect(typeof c.rpc).toBe("function");
    expect(typeof c.auth.signInWithPassword).toBe("function");
  });
});
