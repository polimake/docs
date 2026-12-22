import { describe, expect, it } from "vitest";
import { DOC_SCHEMA_VERSION, EMPTY_DOC, docOf, docToMarkdown, htmlToDoc, markdownToDoc } from "../src/headless";

describe("formato y conversores", () => {
  it("v2 = bloques de Tiptap; un documento vacío es un párrafo", () => {
    expect(DOC_SCHEMA_VERSION).toBe(2);
    expect(docOf([])).toEqual({ type: "doc", content: EMPTY_DOC });
  });

  it("Markdown de ida y vuelta con el catálogo del editor", () => {
    const md = "## Guion\n\nTexto con **negrita** y [enlace](https://polimake.com).\n\n- uno\n- dos\n\n> cita";
    const doc = markdownToDoc(md);
    expect(doc.map((b) => b.type)).toEqual(["heading", "paragraph", "bulletList", "blockquote"]);
    const vuelta = docToMarkdown(doc);
    expect(vuelta).toContain("## Guion");
    expect(vuelta).toContain("**negrita**");
    expect(vuelta).toContain("[enlace](https://polimake.com)");
    expect(markdownToDoc(vuelta)).toEqual(doc);
  });

  it("lo que el catálogo no tiene pasa a algo que sí pinta, sin perder el texto", () => {
    const texto = JSON.stringify(markdownToDoc("![logo](https://x.test/a.png)"));
    expect(texto).toContain("https://x.test/a.png");
    expect(texto).not.toContain('"image"');
  });

  it("un bloque de código entra como tal, con su lenguaje", () => {
    expect(markdownToDoc("```js\nconst a = 1;\n```")).toEqual([
      { type: "codeBlock", attrs: { language: "js" }, content: [{ type: "text", text: "const a = 1;" }] },
    ]);
    expect(htmlToDoc("<pre><code>a\n  b</code></pre>").map((b) => b.type)).toEqual(["codeBlock"]);
  });

  it("HTML (Word) a bloques", () => {
    expect(htmlToDoc("<h1>Título</h1><p>Hola</p>").map((b) => b.type)).toEqual(["heading", "paragraph"]);
  });

  it("una tabla sin cabecera no gana una fila en blanco", () => {
    const md = "|  |  |\n| --- | --- |\n| a | b |\n";
    const [table] = markdownToDoc(md);
    expect(table!.content).toHaveLength(1);
    expect(docToMarkdown([table!]).split("\n")).toHaveLength(4);
    expect(markdownToDoc(docToMarkdown([table!]))).toEqual([table]);
  });

  it("la alineación de una columna va y vuelve", () => {
    const doc = markdownToDoc("| a | b |\n| :-: | --: |\n| 1 | 2 |\n");
    expect(docToMarkdown(doc)).toMatch(/\| :-+: \| -+: \|/);
    expect(markdownToDoc(docToMarkdown(doc))).toEqual(doc);
  });

  it("una dirección suelta se queda suelta", () => {
    const vuelta = (md: string) => docToMarkdown(markdownToDoc(md));
    for (const md of ["Ver https://polimake.com/a_b.\n", "three@0.180.0 y a@b.es, fin\n", "`[https://a.es](https://a.es)`\n", "[otra](https://a.es)\n"]) {
      expect(vuelta(md)).toBe(md);
    }
    // Pegada a otra cosa, entre <>: sigue siendo el mismo enlace.
    const pegada = markdownToDoc("a[https://a.es](https://a.es)b\n");
    expect(docToMarkdown(pegada)).toBe("a<https://a.es>b\n");
    expect(markdownToDoc(docToMarkdown(pegada))).toEqual(pegada);
  });

  it("un comentario de HTML en sus líneas se conserva entero", () => {
    const md = "# A\n\n<!--\n## Dentro\n\n- **x** <b>\n-->\n\nFin\n";
    const doc = markdownToDoc(md);
    expect(doc.map((b) => b.type)).toEqual(["heading", "htmlComment", "paragraph"]);
    expect(docToMarkdown(doc)).toBe(md);
  });
});
