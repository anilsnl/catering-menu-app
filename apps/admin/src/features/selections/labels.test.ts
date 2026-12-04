import { describe, expect, it } from "vitest";
import { displayName, firmShortName, layoutLabels, type LabelGroup } from "./labels.ts";

const people = (firmId: string, n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `${firmId}-${i + 1}` }));
const group = (firmId: string, n: number): LabelGroup<{ id: string }> => ({
  firmId,
  firmName: `Firma ${firmId}`,
  boxes: n,
  rows: people(firmId, n),
});
const kinds = (cells: { kind: string }[]) => cells.map((c) => c.kind[0]).join("");

describe("etiket ızgarası (A4, 2×10)", () => {
  it("21 kişi, ayırıcısız: 21 etiket, 2 sayfa, sonraki basım 2. etiketten", () => {
    const l = layoutLabels([group("a", 21)], { start: 1, separators: false });
    expect(l.labelCount).toBe(21);
    expect(l.separatorCount).toBe(0);
    expect(l.pages).toHaveLength(2);
    expect(l.pages[0]).toHaveLength(20);
    expect(l.pages[1]).toHaveLength(1);
    expect(l.nextStart).toBe(2);
  });

  it("etiket sayısı seçim yapan kişi sayısı + firma ayırıcıları; boş firmaya ayırıcı basılmaz", () => {
    const l = layoutLabels([group("a", 21), group("b", 0), group("c", 4)], { start: 1, separators: true });
    expect(l.labelCount).toBe(25);
    expect(l.separatorCount).toBe(2);
    expect(
      l.cells.filter((c) => c.kind === "separator").map((c) => c.kind === "separator" && c.firmId),
    ).toEqual(["a", "c"]);
  });

  it("başlangıç 7: ilk 6 hücre kullanılmış sayılır ve boş kalır", () => {
    const l = layoutLabels([group("a", 3)], { start: 7, separators: false });
    expect(kinds(l.cells)).toBe("uuuuuulll");
    expect(l.pages).toHaveLength(1);
    expect(l.nextStart).toBe(10);
  });

  it("ayırıcı yeni satırın solundan başlar; gerekirse sağdaki hücre boş kalır", () => {
    // a: ayırıcı + 2 etiket = 3 hücre → b'nin ayırıcısından önce bir boş
    const l = layoutLabels([group("a", 2), group("b", 1)], { start: 1, separators: true });
    expect(kinds(l.cells)).toBe("sllbsl");
    // Sağ sütundan başlarken de ilk ayırıcı sola hizalanır
    const r = layoutLabels([group("a", 1)], { start: 2, separators: true });
    expect(kinds(r.cells)).toBe("ubsl");
  });

  it("sayfa tam dolunca sonraki basım 1. etiketten; ayırıcıda firmanın sayfa aralığı", () => {
    const l = layoutLabels([group("a", 19), group("b", 20)], { start: 1, separators: true });
    // a: s + 19 = 20 (sayfa 1); b: s + 20 = 21 → sayfa 2–3
    expect(l.cells).toHaveLength(41);
    expect(l.pages).toHaveLength(3);
    const sepB = l.cells.find((c) => c.kind === "separator" && c.firmId === "b");
    expect(sepB).toMatchObject({ firstPage: 2, lastPage: 3 });
    expect(layoutLabels([group("a", 40)], { start: 1, separators: false }).nextStart).toBe(1);
  });

  it("başlangıç 1–20 dışına çıkamaz; etiket yoksa sayfa yok", () => {
    expect(layoutLabels([group("a", 1)], { start: 99, separators: false }).cells).toHaveLength(20);
    expect(layoutLabels([group("a", 1)], { start: 0, separators: false }).cells).toHaveLength(1);
    const none = layoutLabels([group("a", 0)], { start: 5, separators: true });
    expect(none.pages).toHaveLength(0);
    expect(none.nextStart).toBe(5);
  });
});

describe("etiketteki ad", () => {
  it("SOYAD Ad; Türkçe büyük harf", () => {
    expect(displayName("Aydoğan", "Elif", "tr")).toEqual({ text: "AYDOĞAN Elif", size: "lg" });
    expect(displayName("ışık", "İbrahim", "tr").text).toBe("IŞIK İbrahim");
    expect(displayName("İnce", "Büşra", "tr").text).toBe("İNCE Büşra");
  });

  it("sığmazsa adlar baş harfe iner, soyad kesilmez", () => {
    expect(displayName("Karahasanoğlu", "Ayşe Nur", "tr")).toEqual({
      text: "KARAHASANOĞLU A. N.",
      size: "lg",
    });
  });

  it("baş harf de sığmazsa küçük punto; o da yetmezse (CSS ile) üç nokta", () => {
    expect(displayName("Abdurrahmangazioğlu", "Mehmet Ali", "tr")).toEqual({
      text: "ABDURRAHMANGAZİOĞLU M. A.",
      size: "sm",
    });
  });

  it("firma kısa adı ilk kelimedir", () => {
    expect(firmShortName("Aksoy Lojistik A.Ş.")).toBe("Aksoy");
    expect(firmShortName("  Nova  ")).toBe("Nova");
    expect(firmShortName("Uzunfirmaadıolanbirşirket Ltd")).toBe("Uzunfirmaadı");
  });
});
