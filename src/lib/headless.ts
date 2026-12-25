import { generateJSON, getSchema, resolveExtensions, type JSONContent } from "@tiptap/core";
import { MarkdownManager } from "@tiptap/markdown";
import { buildBlockEditorExtensions } from "./extensions";
import { docOf, type BlockDoc } from "./doc";
import { outsideCode, tidyMarkdown, withoutBom } from "./markdown";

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

// La dirección admite un nivel de paréntesis, como en Markdown: `(a(b)c)`. El texto no
// pasa de otro `[`, como en `LINK`.
const IMAGE = /!\[((?:\\.|[^[\]\\\n])*)\]\(\s*<?([^\s()<>]*(?:\([^\s()]*\)[^\s()<>]*)*)>?(?:\s+"[^"]*")?\s*\)/g;

/**
 * Las imágenes del Markdown, que el catálogo de Docs no tiene, pasan a un enlace a
 * su dirección (una foto de fuera no se incrusta: las del documento son bloques
 * de Media, que se ponen desde el editor); sin dirección http(s), solo su texto.
 * Las de dentro de un bloque de código son código.
 */
function toCatalogue(text: string): string {
  return outsideCode(text, (part) =>
    part.replace(IMAGE, (_match, alt: string, url: string) => {
      const label = alt.trim();
      if (!/^https?:\/\//i.test(url)) return label;
      return `[${label || url}](${url})`;
    })
  );
}

/**
 * El texto que quede suelto donde van bloques, dentro de un párrafo: en el primer
 * nivel y también dentro de una lista o una cita (el conversor deja así lo que va
 * detrás de una sublista, y al guardar se juntaba con ella).
 */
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
      const holdsBlocks = !type.isTextblock && !type.isLeaf && block.content;
      out.push(holdsBlocks ? { ...block, content: docOf(wrapLooseInline(block.content!)).content } : block);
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
