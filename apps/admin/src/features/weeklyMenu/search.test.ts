import { describe, expect, it } from "vitest";
import { foldTr, matchesQuery } from "./search.ts";

describe("Türkçe karakter duyarsız arama", () => {
  it("katlama: büyük/küçük harf ve Türkçe karakterler", () => {
    expect(foldTr("İzmir Köfte")).toBe("izmir kofte");
    expect(foldTr("IŞIK")).toBe("isik");
    expect(foldTr("Sütlaç")).toBe("sutlac");
    expect(foldTr("Hünkâr beğendi")).toBe("hunkar begendi");
    expect(foldTr("  çorba ")).toBe("corba");
  });

  it("sorgunun her kelimesi metinlerden birinde geçmeli", () => {
    expect(matchesQuery(["Mercimek çorbası", "Red lentil soup"], "corba")).toBe(true);
    expect(matchesQuery(["İzmir köfte"], "IZMIR")).toBe(true);
    expect(matchesQuery(["İzmir köfte"], "izmir kofte")).toBe(true);
    expect(matchesQuery(["Mercimek çorbası", "Red lentil soup"], "lentil")).toBe(true);
    expect(matchesQuery(["Mercimek çorbası"], "tarhana")).toBe(false);
    expect(matchesQuery(["Mercimek çorbası"], "")).toBe(true);
  });
});
