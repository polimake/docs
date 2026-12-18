"use client";

import * as React from "react";
import { NodeViewWrapper, type ReactNodeViewProps } from "@tiptap/react";
import { useTextos } from "../textos";
import { StudioBlockMedia, studioBlockNodeClass } from "@polimake/ui";
import { sanitizeMediaUrl } from "../lib/mediaUrl";
import type { MmMediaAttrs } from "../lib/mmMedia";

/**
 * Bloque de media de MediaMonster: imagen o vídeo servido desde el CDN (URLs
 * saneadas — solo http/https), con pie editable debajo y «quitar» al pasar por
 * encima. Es un átomo: el texto del documento no entra en él.
 */
export function MmMediaView({ node, editor, updateAttributes, deleteNode }: ReactNodeViewProps) {
  const attrs = node.attrs as MmMediaAttrs;
  const readOnly = !editor.isEditable;
  const { t } = useTextos();

  const url = sanitizeMediaUrl(attrs.url);
  const videoUrl = sanitizeMediaUrl(attrs.videoUrl);
  const aspect =
    typeof attrs.width === "number" && typeof attrs.height === "number" && attrs.height > 0
      ? attrs.width / attrs.height
      : null;

  // El pie se escribe en local (`draft`) y se vuelca al documento al parar de
  // teclear: un paso de deshacer por pie, no por letra. Sin borrador manda el
  // documento (deshacer, o el mismo pie ya volcado).
  const saved = attrs.caption || "";
  const [draft, setDraft] = React.useState<string | null>(null);
  const caption = draft ?? saved;
  const commit = () => {
    if (draft === null) return;
    // Primero al documento: al soltar el borrador ya trae el mismo texto.
    if (!readOnly && !editor.isDestroyed && draft !== saved) updateAttributes({ caption: draft });
    setDraft(null);
  };
  const commitRef = React.useRef(commit);
  commitRef.current = commit;
  React.useEffect(() => {
    if (draft === null) return;
    const timer = setTimeout(() => commitRef.current(), 600);
    return () => clearTimeout(timer);
  }, [draft]);
  // Al desmontar (bloque borrado / editor re-sembrado) no se pierde lo último.
  React.useEffect(() => () => commitRef.current(), []);

  const isVideo = attrs.mediaKind === "video" && Boolean(videoUrl);
  return (
    <NodeViewWrapper className={studioBlockNodeClass("media")}>
      <StudioBlockMedia
        kind={isVideo ? "video" : "image"}
        src={isVideo ? videoUrl : url || undefined}
        poster={url || undefined}
        aspectRatio={aspect}
        caption={caption}
        readOnly={readOnly}
        labels={{
          caption: t("blockEditor.media.captionPlaceholder"),
          loadError: t("blockEditor.media.loadError"),
          remove: t("blockEditor.media.remove"),
        }}
        onCaptionChange={setDraft}
        onRemove={() => {
          if (!readOnly) deleteNode();
        }}
      />
    </NodeViewWrapper>
  );
}
