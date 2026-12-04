import { describe, expect, it } from "vitest";
import { findSecrets } from "./secrets.ts";

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt = (payload: object) => `${b64({ alg: "HS256", typ: "JWT" })}.${b64(payload)}.c2lnbmF0dXJl`;

describe("findSecrets", () => {
  it("temiz metinde bir şey bulmaz", () => {
    expect(findSecrets('const k = "sb_publishable_abc"; const r = "anon";')).toEqual([]);
  });

  it("service_role ve sb_secret_ izlerini bulur", () => {
    expect(findSecrets("x service_role y")).toEqual(["service_role"]);
    expect(findSecrets("SUPABASE_SERVICE_ROLE_KEY")).toEqual(["service_role"]);
    expect(findSecrets('"sb_secret_N7UND0UgjKTVK"')).toEqual(["sb_secret_"]);
  });

  it("rolü service_role olan JWT'yi bulur (metinde düz yazmasa da)", () => {
    expect(findSecrets(`key="${jwt({ role: "service_role", iss: "supabase" })}"`)).toEqual([
      "service_role JWT",
    ]);
  });

  it("anon JWT'yi secret saymaz", () => {
    expect(findSecrets(`key="${jwt({ role: "anon", iss: "supabase" })}"`)).toEqual([]);
  });
});
