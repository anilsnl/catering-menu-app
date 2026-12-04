import { describe, expect, it } from "vitest";
import { phoneLast4 } from "./index";

describe("phoneLast4", () => {
  it("biçimden bağımsız son 4 haneyi alır", () => {
    expect(phoneLast4("0532 111 22 33")).toBe("2233");
    expect(phoneLast4("+90 (532) 111-2233")).toBe("2233");
    expect(phoneLast4(5321112233)).toBe("2233");
  });

  it("4 haneden kısa ya da boşsa null döner", () => {
    expect(phoneLast4("123")).toBeNull();
    expect(phoneLast4("")).toBeNull();
    expect(phoneLast4(null)).toBeNull();
  });
});
