import { describe, expect, it } from "vitest";
import { wordLists } from "../src/lib/lists";

/** Un elemento de lista como lo copia Word: un párrafo, con la viñeta o el número escritos. */
const item = (mark: string, level: number, text: string) =>
  `<p class=MsoListParagraph style='margin-left:36.0pt;text-indent:-18.0pt;\nmso-list:l0 level${level} lfo1'><![if !supportLists]><span style='font-family:Symbol'><span style='mso-list:Ignore'>${mark}<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp; </span></span></span><![endif]>${text}<o:p></o:p></p>`;
/** Lo que queda, sin lo que el editor no mira. */
const lists = (...html: string[]) =>
  wordLists(`<html><body><!--StartFragment-->${html.join("\n")}<!--EndFragment--></body></html>`)
    .replace(/<!--.*?-->|<\/?(?:o:p|span)[^>]*>|<p[^>]*>|<\/p>|\n/g, "");

describe("pegar de Word", () => {
  it("las viñetas, los números y lo que cuelga entran como listas", () => {
    expect(lists(item("·", 1, "Pan"), item("o", 2, "Integral"), item("§", 3, "De ayer"), item("·", 1, "Vino"))).toBe(
      "<ul><li>Pan<ul><li>Integral<ul><li>De ayer</li></ul></li></ul></li><li>Vino</li></ul>"
    );
    expect(lists(item("1.", 1, "Uno"), item("a)", 2, "Dentro"), item("2.", 1, "Dos"))).toBe("<ol><li>Uno<ol><li>Dentro</li></ol></li><li>Dos</li></ol>");
  });

  it("cada lista es la suya, y la que sigue tras un párrafo sigue contando", () => {
    expect(lists(item("·", 1, "Pan"), item("1.", 1, "Uno"), "<p>Aparte</p>", item("2.", 1, "Dos"))).toBe(
      '<ul><li>Pan</li></ul><ol><li>Uno</li></ol>Aparte<ol start="2"><li>Dos</li></ol>'
    );
  });

  it("copiadas solo las de dentro, son una lista", () => {
    expect(lists(item("o", 2, "Integral"), item("o", 2, "Blanco"), item("·", 1, "Vino"))).toBe("<ul><li>Integral</li><li>Blanco</li></ul><ul><li>Vino</li></ul>");
  });

  it("lo que no es de Word no se toca", () => {
    const html = "<meta charset='utf-8'><ul><li>Uno</ul>";
    expect(wordLists(html)).toBe(html);
  });
});
