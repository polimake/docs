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

  it("en «2.1.» cuenta el último, y valen «(3)», «1-» y «iv.»", () => {
    expect(lists(item("2.", 1, "Dos"), item("2.1.", 2, "Dentro"), item("2.2.", 2, "Más"))).toBe('<ol start="2"><li>Dos<ol><li>Dentro</li><li>Más</li></ol></li></ol>');
    for (const mark of ["(1)", "1-", "1", "iv.", "ñ)", "A.1."]) expect(lists(item(mark, 1, "Uno"))).toBe("<ol><li>Uno</li></ol>");
  });

  it.each(["Artículo 1.", "Cláusula 1ª", "Paso 1", "1.º", "Sec.1", "aa)"])("lo que Word numera con palabras (%s) se queda escrito", (mark) => {
    expect(lists(item("·", 1, "Pan"), item(mark, 1, "Uno"), item("a)", 2, "Dentro"))).toBe(`<ul><li>Pan</li></ul>${mark} Uno<ol><li>Dentro</li></ol>`);
  });

  it("una viñeta de cualquier fuente sigue siendo una viñeta", () => {
    for (const mark of ["·", "o", "§", "Ø", "ü", "v", "-", "=>", ""]) expect(lists(item(mark, 1, "Pan"))).toBe("<ul><li>Pan</li></ul>");
  });

  it("copiadas solo las de dentro, son una lista", () => {
    expect(lists(item("o", 2, "Integral"), item("o", 2, "Blanco"), item("·", 1, "Vino"))).toBe("<ul><li>Integral</li><li>Blanco</li></ul><ul><li>Vino</li></ul>");
  });

  it("lo que no es de Word no se toca", () => {
    const html = "<meta charset='utf-8'><ul><li>Uno</ul>";
    expect(wordLists(html)).toBe(html);
  });
});
