import { generateJSON, getSchema, resolveExtensions, type JSONContent } from "@tiptap/core";
import { MarkdownManager } from "@tiptap/markdown";
import { buildBlockEditorExtensions } from "./extensions";
import { docOf, type BlockDoc } from "./doc";
import { tidyMarkdown, withoutBom } from "./markdown";

/**
 * El editor de Docs sin pintar: pasar Markdown o HTML a bloques y bloques a
 * Markdown con el MISMO catálogo que el editor (importar un .md o un Word,
 * descargar un .md, abrir un documento del editor anterior). Lo que sale es lo
 * que el editor sabe pintar, y el Markdown es el mismo que escribe al guardar.
 */
function build() {
  const extensions = buildBlockEditorExtensions({ placeholder: "", taskLabel: "" });
  return {
    extensions,
    markdown: new MarkdownManager({ extensions: resolveExtensions(extensions) }),
    nodes: getSchema(extensions).nodes,
  };
}

/** Se monta la primera vez que hace falta, y una sola. */
let built: ReturnType<typeof build> | undefined;
const headless = () => (built ??= build());

const FENCE = /^(```|~~~)[^\n]*\n([\s\S]*?)\n?\1[ \t]*$/gm;
// La dirección admite un nivel de paréntesis, como en Markdown: `(a(b)c)`.
const IMAGE = /!\[([^\]\n]*)\]\(\s*<?([^\s()<>]*(?:\([^\s()]*\)[^\s()<>]*)*)>?(?:\s+"[^"]*")?\s*\)/g;

/**
 * Lo que el Markdown trae y el catálogo de Docs no tiene pasa a algo que sí
 * pinta, sin perder el texto (si no, el conversor lo tira o lo deja suelto):
 *   • un bloque de código → un párrafo por línea, en letra de código;
 *   • una imagen → un enlace a su dirección (una foto de fuera no se incrusta:
 *     las del documento son bloques de Media, que se ponen desde el editor);
 *     sin dirección http(s), solo su texto.
 */
function toCatalogue(text: string): string {
  return text
    .replace(FENCE, (_match, _fence: string, body: string) =>
      body
        .split(/\r?\n/)
        .filter((line) => line.trim())
        .map((line) => `\`\` ${line.replace(/\s+$/, "")} \`\``)
        .join("\n\n")
    )
    .replace(IMAGE, (_match, alt: string, url: string) => {
      const label = alt.trim();
      if (!/^https?:\/\//i.test(url)) return label;
      return `[${label || url}](${url})`;
    });
}

/** Lo que quede en línea suelto en el primer nivel, dentro de un párrafo. */
function wrapLooseInline(blocks: JSONContent[]): BlockDoc {
  const { nodes } = headless();
  const out: BlockDoc = [];
  let run: JSONContent[] = [];
  const flush = () => {
    if (run.length) out.push({ type: "paragraph", content: run });
    run = [];
  };
  for (const block of blocks) {
    const type = block.type ? nodes[block.type] : undefined;
    if (!type) continue;
    if (type.isInline) run.push(block);
    else {
      flush();
      out.push(block);
    }
  }
  flush();
  return out;
}

export function markdownToDoc(text: string): BlockDoc {
  return wrapLooseInline(headless().markdown.parse(toCatalogue(withoutBom(text))).content ?? []);
}

export function docToMarkdown(doc: BlockDoc): string {
  return tidyMarkdown(headless().markdown.serialize(docOf(doc)));
}

export function htmlToDoc(html: string): BlockDoc {
  return generateJSON(html, headless().extensions).content ?? [];
}
