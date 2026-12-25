"use client";

import * as React from "react";
import type { Editor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import { ChevronDown, ChevronUp, X } from "lucide-react";
import { Button, IconButton, Input } from "@polimake/ui";
import { replaceMatches, search, searchStateOf, stepMatch } from "../lib/search";
import { useTextos } from "../textos";

/** Buscar (y, si se puede editar, reemplazar): arriba a la derecha de la hoja. */
export function SearchBar({ editor, editable, onClose }: { editor: Editor; editable: boolean; onClose: () => void }) {
  const { t } = useTextos();
  const inputRef = React.useRef<HTMLInputElement>(null);
  // Lo último ha sido reemplazar, y no teclear en una caja: Ctrl+Z es del documento.
  const replaced = React.useRef(false);
  // Desde dónde se busca: donde estaba el cursor al abrir.
  const [near] = React.useState(() => editor.state.selection.from);
  const [query, setQuery] = React.useState(() => {
    const { from, to, $from, $to } = editor.state.selection;
    return $from.sameParent($to) ? editor.state.doc.textBetween(from, to) : "";
  });
  const [replacement, setReplacement] = React.useState("");
  const { total, index } = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const s = searchStateOf(e.state);
      return { total: s.matches.length, index: s.index };
    },
  });

  React.useEffect(() => {
    inputRef.current?.select();
    return () => {
      if (!editor.isDestroyed) search(editor, "", 0);
    };
  }, [editor]);
  React.useEffect(() => search(editor, query, near), [editor, query, near]);

  const close = () => {
    onClose();
    editor.commands.focus();
  };
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (replaced.current && (event.ctrlKey || event.metaKey) && /^[zy]$/i.test(event.key)) {
      event.preventDefault();
      event.stopPropagation();
      if (event.shiftKey || event.key.toLowerCase() === "y") editor.commands.redo();
      else editor.commands.undo();
    }
  };
  const replace = (all: boolean) => {
    if (!total) return;
    replaceMatches(editor, replacement, all);
    replaced.current = true;
    // Sin resultados los botones se apagan, y uno apagado deja las teclas sin dueño.
    if (!searchStateOf(editor.state).matches.length) inputRef.current?.focus();
  };

  return (
    <div
      role="search"
      onKeyDown={onKeyDown}
      onInput={() => (replaced.current = false)}
      className="pointer-events-auto absolute right-3 top-3 flex w-80 max-w-[calc(100%-1.5rem)] flex-col gap-2 rounded-card border border-border bg-popover p-2 text-popover-foreground shadow-md"
    >
      <div className="flex items-center gap-1">
        <Input
          ref={inputRef}
          data-docs-search=""
          autoFocus
          value={query}
          aria-label={t("blockEditor.search.find")}
          placeholder={t("blockEditor.search.find")}
          className="h-8 min-w-0 flex-1"
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            stepMatch(editor, event.shiftKey ? -1 : 1);
          }}
        />
        <span role="status" className="shrink-0 px-1 text-xs tabular-nums text-muted-foreground">
          {query ? (total ? t("blockEditor.search.count", { index: index + 1, total }) : t("blockEditor.search.none")) : ""}
        </span>
        <IconButton size="icon-sm" aria-label={t("blockEditor.search.previous")} disabled={!total} onClick={() => stepMatch(editor, -1)}>
          <ChevronUp aria-hidden className="size-4" />
        </IconButton>
        <IconButton size="icon-sm" aria-label={t("blockEditor.search.next")} disabled={!total} onClick={() => stepMatch(editor, 1)}>
          <ChevronDown aria-hidden className="size-4" />
        </IconButton>
        <IconButton size="icon-sm" aria-label={t("blockEditor.search.close")} onClick={close}>
          <X aria-hidden className="size-4" />
        </IconButton>
      </div>
      {editable ? (
        <div className="flex items-center gap-1">
          <Input
            value={replacement}
            aria-label={t("blockEditor.search.replaceWith")}
            placeholder={t("blockEditor.search.replaceWith")}
            className="h-8 min-w-0 flex-1"
            onChange={(event) => setReplacement(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              replace(false);
            }}
          />
          <Button size="sm" variant="ghost" disabled={!total} onClick={() => replace(false)}>
            {t("blockEditor.search.replace")}
          </Button>
          <Button size="sm" variant="ghost" disabled={!total} onClick={() => replace(true)}>
            {t("blockEditor.search.replaceAll")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
