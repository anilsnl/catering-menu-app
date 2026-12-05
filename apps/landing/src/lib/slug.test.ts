import { describe, expect, it } from "vitest";
import { slugify, uniqueSlugs } from "./slug.ts";

describe("slugify", () => {
  it("folds Turkish letters to ASCII, including the dotless and dotted i", () => {
    expect(slugify("Ayşe Yılmaz")).toBe("ayse-yilmaz");
    expect(slugify("ÇAĞRI ÖZTÜRK")).toBe("cagri-ozturk");
    expect(slugify("İlkay Şahin-Güneş")).toBe("ilkay-sahin-gunes");
    expect(slugify("çğıöşü ÇĞIİÖŞÜ")).toBe("cgiosu-cgiiosu");
  });

  it("drops other marks and punctuation and trims separators", () => {
    expect(slugify("  José  O'Brien. ")).toBe("jose-o-brien");
  });

  it("falls back to a fixed segment when nothing is left", () => {
    expect(slugify("!!!")).toBe("kisi");
  });
});

describe("uniqueSlugs", () => {
  it("numbers repeated names from the second one on", () => {
    expect(uniqueSlugs(["Ayşe Yılmaz", "Mehmet", "Ayse Yilmaz", "Ayşe Yılmaz"])).toEqual([
      "ayse-yilmaz",
      "mehmet",
      "ayse-yilmaz-2",
      "ayse-yilmaz-3",
    ]);
  });
});
