import type * as React from "react";
import { Extension, Node, mergeAttributes, type Editor, type MarkdownTokenizer, type NodeConfig } from "@tiptap/core";
import { ReactNodeViewRenderer, type ReactNodeViewProps } from "@tiptap/react";
import { TextSelection } from "@tiptap/pm/state";
import { CalloutView, ToggleView } from "../ui/blockViews";
import { startOf } from "./markdown";

/**
 * Los dos bloques propios de Docs que Tiptap no trae: la nota destacada y el
 * desplegable. Los dos envuelven bloques (se ponen con `wrapIn(nombre)`);
 * Retroceso al principio del primero los deshace (el contenido se queda, sin
 * envoltorio).
 *
 * El Markdown no los tiene. Se escriben como en GitHub, que otros programas también
 * entienden: `> [!NOTE]` y `<details>`. Si no, al volver a abrirlo serían una cita y
 * texto suelto.
 */

/** Retroceso al principio del primer bloque de `name`: fuera el envoltorio, y todo lo de dentro se queda. */
function unwrapAtStart(editor: Editor, name: string): boolean {
  const { selection } = editor.state;
  const { $from } = selection;
  if (!selection.empty || $from.parentOffset !== 0 || $from.depth < 2) return false;
  if ($from.node(-1).type.name !== name || $from.index(-1) !== 0) return false;
  const wrapper = $from.node(-1);
  const at = $from.before(-1);
  const index = $from.index(-2);
  if (!$from.node(-2).canReplace(index, index + 1, wrapper.content)) return false;
  const tr = editor.state.tr.replaceWith(at, at + wrapper.nodeSize, wrapper.content);
  editor.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, at + 1)).scrollIntoView());
  return true;
}

/** Un párrafo vacío en `pos`, con el cursor dentro. */
function insertParagraphAt(editor: Editor, pos: number): true {
  const tr = editor.state.tr.insert(pos, editor.schema.nodes.paragraph.create());
  editor.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, pos + 1)).scrollIntoView());
  return true;
}

/** Lo común de los dos envoltorios: un `div[data-type]` con su vista de React. */
const wrapper = (name: string, content: string, view: React.ComponentType<ReactNodeViewProps>) =>
  ({
    name,
    group: "block",
    content,
    defining: true,
    parseHTML: () => [{ tag: `div[data-type="${name}"]` }],
    renderHTML: ({ HTMLAttributes }) => ["div", mergeAttributes(HTMLAttributes, { "data-type": name }), 0],
    addNodeView: () => ReactNodeViewRenderer(view),
  }) satisfies NodeConfig;

/** Lee del Markdown el envoltorio `name`, que empieza por `opening`: su título, si tiene, y lo de dentro. */
const tokenizer = (
  name: string,
  opening: string,
  read: (src: string) => { raw: string; title?: string; inside: string } | undefined
): MarkdownTokenizer => ({
  name,
  level: "block",
  start: startOf(opening),
  tokenize: (src, _tokens, lexer) => {
    const found = read(src);
    return found && { type: name, raw: found.raw, title: lexer.inlineTokens(found.title ?? ""), tokens: lexer.blockTokens(found.inside) };
  },
});

export const Callout = Node.create({
  ...wrapper("callout", "block+", CalloutView),
  addKeyboardShortcuts() {
    return { Backspace: ({ editor }) => unwrapAtStart(editor, this.name) };
  },
  markdownTokenizer: tokenizer("callout", "> [!NOTE]", (src) => {
    const [raw, lines] = /^> \[!NOTE\]\n((?:>.*(?:\n|$))+)/.exec(src) ?? [];
    return raw && lines ? { raw, inside: lines.replace(/^> ?/gm, "") } : undefined;
  }),
  parseMarkdown: (token, h) => h.createNode("callout", {}, h.parseChildren(token.tokens ?? [])),
  renderMarkdown: (node, h) => `[!NOTE]\n${h.renderChildren(node.content ?? [], "\n\n")}`.replace(/^(?=.)/gm, "> ").replace(/^$/gm, ">"),
});

export const Toggle = Node.create({
  // El primer párrafo es el título.
  ...wrapper("toggle", "paragraph block*", ToggleView),
  addKeyboardShortcuts() {
    return {
      Backspace: ({ editor }) => unwrapAtStart(editor, this.name),
      // Intro al final del título de un desplegable CERRADO: el bloque nuevo va
      // después del desplegable, no dentro (no se vería).
      Enter: ({ editor }) => {
        const { selection } = editor.state;
        const { $from } = selection;
        if (!selection.empty || $from.depth < 2) return false;
        if ($from.node(-1).type.name !== this.name || $from.index(-1) !== 0) return false;
        if ($from.parentOffset !== $from.parent.content.size) return false;
        // Abierto o cerrado es de la vista (ui/blockViews.tsx), que lo deja en
        // su `data-open`; el primero es el suyo (uno anidado iría después).
        const dom = editor.view.nodeDOM($from.before(-1));
        const closed = dom instanceof HTMLElement && dom.querySelector("[data-open]")?.getAttribute("data-open") === "false";
        return closed && insertParagraphAt(editor, $from.after(-1));
      },
    };
  },
  markdownTokenizer: tokenizer("toggle", "<details>", (src) => {
    const [opening, title] = /^<details>\n<summary>(.*)<\/summary>\n\n/.exec(src) ?? [];
    if (!opening) return undefined;
    // El cierre es el suyo, no el de uno que lleve dentro.
    let depth = 0;
    for (const tag of src.matchAll(/^<(\/?)details>$/gm)) {
      depth += tag[1] ? -1 : 1;
      if (!depth) return { raw: src.slice(0, tag.index + tag[0].length), title, inside: src.slice(opening.length, tag.index) };
    }
    return undefined;
  }),
  parseMarkdown: (token, h) =>
    h.createNode("toggle", {}, [h.createNode("paragraph", {}, h.parseInline(token.title)), ...h.parseChildren(token.tokens ?? [])]),
  renderMarkdown: ({ content: [title, ...inside] = [] }, h) =>
    [`<details>\n<summary>${h.renderChildren(title?.content ?? []).replace(/\s*\n\s*/g, " ")}</summary>`, ...inside.map((child) => h.renderChildren([child])), "</details>"].join("\n\n"),
});

/**
 * Ctrl/Cmd+Intro sale del bloque (una cita, una tabla, una lista…) a un
 * párrafo nuevo justo debajo; con Mayúsculas, justo encima.
 */
export const ExitBlock = Extension.create({
  name: "studioExitBlock",
  addKeyboardShortcuts() {
    const exit = (editor: Editor, above: boolean) => {
      const { $from } = editor.state.selection;
      return $from.depth >= 1 && insertParagraphAt(editor, above ? $from.before(1) : $from.after(1));
    };
    return {
      "Mod-Enter": ({ editor }) => exit(editor, false),
      "Mod-Shift-Enter": ({ editor }) => exit(editor, true),
    };
  },
});
