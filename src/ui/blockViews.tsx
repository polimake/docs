"use client";

import * as React from "react";
import { NodeViewContent, NodeViewWrapper, type ReactNodeViewProps } from "@tiptap/react";
import { useTextos } from "../textos";
import {
  StudioBlockCallout,
  StudioBlockDivider,
  StudioBlockToggle,
  cn,
  studioBlockNodeClass,
} from "@polimake/ui";

/** Nota destacada: el icono del kit y los bloques dentro. */
export function CalloutView() {
  return (
    <NodeViewWrapper className={studioBlockNodeClass("callout")}>
      <StudioBlockCallout>
        <NodeViewContent />
      </StudioBlockCallout>
    </NodeViewWrapper>
  );
}

/** Divisor: no tiene texto; es la raya del kit. */
export function DividerView() {
  return (
    <NodeViewWrapper className={studioBlockNodeClass("divider")}>
      <StudioBlockDivider />
    </NodeViewWrapper>
  );
}

/**
 * Desplegable: el primer párrafo es el título, siempre visible; lo demás se
 * pliega. Abierto o cerrado es de quien mira (no se guarda en el documento),
 * como en el editor anterior. Nace abierto si no tiene nada que plegar, o si se está
 * escribiendo en él: el que vuelve con Ctrl+Z, que cerrado parecería haber perdido lo de dentro.
 * `data-open` lo lee el Intro del título (lib/blocks.ts).
 */
export function ToggleView({ node, editor, getPos }: ReactNodeViewProps) {
  const { t } = useTextos();
  const [open, setOpen] = React.useState(() => {
    const inside = editor.state.selection.from - (getPos() ?? 0);
    return node.childCount <= 1 || (editor.isFocused && inside > 0 && inside < node.nodeSize);
  });
  return (
    <NodeViewWrapper className={studioBlockNodeClass("toggle")} data-open={open ? "true" : "false"}>
      <StudioBlockToggle
        label={t(open ? "blockEditor.collapse" : "blockEditor.expand")}
        open={open}
        buttonProps={{
          onMouseDown: (event) => event.preventDefault(),
          onClick: () => setOpen((current) => !current),
        }}
      />
      <NodeViewContent
        className={cn(!open && "[&>[data-node-view-content-react]>*:not(:first-child)]:hidden")}
      />
    </NodeViewWrapper>
  );
}
