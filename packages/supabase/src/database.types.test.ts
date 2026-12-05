import { describe, expect, it } from "vitest";
import type { TablesInsert, TablesUpdate } from "./database.types";

// #152: API roles have no INSERT/UPDATE privilege on these `employees` columns (per-column grants in
// 20261205231000_anonymized_insert_guard.sql), so database.types.ts marks them `never` for writes by hand.
// `supabase gen types` does not model column privileges and would make them writable again. The expected
// type errors below would then disappear and `pnpm typecheck` fails (unused directive), flagging the lost edit.
describe("employees write types", () => {
  it("accept the columns the admin screens write", () => {
    const insert: TablesInsert<"employees"> = {
      firm_id: "f",
      first_name: "A",
      last_name: "B",
      phone_last4: "1234",
    };
    const update: TablesUpdate<"employees"> = { first_name: "A", is_active: false, firm_id: "f" };
    expect(insert.phone_last4).toBe("1234");
    expect(update.is_active).toBe(false);
  });

  it("reject the columns clients cannot write", () => {
    const at = "2026-12-05T00:00:00Z";
    const base = { firm_id: "f", first_name: "A", last_name: "B", phone_last4: "1234" };
    const rejected: unknown[] = [
      // @ts-expect-error anonymized_at is written only by anonymize_employee
      { ...base, anonymized_at: at } satisfies TablesInsert<"employees">,
      // @ts-expect-error created_at is set by the database
      { ...base, created_at: at } satisfies TablesInsert<"employees">,
      // @ts-expect-error updated_at is set by the database
      { ...base, updated_at: at } satisfies TablesInsert<"employees">,
      // @ts-expect-error anonymized_at is written only by anonymize_employee
      { anonymized_at: at } satisfies TablesUpdate<"employees">,
      // @ts-expect-error created_at is set by the database
      { created_at: at } satisfies TablesUpdate<"employees">,
      // @ts-expect-error updated_at is set by the database
      { updated_at: at } satisfies TablesUpdate<"employees">,
      // @ts-expect-error id cannot be updated
      { id: "x" } satisfies TablesUpdate<"employees">,
    ];
    expect(rejected).toHaveLength(7);
  });
});
