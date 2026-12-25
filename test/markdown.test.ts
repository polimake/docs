/**
 * Markdown de ida y vuelta: un `.md` abierto en el editor y guardado sin tocar
 * vuelve igual. Lo escribe así la IA (`documento_crear`) y casi todo el mundo;
 * si guardar cambiase cada lista, cada tabla o el final del fichero, cada
 * documento abierto quedaría «cambiado» sin haberlo tocado nadie.
 * Venía del escritorio (`editor-de-studio/markdown.test.ts`, con Plate).
 */
import { describe, expect, it } from "vitest";
import { EMPTY_DOC, docOf, docToMarkdown, markdownToDoc } from "../src/headless";
import { bareLinks, tidyMarkdown } from "../src/lib/markdown";

/** Lo que hace el escritorio: abrir el `.md` en el editor y guardarlo. */
const idaYVuelta = (md: string) => docToMarkdown(markdownToDoc(md));

describe("Markdown de ida y vuelta", () => {
  it("lo que escribe la IA vuelve igual al guardarlo sin tocar", () => {
    const md = [
      "## Para el lanzamiento",
      "",
      "Un **texto** con *cursiva*, ~~tachado~~, `código` y [un enlace](https://polimake.com).",
      "",
      "- uno",
      "- dos",
      "  - dentro",
      "",
      "1. primero",
      "2. segundo",
      "",
      "- [ ] pendiente",
      "- [x] hecho",
      "",
      "> una cita",
      "",
      // Las tablas, alineadas como las escribe remark-gfm.
      "| Canal     | Cuándo |",
      "| --------- | ------ |",
      "| Instagram | martes |",
      "",
      "---",
      "",
      "Fin",
      "",
    ].join("\n");
    expect(idaYVuelta(md)).toBe(md);
  });

  it("cada bloque es el del editor: título, lista, tareas, tabla", () => {
    const doc = markdownToDoc("# Uno\n\n- a\n- [x] b\n\n| x |\n| - |\n| 1 |\n");
    expect(doc.map((b) => b.type)).toEqual(["heading", "bulletList", "taskList", "table"]);
  });

  it("vacío se abre con un párrafo donde escribir y se guarda vacío", () => {
    expect(docOf(markdownToDoc(""))).toEqual({ type: "doc", content: EMPTY_DOC });
    expect(idaYVuelta("")).toBe("");
  });

  it("el BOM del principio no entra en el documento", () => {
    expect(JSON.stringify(markdownToDoc("﻿Hola\n"))).not.toContain("﻿");
    expect(idaYVuelta("﻿\n\n")).toBe("");
  });

  it("los párrafos vacíos no dejan líneas de más ni &nbsp; en el fichero", () => {
    const p = (text?: string) => (text ? { type: "paragraph", content: [{ type: "text", text }] } : { type: "paragraph" });
    expect(docToMarkdown([p(), p("Uno"), p(), p(), p("Dos"), p()])).toBe("Uno\n\nDos\n");
  });

  it("no se le pone título: lo que hay es lo que se guarda", () => {
    expect(idaYVuelta("Solo un párrafo.\n")).toBe("Solo un párrafo.\n");
  });

  it.each([
    ["con lenguaje y líneas en blanco dentro", "Antes\n\n```js\nuno\n\n\n\n  dos\n&nbsp;\n```\n\nDespués\n"],
    ["con la información entera de la valla", "```ts title=\"a.ts\"\nx\n```\n"],
    ["con otra valla dentro", "````md\n```js\na\n```\n````\n"],
    ["con Markdown dentro, que es código", "```\n![a](https://x.test/a.png) **b** <i> &amp; 1 * 2\n# c\n```\n"],
    ["vacío", "```\n```\n"],
    ["en una cita", "> ```\n> a\n> ```\n"],
  ])("un bloque de código %s vuelve igual", (_caso, md) => {
    expect(idaYVuelta(md)).toBe(md);
    // Y otra vez: no se va cambiando con cada guardado.
    expect(idaYVuelta(idaYVuelta(md))).toBe(md);
  });

  it("un bloque de código dentro de una lista conserva su código", () => {
    const doc = markdownToDoc("- uno\n\n  ```sh\n  a\n\n    b\n  ```\n\n- dos\n");
    expect(JSON.stringify(doc)).toContain(JSON.stringify("a\n\n  b"));
    expect(markdownToDoc(docToMarkdown(doc))).toEqual(doc);
  });

  it.each([
    ["un párrafo detrás de una sublista", "- a\n  1. uno\n  2. dos\n\n  Otro párrafo\n- b\n"],
    ["varios párrafos en una numerada", "1. uno\n\n   dos\n\n   tres\n2. b\n"],
    ["código en una numerada, sin ganar espacios", "10. uno\n    ```sh\n    a\n      b\n    ```\n\n    fin\n11. dos\n"],
    ["código que parece una lista", "1. a\n   ```\n   1. x\n   2. y\n   ```\n2. b\n"],
    ["el formato en una numerada", "1. **a** y `b`\n   - *c*\n2. [d](https://x.test)\n"],
    ["el formato detrás de un código o de una sublista", "- a\n  ```\n  x\n  ```\n\n  **b** y `c`\n- d\n  - e\n\n  *f*\n"],
    ["las listas con letras", "a. uno\nb. dos\n"],
  ])("listas: %s", (_caso, md) => {
    expect(idaYVuelta(md)).toBe(md);
  });

  it("listas: una casilla en una numerada no se pierde", () => {
    const doc = markdownToDoc("1. [ ] a\n2. [x] **b**\n");
    expect(JSON.stringify(doc)).toContain("[ ] ");
    expect(JSON.stringify(doc)).toContain("[x] ");
    expect(markdownToDoc(docToMarkdown(doc))).toEqual(doc);
  });

  it("un `[` o un `![` sin cerrar no se lleva el enlace o la imagen de detrás", () => {
    expect(bareLinks("[nota [https://x.test](https://x.test)")).toBe("[nota https://x.test");
    expect(idaYVuelta("![uno ![dos](https://x.test/a.png)\n")).toBe("!\\[uno [dos](https://x.test/a.png)\n");
    // Con el suyo escapado, el texto sigue entero.
    expect(idaYVuelta("![a \\[b\\]](https://x.test/a.png)\n")).toBe("[a \\[b\\]](https://x.test/a.png)\n");
  });

  it("una línea de miles de `[` no lo deja parado", () => {
    const antes = performance.now();
    bareLinks("[".repeat(80_000));
    expect(performance.now() - antes).toBeLessThan(1000);
  });

  it("una dirección larguísima sola se queda como estaba", () => {
    const md = `https://x.test/${"a".repeat(3000)}\n`;
    expect(idaYVuelta(md)).toBe(md);
  });

  it.each(["# no", "- no", "+ no", "1. no", "2024) no", "D. Juan", "iv. no", "---", "- - -", "    no", "\tno", "  # no", "a\n- b", "a\n1. b\n1. c", "a\n# b", "a\n---", "a\n==="])(
    "«%s» escrito como texto sigue siendo texto al volver a abrirlo",
    (text) => {
      const lines = text.split("\n").flatMap((line, i) => [...(i ? [{ type: "hardBreak" }] : []), { type: "text", text: line }]);
      const paragraph = { type: "paragraph", content: lines };
      for (const doc of [[paragraph], [{ type: "blockquote", content: [paragraph] }]]) expect(markdownToDoc(docToMarkdown(doc))).toEqual(doc);
    }
  );

  it("uno largo se lee en un momento", () => {
    const part = "## Parte\n\nUn párrafo con **negrita**.\n\n- uno\n- dos\n\n- [ ] tarea\n\n| a |\n| - |\n| 1 |\n\n";
    const from = performance.now();
    // 400 KB. Repasando en cada bloque todo lo que quedaba, eran decenas de segundos.
    markdownToDoc(part.repeat(4_500));
    expect(performance.now() - from).toBeLessThan(20_000);
  }, 60_000);

  it("solo se escapa lo que hace falta", () => {
    const md = "Sr. Pepe, 1.5 kg de -x- y #hola\naño\n2024. Fin\n\n| 1. a | - b |\n| ---- | --- |\n| # c  | 2)  |\n";
    expect(idaYVuelta(md)).toBe(md);
  });

  it.each([
    ["una nota destacada", "> [!NOTE]\n> Una **nota**\n>\n> - a\n> - b\n\nFin\n", "callout"],
    ["un desplegable", "Antes\n\n<details>\n<summary>El *título*</summary>\n\nDentro\n\n- a\n\n</details>\n\nFin\n", "toggle"],
    ["un desplegable sin nada dentro", "<details>\n<summary>Título</summary>\n\n</details>\n", "toggle"],
    ["uno dentro de otro", "<details>\n<summary>A</summary>\n\n<details>\n<summary>B</summary>\n\n> [!NOTE]\n> b\n\n</details>\n\na\n\n</details>\n", "toggle"],
  ])("%s lo sigue siendo al volver a abrirlo", (_caso, md, type) => {
    expect(markdownToDoc(md).map((block) => block.type)).toContain(type);
    expect(idaYVuelta(md)).toBe(md);
  });

  it("una nota o una cita vacías se abren con un párrafo donde escribir", () => {
    for (const type of ["callout", "blockquote"]) {
      const doc = [{ type, content: [{ type: "paragraph" }] }];
      expect(markdownToDoc(docToMarkdown(doc))).toEqual(doc);
    }
  });

  it("tidyMarkdown: un salto de línea al final, o nada", () => {
    expect(tidyMarkdown("\n\nA\n\n\n\nB\n\n")).toBe("A\n\nB\n");
    expect(tidyMarkdown("&nbsp;\n\n")).toBe("");
  });
});
