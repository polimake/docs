"use client";

/**
 * La primera página de un documento en miniatura. La vista es
 * `StudioDocPagePreview` de @polimake/ui; aquí solo se le pasa cómo sanear las
 * URL de imagen. No importa nada del editor: quien lo use debe importarlo por
 * su ruta, no por el índice de block-editor (que arrastra el editor entero).
 */
import { StudioDocPagePreview } from "@polimake/ui";
import { sanitizeMediaUrl } from "../lib/mediaUrl";

export interface DocPagePreviewProps {
  title: string;
  blocks: readonly Record<string, unknown>[];
  /** Si no hay título: se pinta apagado, como el marcador de posición del editor. */
  untitledLabel: string;
}

export function DocPagePreview({ title, blocks, untitledLabel }: DocPagePreviewProps) {
  return (
    <StudioDocPagePreview
      title={title}
      blocks={blocks}
      labels={{ untitled: untitledLabel }}
      mediaUrl={sanitizeMediaUrl}
    />
  );
}
