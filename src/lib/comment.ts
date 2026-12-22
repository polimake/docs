import { Node, mergeAttributes } from "@tiptap/core";

const COMMENT = /^<!--[\s\S]*?-->[ \t]*(?:\n|$)/;

/**
 * Un comentario de HTML (`<!-- … -->`) que ocupa sus propias líneas. No es del
 * catálogo: solo viene en un `.md`, se ve en gris, no se edita y se guarda como estaba.
 */
export const HtmlComment = Node.create({
  name: "htmlComment",
  group: "block",
  atom: true,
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
  markdownTokenName: "htmlComment",
  markdownTokenizer: {
    name: "htmlComment",
    level: "block",
    start: (src: string) => (src.startsWith("<!--") ? 0 : src.indexOf("\n<!--") + 1 || -1),
    tokenize: (src: string) => {
      const raw = COMMENT.exec(src)?.[0];
      return raw ? { type: "htmlComment", raw, text: raw.trimEnd() } : undefined;
    },
  },
  parseMarkdown: (token, helpers) => helpers.createNode("htmlComment", { text: token.text ?? "" }),
  renderMarkdown: (node) => String(node.attrs?.text ?? ""),
});
