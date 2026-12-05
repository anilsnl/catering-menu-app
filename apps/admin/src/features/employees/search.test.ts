import { describe, expect, it } from "vitest";
import { SEARCH_PAGE_SIZE, appendPage, employeeInFirmSearch, searchTerm, type SearchHit } from "./search.ts";

const hit = (id: string, over: Partial<SearchHit> = {}): SearchHit => ({
  id,
  firm_id: "f1",
  firm_name: "Aksoy Lojistik",
  first_name: "Ayşe",
  last_name: "Yılmaz",
  phone_last4: "4521",
  is_active: true,
  anonymized_at: null,
  created_at: "2026-11-01T08:00:00Z",
  ...over,
});

describe("searchTerm", () => {
  it("needs at least two letters after the server's normalization", () => {
    expect(searchTerm("")).toBeNull();
    expect(searchTerm("   ")).toBeNull();
    expect(searchTerm(" a ")).toBeNull();
    expect(searchTerm("ş")).toBeNull();
    expect(searchTerm("ka")).toBe("ka");
  });

  it("trims and collapses spaces so equal searches are sent once", () => {
    expect(searchTerm("  ayşe   ak ")).toBe("ayşe ak");
  });
});

describe("appendPage", () => {
  it("offers more results only after a full page", () => {
    const full = Array.from({ length: SEARCH_PAGE_SIZE }, (_, i) => hit(`e${i}`));
    expect(appendPage([], full)).toEqual({ hits: full, hasMore: true });
    expect(appendPage(full, [hit("x")])).toEqual({ hits: [...full, hit("x")], hasMore: false });
    expect(appendPage(full, [])).toEqual({ hits: full, hasMore: false });
  });

  it("skips rows already shown when the list shifted between requests", () => {
    expect(appendPage([hit("a"), hit("b")], [hit("b"), hit("c")]).hits.map((h) => h.id)).toEqual([
      "a",
      "b",
      "c",
    ]);
  });
});

describe("employeeInFirmSearch", () => {
  it("links to the employee in their firm's list", () => {
    expect(employeeInFirmSearch(hit("e1", { firm_id: "f2" }))).toBe("?firma=f2&calisan=e1");
  });
});
