"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import type { Editor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import { TextSelection } from "@tiptap/pm/state";
import { StudioBlockCommand } from "@polimake/ui";
import { useTextos } from "../textos";
import { catalogueFor, filterCatalogue, type BlockCatalogueItem, type BlockHost } from "../lib/catalogue";
import { slashKey, slashStateOf } from "../lib/slash";

const GROUPS = [
  { group: "basic", labelKey: "blockEditor.slash.groupBasic" },
  { group: "media", labelKey: "blockEditor.slash.groupMedia" },
] as const;

/**
 * El buscador del menú «/», pintado por portal en el hueco que deja
 * `SlashCommand` en el documento (lib/slash.ts).
 */
export function SlashMenu({ editor, host }: { editor: Editor; host: BlockHost }) {
  const pos = useEditorState({ editor, selector: ({ editor: e }) => slashStateOf(e.state).pos });
  const container = editor.storage.studioSlash.container;
  if (pos === null || !container) return null;
  return createPortal(<SlashSearch key={pos} editor={editor} host={host} pos={pos} />, container);
}

function SlashSearch({ editor, host, pos }: { editor: Editor; host: BlockHost; pos: number }) {
  const { t } = useTextos();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [search, setSearch] = React.useState("");
  const [activeIndex, setActiveIndex] = React.useState(0);
  const done = React.useRef(false);

  const items = filterCatalogue(catalogueFor(host), search, t);
  const clampedIndex = Math.min(activeIndex, Math.max(0, items.length - 1));

  React.useEffect(() => {
    inputRef.current?.focus();
  }, []);

  /** Cierra el buscador y deja el cursor donde estaba la «/» (con `text` escrito). */
  const close = (text: string) => {
    if (done.current) return;
    done.current = true;
    const at = slashStateOf(editor.state).pos ?? pos;
    const tr = editor.state.tr.setMeta(slashKey, { pos: null });
    if (text) tr.insertText(text, at);
    tr.setSelection(TextSelection.create(tr.doc, at + text.length));
    editor.view.dispatch(tr);
    editor.view.focus();
  };

  /** Sin elegir nada: lo tecleado vuelve como texto; con el botón «+», todo queda como estaba. */
  const cancel = () => {
    const { pos: at, fromButton, addedLine } = slashStateOf(editor.state);
    close(fromButton ? "" : `/${search}`);
    if (!addedLine || at === null) return;
    const $at = editor.state.doc.resolve(at);
    if ($at.parent.content.size === 0) editor.view.dispatch(editor.state.tr.delete($at.before(), $at.after()));
  };

  const select = (item: BlockCatalogueItem) => {
    close("");
    item.run(editor, host);
  };

  return (
    <StudioBlockCommand
      labels={{
        input: t("blockEditor.slash.search"),
        prefix: "/",
        empty: t("blockEditor.slash.empty"),
      }}
      inputRef={inputRef}
      value={search}
      onValueChange={(next) => {
        setSearch(next);
        setActiveIndex(0);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          cancel();
        } else if (event.key === "Backspace" && !search) {
          // Retroceso con la búsqueda vacía borra la «/» sin más.
          event.preventDefault();
          if (slashStateOf(editor.state).fromButton) cancel();
          else close("");
        }
      }}
      // Al salir (clic fuera), lo tecleado vuelve al documento como texto.
      onBlur={cancel}
      groups={GROUPS.map((group) => ({ id: group.group, label: t(group.labelKey) }))}
      items={items.map((item) => ({
        id: item.key,
        label: t(item.labelKey),
        group: item.group,
        icon: item.icon,
      }))}
      activeId={items[clampedIndex]?.key}
      onActiveIdChange={(id) => setActiveIndex(items.findIndex((item) => item.key === id))}
      onSelect={(id) => {
        const item = items.find((entry) => entry.key === id);
        if (item) select(item);
      }}
    />
  );
}
