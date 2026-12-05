import sql from "../../../supabase/migrations/20261205120000_firm_short_code.sql?raw";
import { describe, expect, it } from "vitest";
import {
  FIRM_CODE_ALPHABET,
  firmCodeFromPath,
  formatFirmCode,
  formatFirmCodeInput,
  normalizeFirmCode,
  randomFirmCode,
} from "./firm-code";

describe("normalizeFirmCode (sunucudaki app.normalize_firm_code ile aynı)", () => {
  it("tire, boşluk ve küçük harften bağımsız", () => {
    expect(normalizeFirmCode("7Q4-X9M")).toBe("7Q4X9M");
    expect(normalizeFirmCode("7q4x9m")).toBe("7Q4X9M");
    expect(normalizeFirmCode(" 7q4 x9m ")).toBe("7Q4X9M");
    expect(normalizeFirmCode("7Q4–X9M")).toBe("7Q4X9M"); // otomatik düzeltmenin uzun tiresi
  });

  it("karışan harfler: O → 0, I/L → 1 (Türkçe ı ve İ dahil)", () => {
    expect(normalizeFirmCode("dOiLlı")).toBe("D01111");
    expect(normalizeFirmCode("D3NİZO")).toBe("D3N1Z0");
  });

  it("6 hane değilse ya da alfabe dışıysa geçersiz", () => {
    expect(normalizeFirmCode("7Q4X9")).toBeNull();
    expect(normalizeFirmCode("7Q4X9MM")).toBeNull();
    expect(normalizeFirmCode("7Q4X9U")).toBeNull();
    expect(normalizeFirmCode("")).toBeNull();
    expect(normalizeFirmCode(null)).toBeNull();
  });
});

describe("biçim", () => {
  it("afiş ve ekran: XXX-XXX", () => {
    expect(formatFirmCode("7Q4X9M")).toBe("7Q4-X9M");
    expect(formatFirmCode("7q4-x9m")).toBe("7Q4-X9M");
  });

  it("yazarken: büyük harf, 3 haneden sonra otomatik tire, en fazla 6 hane", () => {
    expect(formatFirmCodeInput("7q")).toBe("7Q");
    expect(formatFirmCodeInput("7q4")).toBe("7Q4");
    expect(formatFirmCodeInput("7q4x")).toBe("7Q4-X");
    expect(formatFirmCodeInput("7Q4-")).toBe("7Q4"); // tireyi silen geri tuşu takılmaz
    expect(formatFirmCodeInput("7q4 x9m")).toBe("7Q4-X9M");
    expect(formatFirmCodeInput("7Q4X9M123")).toBe("7Q4-X9M");
    expect(formatFirmCodeInput("ıi")).toBe("II");
  });

  it("adresten kod: /k/<kod>", () => {
    expect(firmCodeFromPath("7q4-x9m")).toBe("7Q4X9M");
    expect(firmCodeFromPath("7Q4%20X9M")).toBe("7Q4X9M");
    expect(firmCodeFromPath("%E0%A4%A")).toBeNull(); // bozuk kodlama
    expect(firmCodeFromPath(undefined)).toBeNull();
  });
});

describe("randomFirmCode", () => {
  it("6 hane, yalnızca Crockford alfabesi (I, L, O, U yok)", () => {
    for (let i = 0; i < 500; i++) expect(randomFirmCode()).toMatch(/^[0-9A-HJKMNP-TV-Z]{6}$/);
    expect(FIRM_CODE_ALPHABET).toHaveLength(32);
    expect(FIRM_CODE_ALPHABET).not.toMatch(/[ILOU]/);
  });

  it("rastgele kaynağın baytını eşit dağıtır (256 % 32 = 0)", () => {
    const bytes = [0, 31, 32, 63, 255, 10];
    const code = randomFirmCode((a) => {
      a.set(bytes);
      return a;
    });
    expect(code).toBe("0Z0ZZA");
  });

  it("üretilen kod normalize edilince aynı kalır", () => {
    for (let i = 0; i < 100; i++) {
      const c = randomFirmCode();
      expect(normalizeFirmCode(c)).toBe(c);
    }
  });
});

describe("veritabanıyla uyum", () => {
  it("alfabe ve karışan harf eşlemesi migration ile aynı", () => {
    expect(sql).toContain(`'${FIRM_CODE_ALPHABET}'`);
    expect(sql).toContain("'OIL', '011'");
    expect(sql).toContain("'ıİ', 'II'");
  });
});
