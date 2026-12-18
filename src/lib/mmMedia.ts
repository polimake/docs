import { Node, mergeAttributes, type JSONContent } from "@tiptap/core";
import { ReactNodeViewRenderer } from "@tiptap/react";
import { MmMediaView } from "../ui/MmMediaView";
import { sanitizeMediaUrl } from "./mediaUrl";

/**
 * Bloque "media de MediaMonster": referencia un archivo de la biblioteca del
 * proyecto.
 *
 * Guarda el `mediaFileId` como fuente de verdad MÁS las URLs CDN resueltas
 * (estables, no blob:) como caché de render — lección del bug de blob-URLs del
 * lienzo: nunca persistir URLs transitorias, y aquí ninguna lo es. El render
 * sanea las URLs (solo http/https) para que un doc_json manipulado no pueda
 * inyectar esquemas peligrosos.
 */
export interface MmMediaAttrs {
  mediaFileId: string;
  mediaKind: "image" | "video";
  /** URL CDN resuelta del preview (imagen o póster del vídeo). */
  url: string;
  /** mp4 de preview reproducible (solo vídeo). */
  videoUrl: string | null;
  width: number | null;
  height: number | null;
  caption: string;
}

const DEFAULTS: MmMediaAttrs = {
  mediaFileId: "",
  mediaKind: "image",
  url: "",
  videoUrl: null,
  width: null,
  height: null,
  caption: "",
};

/** Un bloque de media nuevo (sin pie) para insertar en el documento. */
export function buildMmMediaNode(
  attrs: Pick<MmMediaAttrs, "mediaFileId" | "mediaKind" | "url"> & Partial<MmMediaAttrs>
): JSONContent {
  return { type: "mmMedia", attrs: { ...DEFAULTS, ...attrs } };
}

export const MmMedia = Node.create({
  name: "mmMedia",
  group: "block",
  atom: true,
  draggable: true,

  addAttributes() {
    return Object.fromEntries(Object.entries(DEFAULTS).map(([name, value]) => [name, { default: value }]));
  },

  parseHTML() {
    return [{ tag: 'div[data-type="mm-media"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes, { "data-type": "mm-media" })];
  },

  addNodeView() {
    return ReactNodeViewRenderer(MmMediaView);
  },

  // Como imagen: el Markdown lo leen la automatización y la IA, no el editor.
  renderMarkdown: (node) => {
    const attrs = (node.attrs ?? {}) as Partial<MmMediaAttrs>;
    const url = sanitizeMediaUrl(attrs.url) || sanitizeMediaUrl(attrs.videoUrl);
    if (!url) return "";
    const caption = String(attrs.caption ?? "").replace(/[[\]\n]/g, " ").trim();
    return `![${caption}](${url})`;
  },
});
