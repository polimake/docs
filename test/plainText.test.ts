import { getSchema } from "@tiptap/core";
import { expect, it } from "vitest";
import { markdownToDoc } from "../src/index";
import { docOf } from "../src/lib/doc";
import { buildBlockEditorExtensions } from "../src/lib/extensions";
import { plainTextOf } from "../src/lib/plainText";

const schema = getSchema(buildBlockEditorExtensions({ placeholder: "", taskLabel: "" }));
const docFrom = (md: string) => schema.nodeFromJSON(docOf(markdownToDoc(md)));
const all = (md: string) => {
  const doc = docFrom(md);
  return plainTextOf(doc.slice(0, doc.content.size));
};
/** Lo que se copia al elegir ese texto con el ratón. */
const picked = (md: string, text: string) => {
  const doc = docFrom(md);
  let from = -1;
  doc.descendants((node, pos) => void (node.isText && node.text!.includes(text) && (from = pos + node.text!.indexOf(text))));
  return plainTextOf(doc.slice(from, from + text.length, true));
};

it("lo copiado se lee como texto: la tabla por filas, las tareas con su marca y los enlaces con su dirección", () => {
  expect(all("# Título\n\nMira [la web](https://ejemplo.com/a) y https://otra.com\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\n- [x] Hecha\n- [ ] Sin hacer\n\n---\n\nFin\n")).toBe(
    "Título\n\nMira la web (https://ejemplo.com/a) y https://otra.com\n\na\tb\n1\t2\n\n[x] Hecha\n[ ] Sin hacer\n\n---\n\nFin"
  );
  expect(all("3. Tres\n4. Cuatro\n   - Dentro\n")).toBe("3. Tres\n4. Cuatro\n   - Dentro");
  expect(all("```\na\n\n  b\n```\n")).toBe("a\n\n  b");
});

it("una palabra elegida es esa palabra, sin lo que la envuelve", () => {
  expect(picked("- [ ] Comprar pan\n", "pan")).toBe("pan");
  expect(picked("| a | b |\n| - | - |\n| uno dos | 2 |\n", "dos")).toBe("dos");
  expect(picked("Mira [la web](https://ejemplo.com/a)\n", "web")).toBe("web");
});
