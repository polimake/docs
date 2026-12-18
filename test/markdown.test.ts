/**
 * Markdown de ida y vuelta: un `.md` abierto en el editor y guardado sin tocar
 * vuelve igual. Lo escribe así la IA (`documento_crear`) y casi todo el mundo;
 * si guardar cambiase cada lista, cada tabla o el final del fichero, cada
 * documento abierto quedaría «cambiado» sin haberlo tocado nadie.
 * Venía del escritorio (`editor-de-studio/markdown.test.ts`, con Plate).
 */
import { describe, expect, it } from "vitest";
import { EMPTY_DOC, docOf, docToMarkdown, markdownToDoc } from "../src/headless";
import { tidyMarkdown } from "../src/lib/markdown";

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

  it("tidyMarkdown: un salto de línea al final, o nada", () => {
    expect(tidyMarkdown("\n\nA\n\n\n\nB\n\n")).toBe("A\n\nB\n");
    expect(tidyMarkdown("&nbsp;\n\n")).toBe("");
  });
});
