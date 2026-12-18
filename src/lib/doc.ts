import type { JSONContent } from "@tiptap/core";

/**
 * Un documento de Docs: los bloques de primer nivel del documento de Tiptap
 * (`doc.content`), tal cual se guardan en `doc_json` (studio#492). El envoltorio
 * `{ type: "doc" }` no se guarda: así el servidor sigue validando «una lista de
 * objetos», como con el formato anterior.
 */
export type BlockDoc = JSONContent[];

/**
 * Versión del formato de `doc_json`. 1 = nodos de Plate/Slate (hasta studio#492);
 * 2 = bloques de Tiptap. Un documento v1 se abre desde su Markdown guardado.
 */
export const DOC_SCHEMA_VERSION = 2;

export const EMPTY_DOC: BlockDoc = [{ type: "paragraph" }];

/** El documento completo que entiende el editor. */
export function docOf(blocks: BlockDoc | null | undefined): JSONContent {
  return { type: "doc", content: blocks && blocks.length ? blocks : EMPTY_DOC };
}
