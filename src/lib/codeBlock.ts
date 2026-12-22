import { CodeBlock } from "@tiptap/extension-code-block";
import { CODE_BLOCK_CLASS } from "./codeBlockClass";

/** Una valla más larga que cualquiera de las que lleve dentro el código. */
function fenceFor(code: string): string {
  const longest = Math.max(0, ...(code.match(/`{3,}/g) ?? []).map((run) => run.length));
  return "`".repeat(Math.max(3, longest + 1));
}

/**
 * El bloque de código de Tiptap, con el aspecto de la hoja. El Markdown vuelve
 * con su lenguaje y sus líneas, también si dentro hay otra valla o está vacío.
 */
export const StudioCodeBlock = CodeBlock.extend({
  renderMarkdown: (node) => {
    const code = (node.content ?? []).map((child) => child.text ?? "").join("");
    const fence = fenceFor(code);
    return `${fence}${node.attrs?.language ?? ""}\n${code ? `${code}\n` : ""}${fence}`;
  },
}).configure({
  enableTabIndentation: true,
  tabSize: 2,
  HTMLAttributes: { class: CODE_BLOCK_CLASS, "data-slot": "studio-block-node", "data-variant": "codeBlock" },
});
