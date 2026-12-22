import { describe, expect, it } from "vitest";
import { getSchema } from "@tiptap/core";
import { Node } from "@tiptap/pm/model";
import { colorsOf, languageLabel } from "../src/lib/codeColors";
import { buildBlockEditorExtensions } from "../src/lib/extensions";
import { findMatches } from "../src/lib/search";
import { docOf, markdownToDoc } from "../src/headless";

const schema = getSchema(buildBlockEditorExtensions({ placeholder: "", taskLabel: "" }));
const doc = (md: string) => Node.fromJSON(schema, docOf(markdownToDoc(md)));

describe("buscar", () => {
  it("sin mayúsculas, con tildes, a través del formato y en tablas", () => {
    const d = doc("Sí, si. **S**i\n\n| si | b |\n| --- | --- |\n| c | SI |\n");
    const found = findMatches(d, "si");
    expect(found.map(({ from, to }) => d.textBetween(from, to))).toEqual(["si", "Si", "si", "SI"]);
    expect(findMatches(d, "")).toEqual([]);
  });
});

describe("colores del código", () => {
  it("cada trozo en su sitio, y sin lenguaje nada", () => {
    const [con, sin, raro] = ["```js\nconst a = 'b';\n```", "```\nconst a\n```", "```noexiste\nconst a\n```"].map((md) => doc(md).firstChild!);
    expect(colorsOf(con!).map((s) => con!.textContent.slice(s.from, s.to))).toEqual(["const", "'b'"]);
    expect(colorsOf(sin!)).toEqual([]);
    expect(colorsOf(raro!)).toEqual([]);
    expect(languageLabel("tsx")).toBe("TypeScript");
    expect(languageLabel("noexiste")).toBe("noexiste");
  });
});
