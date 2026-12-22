import type { ChainedCommands, Editor } from "@tiptap/core";
import type { StudioBlockCommandItem } from "@polimake/ui";

/** Lo que el catálogo necesita de quien monta el editor (BlockEditor). */
export interface BlockHost {
  /** Hay biblioteca de Media detrás (el anfitrión pasó `media`): si no, no hay bloques de media. */
  hasMedia: boolean;
  /** Abre el selector de la biblioteca; al elegir, el bloque entra donde está el cursor. */
  requestMediaInsert: (kind: "image" | "video") => void;
}

/**
 * El catálogo de bloques de Docs: lo mismo en el menú «/» y en «Insertar
 * bloque». Cada entrada convierte el bloque donde está el cursor (o inserta,
 * si es un bloque sin texto: divisor, tabla, media).
 */
export interface BlockCatalogueItem {
  key: string;
  labelKey: string;
  icon: StudioBlockCommandItem["icon"];
  keywords: string[];
  group: "basic" | "media";
  run: (editor: Editor, host: BlockHost) => void;
}

/** Un bloque de texto: una orden de Tiptap sobre el bloque del cursor. */
const block = (
  key: string,
  labelKey: string,
  icon: BlockCatalogueItem["icon"],
  keywords: string[],
  apply: (chain: ChainedCommands) => ChainedCommands
): BlockCatalogueItem => ({
  key,
  labelKey,
  icon,
  keywords,
  group: "basic",
  run: (editor) => void apply(editor.chain().focus()).run(),
});

/** Un bloque de la biblioteca: lo pone BlockEditor cuando se elige el fichero. */
const media = (kind: "image" | "video", labelKey: string, keywords: string[]): BlockCatalogueItem => ({
  key: `mm-${kind}`,
  labelKey,
  icon: kind,
  keywords,
  group: "media",
  run: (_editor, host) => host.requestMediaInsert(kind),
});

export const BLOCK_CATALOGUE: BlockCatalogueItem[] = [
  block("paragraph", "blockEditor.slash.paragraph", "paragraph", ["texto", "parrafo", "text", "paragraph", "p"], (c) => c.setParagraph()),
  block("h1", "blockEditor.slash.h1", "h1", ["titulo", "encabezado", "heading", "h1"], (c) => c.setHeading({ level: 1 })),
  block("h2", "blockEditor.slash.h2", "h2", ["subtitulo", "heading", "h2"], (c) => c.setHeading({ level: 2 })),
  block("h3", "blockEditor.slash.h3", "h3", ["heading", "h3"], (c) => c.setHeading({ level: 3 })),
  block("bulleted", "blockEditor.slash.bulletedList", "bullet", ["lista", "viñetas", "bullet", "ul", "unordered"], (c) => c.toggleBulletList()),
  block("numbered", "blockEditor.slash.numberedList", "numbered", ["lista", "numerada", "ordered", "ol", "numbered"], (c) => c.toggleOrderedList()),
  block("todo", "blockEditor.slash.todoList", "todo", ["tareas", "checkbox", "todo", "task", "check"], (c) => c.toggleTaskList()),
  // El título del desplegable es un párrafo: lo que haya pasa a serlo.
  block("toggle", "blockEditor.slash.toggle", "toggle", ["desplegable", "toggle", "collapse", "plegable"], (c) => c.setParagraph().wrapIn("toggle")),
  block("callout", "blockEditor.slash.callout", "callout", ["nota", "destacado", "callout", "aviso"], (c) => c.wrapIn("callout")),
  block("quote", "blockEditor.slash.quote", "quote", ["cita", "quote", "blockquote"], (c) => c.setBlockquote()),
  // Sin icono propio en el kit: el de texto.
  block("code-block", "blockEditor.slash.codeBlock", "paragraph", ["codigo", "código", "code", "pre", "```"], (c) => c.setCodeBlock()),
  block("divider", "blockEditor.slash.divider", "divider", ["divisor", "separador", "divider", "hr", "linea"], (c) => c.setHorizontalRule()),
  block("table", "blockEditor.slash.table", "table", ["tabla", "table", "grid"], (c) => c.insertTable({ rows: 3, cols: 3, withHeaderRow: false })),
  media("image", "blockEditor.slash.image", ["imagen", "foto", "image", "media", "biblioteca"]),
  media("video", "blockEditor.slash.video", ["video", "vídeo", "media", "biblioteca"]),
];

/** Lo que se ofrece: sin biblioteca no hay bloques de media. */
export function catalogueFor(host: BlockHost): BlockCatalogueItem[] {
  return host.hasMedia ? BLOCK_CATALOGUE : BLOCK_CATALOGUE.filter((item) => item.group !== "media");
}

export function filterCatalogue(
  items: BlockCatalogueItem[],
  search: string,
  t: (key: string) => string
): BlockCatalogueItem[] {
  const query = search.trim().toLowerCase();
  if (!query) return items;
  return items.filter(
    (item) =>
      t(item.labelKey).toLowerCase().includes(query) ||
      item.keywords.some((keyword) => keyword.includes(query))
  );
}
