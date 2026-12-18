import type * as React from "react";
import { Extension, Node, mergeAttributes, type Editor, type NodeConfig } from "@tiptap/core";
import { ReactNodeViewRenderer, type ReactNodeViewProps } from "@tiptap/react";
import { TextSelection } from "@tiptap/pm/state";
import { CalloutView, ToggleView } from "../ui/blockViews";

/**
 * Los dos bloques propios de Docs que Tiptap no trae: la nota destacada y el
 * desplegable. Los dos envuelven bloques (se ponen con `wrapIn(nombre)`);
 * Retroceso al principio del primero los deshace (el contenido se queda, sin
 * envoltorio).
 */

/** Retroceso al principio del primer bloque de `name`: sacarlo del envoltorio. */
function unwrapAtStart(editor: Editor, name: string): boolean {
  const { selection } = editor.state;
  const { $from } = selection;
  if (!selection.empty || $from.parentOffset !== 0 || $from.depth < 2) return false;
  if ($from.node(-1).type.name !== name || $from.index(-1) !== 0) return false;
  return editor.commands.lift(name);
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

export const Callout = Node.create({
  ...wrapper("callout", "block+", CalloutView),
  addKeyboardShortcuts() {
    return { Backspace: ({ editor }) => unwrapAtStart(editor, this.name) };
  },
  // Como cita: el Markdown no tiene notas destacadas.
  renderMarkdown: (node, h) =>
    (node.content ?? [])
      .map((child) =>
        h
          .renderChildren([child])
          .split("\n")
          .map((line) => (line.trim() ? `> ${line}` : ">"))
          .join("\n")
      )
      .join("\n>\n"),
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
  // El título y luego lo de dentro, como texto normal.
  renderMarkdown: (node, h) => h.renderChildren(node.content ?? [], "\n\n"),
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
