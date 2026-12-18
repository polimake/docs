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
    const doc = markdownToDoc("```js\nconst a = 1;\n```\n\n![logo](https://x.test/a.png)");
    const texto = JSON.stringify(doc);
    expect(texto).toContain("const a = 1;");
    expect(texto).toContain("https://x.test/a.png");
    expect(texto).not.toContain('"codeBlock"');
    expect(texto).not.toContain('"image"');
  });

  it("HTML (Word) a bloques", () => {
    expect(htmlToDoc("<h1>Título</h1><p>Hola</p>").map((b) => b.type)).toEqual(["heading", "paragraph"]);
  });
});
