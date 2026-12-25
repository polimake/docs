"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import type { Editor } from "@tiptap/core";
import { NodeSelection } from "@tiptap/pm/state";
import { useEditorState } from "@tiptap/react";
import { useTextos } from "../textos";
import {
  StudioEditorToolbar,
  StudioEditorFloatingToolbar,
  type StudioEditorIcon,
} from "@polimake/ui";
import { EditorLinkDialog, useLinkDraft } from "./LinkDialog";

const MARKS: { mark: string; key: string; icon: StudioEditorIcon }[] = [
  { mark: "bold", key: "bold", icon: "bold" },
  { mark: "italic", key: "italic", icon: "italic" },
  { mark: "underline", key: "underline", icon: "underline" },
  { mark: "strike", key: "strikethrough", icon: "strike" },
  { mark: "code", key: "code", icon: "code" },
  { mark: "highlight", key: "highlight", icon: "highlight" },
];

/**
 * Lo que se acepta como enlace: http(s) o mailto; sin esquema y con pinta de
 * dominio, https. Lo demás (javascript:, data:…) no.
 */
export function linkHrefOf(input: string): string | null {
  const value = input.trim();
  if (!value) return null;
  if (/^(https?:\/\/|mailto:)/i.test(value)) {
    try {
      return new URL(value).href;
    } catch {
      return null;
    }
  }
  if (/^[a-z][a-z\d+.-]*:/i.test(value)) return null;
  if (/^[\w-]+(\.[\w-]+)+([/?#].*)?$/i.test(value)) return `https://${value}`;
  return null;
}

/** Dónde va la barra: centrada sobre la selección del navegador, si cae dentro de `container`. */
function selectionAnchor(container: HTMLElement | null): { left: number; top: number } | null {
  const selection = window.getSelection();
  if (!container || !selection?.rangeCount || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  if (!container.contains(range.commonAncestorContainer)) return null;
  const rect = range.getBoundingClientRect();
  return rect.width || rect.height ? { top: rect.top, left: rect.left + rect.width / 2 } : null;
}

/** Formato de la selección: encima del texto seleccionado. */
export function FloatingToolbar({
  editor,
  containerRef,
}: {
  editor: Editor;
  containerRef: React.RefObject<HTMLElement | null>;
}) {
  const { t } = useTextos();
  // Al teclear (sin selección) no hay nada que calcular: ni marcas ni posición.
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const { selection } = e.state;
      // En un bloque de código, o con un bloque elegido y no su texto (un divisor), no hay formato que poner.
      const empty = selection.empty || selection instanceof NodeSelection || e.isActive("codeBlock");
      return { empty, active: empty ? [] : MARKS.map((def) => e.isActive(def.mark)) };
    },
  });
  const [position, setPosition] = React.useState<{ left: number; top: number } | null>(null);
  const link = useLinkDraft();
  const linkSelection = React.useRef<{ from: number; to: number } | null>(null);

  // Solo mientras hay algo seleccionado se sigue a la selección.
  React.useEffect(() => {
    if (state.empty) return;
    const update = () => {
      const next = selectionAnchor(containerRef.current);
      setPosition((current) =>
        current && next && current.left === next.left && current.top === next.top ? current : next
      );
    };
    update();
    document.addEventListener("selectionchange", update);
    window.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);
    return () => {
      document.removeEventListener("selectionchange", update);
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
      setPosition(null);
    };
  }, [state.empty, containerRef]);

  const openLink = () => {
    const { from, to } = editor.state.selection;
    linkSelection.current = { from, to };
    link.begin(editor.getAttributes("link").href);
  };
  const applyLink = () => {
    const href = linkHrefOf(link.value);
    const range = linkSelection.current;
    if (!href || !range) {
      link.reject();
      return;
    }
    const ok = editor
      .chain()
      .focus()
      .setTextSelection(range)
      .extendMarkRange("link")
      .setLink({ href })
      .run();
    if (ok) link.close();
    else link.reject();
  };

  return (
    <>
      {position &&
        !link.open &&
        createPortal(
          <StudioEditorFloatingToolbar visible position={position}>
            <StudioEditorToolbar
              label={t("tools.editor.selectionFormatting")}
              variant="floating"
              groups={[
                {
                  id: "marks",
                  controls: MARKS.map((def, index) => ({
                    kind: "action",
                    id: def.mark,
                    icon: def.icon,
                    label: t(`blockEditor.toolbar.${def.key}`),
                    active: state.active[index],
                    onAction: () => {
                      editor.chain().focus().toggleMark(def.mark).run();
                    },
                  })),
                },
                {
                  id: "link",
                  controls: [
                    {
                      kind: "action",
                      id: "link",
                      icon: "link",
                      label: t("blockEditor.toolbar.link"),
                      onAction: openLink,
                    },
                  ],
                },
              ]}
            />
          </StudioEditorFloatingToolbar>,
          document.body
        )}
      <EditorLinkDialog
        draft={link}
        onSubmit={applyLink}
        onReturnFocus={() => editor.commands.focus()}
      />
    </>
  );
}
