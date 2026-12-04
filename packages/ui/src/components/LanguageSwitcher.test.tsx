import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LanguageSwitcher } from "./LanguageSwitcher.tsx";

const noop = () => {};

describe("LanguageSwitcher", () => {
  it("tek dilli tenant'ta hiçbir şey çizmez", () => {
    expect(
      renderToStaticMarkup(<LanguageSwitcher label="Dil" locales={["tr"]} value="tr" onChange={noop} />),
    ).toBe("");
  });

  it("her dil için etiketli bir radio çizer; seçili dil işaretli", () => {
    const html = renderToStaticMarkup(
      <LanguageSwitcher label="Dil" locales={["tr", "en"]} value="en" onChange={noop} />,
    );
    expect(html).toContain("<fieldset");
    expect(html).toContain("<legend");
    expect(html).toContain(">Dil<");
    expect(html.match(/type="radio"/g)).toHaveLength(2);
    // Dil adları kendi dilinde, lang özniteliğiyle
    expect(html).toMatch(/lang="tr"[^>]*>Türkçe</);
    expect(html).toMatch(/lang="en"[^>]*>English</);
    expect(html).toMatch(/<input[^>]*checked=""[^>]*value="en"/);
    expect(html).not.toMatch(/<input[^>]*checked=""[^>]*value="tr"/);
  });
});
