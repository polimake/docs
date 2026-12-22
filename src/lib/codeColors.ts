import { Extension } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { Node as PMNode } from "@tiptap/pm/model";
import { common, createLowlight } from "lowlight";

const lowlight = createLowlight(common);

/** Los que se ofrecen en el menú; un `.md` puede traer cualquier otro. */
export const CODE_LANGUAGES: { id: string; label: string; aliases?: string[] }[] = [
  { id: "bash", label: "Bash", aliases: ["sh", "shell", "zsh"] },
  { id: "css", label: "CSS" },
  { id: "html", label: "HTML", aliases: ["xml", "svg"] },
  { id: "js", label: "JavaScript", aliases: ["javascript", "jsx", "mjs"] },
  { id: "json", label: "JSON" },
  { id: "md", label: "Markdown", aliases: ["markdown"] },
  { id: "php", label: "PHP" },
  { id: "python", label: "Python", aliases: ["py"] },
  { id: "sql", label: "SQL" },
  { id: "ts", label: "TypeScript", aliases: ["typescript", "tsx"] },
  { id: "yaml", label: "YAML", aliases: ["yml"] },
];

/** El nombre con el que se enseña un lenguaje. */
export function languageLabel(language: string): string {
  const id = language.toLowerCase();
  return CODE_LANGUAGES.find((l) => l.id === id || l.aliases?.includes(id))?.label ?? language;
}

/** Los colores son los del tema: valen en claro y en oscuro. */
const COLORS: [RegExp, string][] = [
  [/^(comment|quote|meta)/, "text-muted-foreground"],
  [/^(string|regexp|addition|symbol)/, "text-success-text"],
  [/^(number|literal|bullet)/, "text-warning-text"],
  [/^(title|section|name|selector|type|class)/, "font-semibold"],
  [/^(keyword|built_in|attr|property|tag|variable|deletion)/, "text-info dark:text-brand-blue-on-night"],
];
const colorOf = (classes: string[]) => {
  for (const name of classes) {
    const color = COLORS.find(([scope]) => scope.test(name.replace("hljs-", "")))?.[1];
    if (color) return color;
  }
  return null;
};

interface Span {
  from: number;
  to: number;
  class: string;
}
type HastNode = { type: string; value?: string; properties?: { className?: unknown }; children?: HastNode[] };

/** Más largo que esto, sin colores: se repasa entero en cada tecla. */
const LONGEST = 20_000;

/** Lo ya pintado de cada bloque: el que no cambia es el mismo nodo. */
const painted = new WeakMap<PMNode, Span[]>();

export function colorsOf(block: PMNode): Span[] {
  const known = painted.get(block);
  if (known) return known;
  const spans: Span[] = [];
  const language = String(block.attrs.language ?? "").toLowerCase();
  if (language && block.content.size <= LONGEST && lowlight.registered(language)) {
    let at = 0;
    const walk = (node: HastNode, color: string | null) => {
      if (node.type === "text") {
        const end = at + (node.value?.length ?? 0);
        if (color) spans.push({ from: at, to: end, class: color });
        at = end;
        return;
      }
      const own = Array.isArray(node.properties?.className) ? colorOf(node.properties.className as string[]) : null;
      for (const child of node.children ?? []) walk(child, own ?? color);
    };
    walk(lowlight.highlight(language, block.textContent) as HastNode, null);
  }
  painted.set(block, spans);
  return spans;
}

function decorate(doc: PMNode): DecorationSet {
  const all: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name === "codeBlock") for (const s of colorsOf(node)) all.push(Decoration.inline(pos + 1 + s.from, pos + 1 + s.to, { class: s.class }));
    return !node.isTextblock;
  });
  return DecorationSet.create(doc, all);
}

/** Colorea los bloques de código con lenguaje. Solo pinta: el documento no cambia. */
export const CodeColors = Extension.create({
  name: "studioCodeColors",
  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        state: {
          init: (_config, state) => decorate(state.doc),
          apply(tr, prev, before, after) {
            if (!tr.docChanged) return prev;
            // Tecleando fuera de un bloque de código solo se corren de sitio.
            const touchesCode = [before, after].some((s) => s.selection.$from.parent.type.spec.code);
            const typing = !touchesCode && tr.steps.length === 1 && before.doc.childCount === after.doc.childCount && tr.selection.empty;
            const same = typing && before.selection.$from.sameParent(before.selection.$to);
            return same ? prev.map(tr.mapping, tr.doc) : decorate(tr.doc);
          },
        },
        props: {
          decorations(state) {
            return this.getState(state);
          },
        },
      }),
    ];
  },
});
