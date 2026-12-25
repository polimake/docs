import { Node, mergeAttributes, type KeyboardShortcutCommand } from "@tiptap/core";
import { startOf } from "./markdown";

const COMMENT = /^<!--[\s\S]*?-->[ \t]*(?:\n|$)/;

/**
 * Un comentario de HTML (`<!-- … -->`) que ocupa sus propias líneas. No es del
 * catálogo: solo viene en un `.md`, se ve en gris, no se edita y se guarda como estaba.
 */
export const HtmlComment = Node.create({
  name: "htmlComment",
  group: "block",
  atom: true,
  // Elegida, lo siguiente que se teclea la sustituía.
  selectable: false,
  addAttributes: () => ({ text: { default: "", rendered: false } }),
  parseHTML: () => [{ tag: "div[data-html-comment]", getAttrs: (el) => ({ text: el.textContent ?? "" }) }],
  renderHTML: ({ node, HTMLAttributes }) => [
    "div",
    mergeAttributes(HTMLAttributes, {
      "data-html-comment": "",
      class: "my-2 max-h-32 overflow-y-auto whitespace-pre-wrap font-mono text-xs text-muted-foreground",
    }),
    String(node.attrs.text),
  ],
  renderText: () => "",
  // Retroceso justo debajo, o Supr justo encima, tampoco se la llevan: como mucho, la línea vacía de al lado.
  addKeyboardShortcuts() {
    const beside = (side: "nodeBefore" | "nodeAfter"): KeyboardShortcutCommand => ({ editor }) => {
      const { doc, selection } = editor.state;
      const { $from, empty } = selection;
      const size = $from.parent.content.size;
      if (!empty || !$from.parent.isTextblock || $from.parentOffset !== (side === "nodeBefore" ? 0 : size)) return false;
      const edge = side === "nodeBefore" ? $from.before() : $from.after();
      if (doc.resolve(edge)[side]?.type !== this.type) return false;
      return size > 0 || editor.commands.deleteNode($from.parent.type);
    };
    const [back, forward] = [beside("nodeBefore"), beside("nodeAfter")];
    return { Backspace: back, "Mod-Backspace": back, "Shift-Backspace": back, Delete: forward, "Mod-Delete": forward };
  },
  markdownTokenName: "htmlComment",
  markdownTokenizer: {
    name: "htmlComment",
    level: "block",
    start: startOf("<!--"),
    tokenize: (src: string) => {
      const raw = COMMENT.exec(src)?.[0];
      return raw ? { type: "htmlComment", raw, text: raw.trimEnd() } : undefined;
    },
  },
  parseMarkdown: (token, helpers) => helpers.createNode("htmlComment", { text: token.text ?? "" }),
  renderMarkdown: (node) => String(node.attrs?.text ?? ""),
});
