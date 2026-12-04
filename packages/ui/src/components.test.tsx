import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import {
  Avatar,
  BarChart,
  Button,
  DigitInput,
  DishImage,
  IconButton,
  ListRow,
  ProgressBar,
  QuotaRing,
  RouteAnnouncer,
  SearchField,
  SegmentedControl,
  Select,
  Sidebar,
  StatusPill,
  Stepper,
  Switch,
  TextField,
} from "./index.ts";
import { avatarColor, cleanDigits, contrastRatio, initials, stepValue, textOn } from "./util.ts";

const html = (el: ReactElement) => renderToStaticMarkup(el);
const noop = () => {};

describe("yardımcılar", () => {
  it("baş harfler dile göre büyütülür (Türkçe i/ı)", () => {
    expect(initials("Ayşe Yılmaz", "tr")).toBe("AY");
    expect(initials("ilker ışık", "tr")).toBe("İI");
    expect(initials("  Zeynep  ", "tr")).toBe("Z");
    expect(initials("Mehmet Ali Kaya", "tr")).toBe("MK");
  });

  it("zemin rengine göre siyah ya da beyaz yazı seçer ve en az 4.5:1 sağlar", () => {
    for (const bg of ["#FF9F0A", "#30D158", "#40C8E0", "#0A84FF", "#BF5AF2", "#FF375F", "#5E5CE6"]) {
      expect(contrastRatio(textOn(bg), bg)).toBeGreaterThanOrEqual(4.5);
    }
    expect(textOn("#FF9F0A")).toBe("#000000");
    expect(textOn("#5E5CE6")).toBe("#FFFFFF");
  });

  it("avatar rengi ada göre sabit", () => {
    expect(avatarColor("Ayşe Yılmaz")).toBe(avatarColor("Ayşe Yılmaz"));
    expect(avatarColor("Ayşe Yılmaz")).toMatch(/^#[0-9A-F]{6}$/);
  });

  it("DigitInput yalnızca rakam ve en fazla uzunluk kadar tutar", () => {
    expect(cleanDigits("12a3-45", 4)).toBe("1234");
    expect(cleanDigits("٠١٢٣", 4)).toBe("");
    expect(cleanDigits("", 4)).toBe("");
  });

  it("Stepper sınırları aşmaz", () => {
    expect(stepValue(5, 1, { min: 0, max: 5 })).toBe(5);
    expect(stepValue(0, -1, { min: 0, max: 5 })).toBe(0);
    expect(stepValue(2, 1, { min: 0, max: 5, step: 2 })).toBe(4);
  });
});

describe("işaretleme ve erişilebilirlik", () => {
  it("Button varsayılan olarak type=button ve varyant sınıfı taşır", () => {
    const out = html(<Button variant="destructive">Sil</Button>);
    expect(out).toMatch(/^<button[^>]*type="button"/);
    expect(out).toContain("cma-btn--destructive");
  });

  it("IconButton erişilebilir adı prop'tan alır, ikon gizlidir", () => {
    const out = html(<IconButton label="Kapat" icon={<svg />} />);
    expect(out).toContain('aria-label="Kapat"');
    expect(out).toContain('aria-hidden="true"');
  });

  it("SegmentedControl her seçenek için radio çizer, seçili olan işaretli", () => {
    const out = html(
      <SegmentedControl
        label="Gün"
        value="b"
        onChange={noop}
        options={[
          { value: "a", label: "Pzt" },
          { value: "b", label: "Sal" },
          { value: "c", label: "Çar", disabled: true },
        ]}
      />,
    );
    expect(out).toContain("<fieldset");
    expect(out.match(/type="radio"/g)).toHaveLength(3);
    expect(out).toMatch(/<input[^>]*checked=""[^>]*value="b"/);
    expect(out).toMatch(/<input[^>]*disabled=""[^>]*value="c"/);
  });

  it("TextField etiketi bağlar; hata aria-invalid ve aria-describedby ile duyurulur", () => {
    const out = html(<TextField label="Soyad" error="Zorunlu" hint="Kimlikteki gibi" />);
    const id = out.match(/<input[^>]*\sid="([^"]+)"/)?.[1];
    expect(out).toContain(`for="${id}"`);
    expect(out).toContain('aria-invalid="true"');
    const describedBy = out.match(/aria-describedby="([^"]+)"/)?.[1]?.split(" ") ?? [];
    expect(describedBy).toHaveLength(2);
    for (const d of describedBy) expect(out).toContain(`id="${d}"`);
  });

  it("Select ve SearchField görünür ya da gizli etiketle adlandırılır", () => {
    expect(html(<Select label="Firma" options={[{ value: "1", label: "Aksoy" }]} />)).toMatch(
      /<label[^>]*for=/,
    );
    const s = html(<SearchField label="Çalışan ara" />);
    expect(s).toContain('type="search"');
    expect(s).toMatch(/<label[^>]*for="[^"]+"[^>]*class="visually-hidden"|class="visually-hidden"[^>]*for=/);
  });

  it("Switch yerel checkbox ve role=switch", () => {
    const out = html(<Switch label="Hafta sonu açık" checked onChange={noop} />);
    expect(out).toMatch(
      /<input[^>]*type="checkbox"[^>]*role="switch"|<input[^>]*role="switch"[^>]*type="checkbox"/,
    );
    expect(out).toContain('checked=""');
  });

  it("Stepper sınırdaki düğmeyi devre dışı bırakır ve değeri duyurur", () => {
    const out = html(
      <Stepper
        label="Kontenjan"
        value={0}
        min={0}
        max={10}
        onChange={noop}
        decrementLabel="Azalt"
        incrementLabel="Artır"
      />,
    );
    expect(out).toMatch(
      /<button[^>]*aria-label="Azalt"[^>]*disabled=""|<button[^>]*disabled=""[^>]*aria-label="Azalt"/,
    );
    expect(out).toContain('aria-live="polite"');
  });

  it("DigitInput tek bir sayısal input ve kutular çizer", () => {
    const out = html(<DigitInput label="Telefonun son 4 hanesi" value="12" onChange={noop} />);
    expect(out.match(/<input/g)).toHaveLength(1);
    expect(out).toContain('inputMode="numeric"');
    expect(out).toContain('maxLength="4"');
    expect(out.match(/class="cma-digits__box[ "]/g)).toHaveLength(4);
  });

  it("QuotaRing ve ProgressBar değerleri ARIA ile verir", () => {
    const q = html(<QuotaRing label="Kontenjan" value={12} max={20} />);
    expect(q).toContain('role="meter"');
    expect(q).toContain('aria-valuenow="12"');
    expect(q).toContain('aria-valuemax="20"');
    const p = html(<ProgressBar label="Seçim oranı" value={3} max={4} />);
    expect(p).toContain('role="progressbar"');
    expect(p).toContain('aria-valuenow="3"');
  });

  it("DishImage fotoğraf yoksa tabak yer tutucusu çizer", () => {
    const out = html(<DishImage alt="Mercimek çorbası" />);
    expect(out).not.toContain("<img");
    expect(out).toContain('role="img"');
    expect(out).toContain('aria-label="Mercimek çorbası"');
    expect(out).toContain("cma-dish--placeholder");
  });

  it("DishImage srcset ile küçük boyutu yükler, tembel yüklenir", () => {
    const out = html(
      <DishImage alt="Nohut" src="/a/400.webp" srcSet="/a/400.webp 400w, /a/800.webp 800w" sizes="200px" />,
    );
    expect(out).toContain('srcSet="/a/400.webp 400w, /a/800.webp 800w"');
    expect(out).toContain('sizes="200px"');
    expect(out).toContain('loading="lazy"');
  });

  it("Avatar baş harfleri ve okunur yazı rengini kullanır", () => {
    const out = html(<Avatar name="Ayşe Yılmaz" locale="tr" />);
    expect(out).toContain(">AY<");
    expect(out).toMatch(/color:#(000000|FFFFFF)/);
  });

  it("RouteAnnouncer canlı bölge; ilk yüklemede boş", () => {
    const out = html(<RouteAnnouncer routeKey="/a" />);
    expect(out).toContain('role="status"');
    expect(out).toContain('aria-live="polite"');
    expect(out).toMatch(/aria-atomic="true"[^>]*><\/div>$/);
  });

  it("form hatası ekran okuyucuya hemen duyurulur", () => {
    expect(html(<TextField label="Soyad" error="Zorunlu" />)).toMatch(
      /<p[^>]*role="alert"[^>]*>Zorunlu<\/p>/,
    );
  });

  it("Sidebar aktif bağlantıyı aria-current ile işaretler", () => {
    const out = html(
      <Sidebar
        label="Ana menü"
        items={[
          { id: "a", label: "Haftalık Menü", href: "/menu", color: "#FF9F0A", current: true },
          { id: "b", label: "Yemekler", href: "/yemekler", color: "#30D158" },
        ]}
      />,
    );
    expect(out).toContain('aria-label="Ana menü"');
    expect(out.match(/aria-current="page"/g)).toHaveLength(1);
  });

  it("ListRow, StatusPill ve BarChart metni dışarıdan alır", () => {
    expect(html(<ListRow title="Ayşe" subtitle="Bugün seçti" />)).toContain("Bugün seçti");
    expect(html(<StatusPill tone="success">Seçildi</StatusPill>)).toContain("cma-pill--success");
    const chart = html(<BarChart label="Haftalık porsiyon" data={[{ label: "Pzt", value: 40 }]} />);
    expect(chart).toContain("<figure");
    expect(chart).toContain(">40<");
  });
});

describe("paket kuralları", () => {
  const dir = join(import.meta.dirname, "components");
  const sources = readdirSync(dir)
    .filter((f) => f.endsWith(".tsx") && !f.endsWith(".test.tsx"))
    .map((f) => [f, readFileSync(join(dir, f), "utf8")] as const);

  it("bileşen kaynaklarında sabit arayüz metni yok (#3)", () => {
    // TypeScript AST: harf içeren JSX metni ve Türkçe harfli string literal (yorumlar hariç)
    for (const [file, src] of sources) {
      const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
      const found: string[] = [];
      const visit = (node: ts.Node) => {
        if (ts.isJsxText(node) && /\p{L}/u.test(node.text)) found.push(node.text.trim());
        if (
          (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) &&
          /[çğıöşüÇĞİÖŞÜ]/.test(node.text)
        ) {
          found.push(node.text);
        }
        if (
          ts.isJsxAttribute(node) &&
          ts.isIdentifier(node.name) &&
          /^(aria-label|title|alt|placeholder)$/.test(node.name.text)
        ) {
          if (node.initializer && ts.isStringLiteral(node.initializer))
            found.push(`${node.name.text}="${node.initializer.text}"`);
        }
        ts.forEachChild(node, visit);
      };
      visit(sf);
      expect(found, file).toEqual([]);
    }
  });

  it("bileşen CSS'i renk ve ölçüleri yalnızca token'lardan alır (tema tek yerden değişir)", () => {
    const css = readFileSync(join(import.meta.dirname, "components.css"), "utf8").replace(
      /\/\*[\s\S]*?\*\//g,
      "",
    );
    expect(css.match(/#[0-9a-f]{3,8}\b/gi) ?? []).toEqual([]);
    expect(css.match(/\b(rgba?|hsla?|oklch|color-mix)\(/gi) ?? []).toEqual([]);
    expect(css.match(/font-family\s*:/gi) ?? []).toEqual([]);
  });

  it("tema katmanları: bileşenler ham palete (--palette-*) doğrudan bağlanmaz", () => {
    const css = readFileSync(join(import.meta.dirname, "components.css"), "utf8");
    expect(css.match(/var\(--palette-[a-z-]+\)/g) ?? []).toEqual([]);
  });

  it("backdrop-filter desteklenmezse cam yüzeyler opak zemine düşer", () => {
    const tokens = readFileSync(join(import.meta.dirname, "tokens.css"), "utf8");
    const css = readFileSync(join(import.meta.dirname, "components.css"), "utf8");
    const fallback = tokens.match(/@supports not \(\(backdrop-filter[^{]+\{([\s\S]*?)\n\}/)?.[1] ?? "";
    for (const v of ["--glass-bg", "--glass-bg-strong", "--glass-bg-bar", "--glass-bg-panel"]) {
      expect(fallback, v).toMatch(new RegExp(`${v}:\\s*#[0-9a-f]{6};`, "i"));
    }
    // Her cam kuralı bulanıklığı ve zemini değişkenden alır
    for (const rule of `${tokens}\n${css}`.match(/[^{}]+\{[^{}]*backdrop-filter[^{}]*\}/g) ?? []) {
      expect(rule).toMatch(/backdrop-filter:\s*var\(--glass-blur/);
      expect(rule).toMatch(/background:\s*var\(--glass-bg/);
    }
  });
});
