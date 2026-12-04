import { describe, expect, it } from "vitest";
import { readOptions, readScope, rpcFirmIds, scopeFirms, scopeQuery } from "./scope.ts";

const firm = (firm_id: string, is_closed: boolean, boxes = 1) => ({ firm_id, is_closed, boxes });
const firms = [firm("f1", true), firm("f2", false), firm("f3", true, 0)];
const q = (s: string) => new URLSearchParams(s);

describe("firma kapsamı", () => {
  it("varsayılan: kapananlar", () => {
    expect(readScope(q(""))).toEqual({ mode: "closed", ids: [] });
    expect(scopeFirms(firms, readScope(q(""))).map((f) => f.firm_id)).toEqual(["f1", "f3"]);
    expect(rpcFirmIds(firms, { mode: "closed", ids: [] })).toEqual(["f1", "f3"]);
  });

  it("tümü: RPC'ye null (sunucu tüm firmaları alır)", () => {
    const s = readScope(q("kapsam=tumu"));
    expect(s.mode).toBe("all");
    expect(scopeFirms(firms, s)).toHaveLength(3);
    expect(rpcFirmIds(firms, s)).toBeNull();
  });

  it("seçili firmalar adreste; bilinmeyen kimlik atılır", () => {
    const s = readScope(q("kapsam=secili&firma=f2,yok,f1"));
    expect(s).toEqual({ mode: "selected", ids: ["f2", "yok", "f1"] });
    expect(scopeFirms(firms, s).map((f) => f.firm_id)).toEqual(["f1", "f2"]);
    expect(rpcFirmIds(firms, s)).toEqual(["f1", "f2"]);
  });

  it("adrese yazılır; varsayılan yazılmaz", () => {
    expect(scopeQuery({ mode: "closed", ids: [] })).toEqual({ kapsam: null, firma: null });
    expect(scopeQuery({ mode: "all", ids: [] })).toEqual({ kapsam: "tumu", firma: null });
    expect(scopeQuery({ mode: "selected", ids: ["a", "b"] })).toEqual({ kapsam: "secili", firma: "a,b" });
  });

  it("bilinmeyen kapsam değeri varsayılana düşer", () => {
    expect(readScope(q("kapsam=hepsi")).mode).toBe("closed");
  });
});

describe("çıktı seçenekleri", () => {
  it("varsayılanlar: özet, paketleme, alerjen ve ayırıcı açık; başlangıç yok", () => {
    expect(readOptions(q(""))).toEqual({
      summary: true,
      packing: true,
      allergens: true,
      separators: true,
      start: null,
    });
  });

  it("kapatma ve başlangıç (1–20 aralığına sıkıştırılır)", () => {
    expect(readOptions(q("ozet=0&paket=0&alerjen=0&ayirici=0&baslangic=7"))).toEqual({
      summary: false,
      packing: false,
      allergens: false,
      separators: false,
      start: 7,
    });
    expect(readOptions(q("baslangic=40")).start).toBe(20);
    expect(readOptions(q("baslangic=abc")).start).toBeNull();
  });
});
