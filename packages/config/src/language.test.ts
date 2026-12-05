import { describe, expect, it } from "vitest";
import { classifyAddedLine, isProductContentPath, parseAddedLines } from "./language.ts";

describe("isProductContentPath", () => {
  it("allows Turkish product content", () => {
    for (const path of [
      "packages/i18n/src/locales/tr.json",
      "packages/i18n/src/locales/features/admin-dishes.tr.json",
      "tenants/aroma-yemek/tenant.json",
      "knowledge/raw/2026-12-05-quality-gates-and-english.md",
      "supabase/templates/invite.html",
    ]) {
      expect(isProductContentPath(path), path).toBe(true);
    }
  });

  it("treats code, tests and technical docs as English-only", () => {
    for (const path of [
      "apps/admin/src/features/dishes/Page.tsx",
      "apps/admin/e2e/dishes.spec.ts",
      "supabase/migrations/20261205201000_employee_search.sql",
      "docs/architecture.md",
      "knowledge/wiki/overview.md",
      "packages/i18n/src/locales/en.json",
    ]) {
      expect(isProductContentPath(path), path).toBe(false);
    }
  });
});

describe("classifyAddedLine", () => {
  it("flags Turkish in comments", () => {
    expect(classifyAddedLine("a.ts", "// Firma seçici")).toBe("comment");
    expect(classifyAddedLine("a.ts", "const x = 1; // geçmiş gün")).toBe("comment");
    expect(classifyAddedLine("a.ts", " * Kapanış saati")).toBe("comment");
    expect(classifyAddedLine("a.sql", "-- Geçmiş gün kilidi")).toBe("comment");
    expect(classifyAddedLine("a.sql", "select 1; -- açıklama")).toBe("comment");
    expect(classifyAddedLine("ci.yml", "      # Tarayıcı testleri")).toBe("comment");
  });

  it("flags Turkish test titles", () => {
    const titles = [
      ["a.test.ts", 'it("geçmiş gün değişmez", () => {'], // language-check: allow
      ["a.spec.ts", "test.describe('çalışan girişi', () => {"], // language-check: allow
      ["a.spec.ts", 'test("ekran görüntüleri", async ({ page }) => {'], // language-check: allow
    ] as const;
    for (const [file, line] of titles) expect(classifyAddedLine(file, line), line).toBe("test-title");
  });

  it("flags Turkish identifiers", () => {
    expect(classifyAddedLine("a.ts", "const kapanışSaati = 10;")).toBe("identifier");
  });

  it("allows Turkish inside string literals in code (UI assertions, fixtures)", () => {
    expect(
      classifyAddedLine("a.spec.ts", 'await expect(page.getByText("Geçmiş gün")).toBeVisible();'),
    ).toBeNull();
    expect(classifyAddedLine("a.sql", "insert into t values ('Şahin', 'Çelik');")).toBeNull();
    expect(classifyAddedLine("a.ts", "const url = `/çalışanlar/${id}`;")).toBeNull();
  });

  it("flags Turkish prose in docs but allows quoted UI text and code spans", () => {
    expect(classifyAddedLine("docs/a.md", "Geçmiş günler değiştirilemez.")).toBe("prose");
    expect(
      classifyAddedLine("docs/a.md", 'The "Kaydet" button and `?firma=` stay Turkish; “Çalışanlar” too.'),
    ).toBeNull();
  });

  it("skips lines carrying the allow marker", () => {
    expect(classifyAddedLine("a.ts", "// geçmiş gün language-check: allow")).toBeNull();
  });

  it("ignores English lines and data files", () => {
    expect(classifyAddedLine("a.ts", "// Past days are locked on the server.")).toBeNull();
    expect(classifyAddedLine("data.json", '{ "name": "Şahin" }')).toBeNull();
    expect(classifyAddedLine("image.png", "çğış")).toBeNull();
  });
});

describe("parseAddedLines", () => {
  it("returns added lines with their new line numbers", () => {
    const diff = [
      "diff --git a/a.ts b/a.ts",
      "--- a/a.ts",
      "+++ b/a.ts",
      "@@ -1,0 +2,2 @@",
      "+// geçmiş",
      "+const a = 1;",
      "@@ -10 +12 @@",
      "-old",
      "+// yeni",
      "diff --git a/gone.ts b/gone.ts",
      "--- a/gone.ts",
      "+++ /dev/null",
      "@@ -1 +0,0 @@",
      "-x",
    ].join("\n");
    expect(parseAddedLines(diff)).toEqual([
      { file: "a.ts", line: 2, text: "// geçmiş" },
      { file: "a.ts", line: 3, text: "const a = 1;" },
      { file: "a.ts", line: 12, text: "// yeni" },
    ]);
  });
});
