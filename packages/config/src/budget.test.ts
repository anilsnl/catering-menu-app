import { describe, expect, it } from "vitest";
import { initialScripts } from "./budget.ts";

describe("boyut bütçesi", () => {
  it("giriş betiği ve modulepreload dosyalarını bulur", () => {
    const html = `<script type="module" crossorigin src="/assets/index-a.js"></script>
      <link rel="modulepreload" crossorigin href="/assets/vendor-b.js">
      <script src="https://cdn.example/x.js"></script>`;
    expect(initialScripts(html)).toEqual(["/assets/index-a.js", "/assets/vendor-b.js"]);
  });
});
