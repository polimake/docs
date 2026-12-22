"use client";

import * as React from "react";
import type { Editor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import { ChevronDown } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@polimake/ui";
import { CODE_LANGUAGES, languageLabel } from "../lib/codeColors";
import { useTextos } from "../textos";

/** El lenguaje del bloque de código donde está el cursor, en su esquina. */
export function CodeLanguage({ editor, containerRef }: { editor: Editor; containerRef: React.RefObject<HTMLElement | null> }) {
  const { t } = useTextos();
  const [open, setOpen] = React.useState(false);
  const [place, setPlace] = React.useState<{ top: number; right: number } | null>(null);
  const block = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const { $from } = e.state.selection;
      if ($from.parent.type.name !== "codeBlock") return null;
      return { pos: $from.before(), language: ($from.parent.attrs.language as string | null) ?? "" };
    },
  });
  const pos = block?.pos ?? null;

  React.useEffect(() => {
    const container = containerRef.current;
    if (!container || pos === null) return setPlace(null);
    const measure = () => {
      const dom = editor.view.nodeDOM(pos);
      if (!(dom instanceof HTMLElement)) return setPlace(null);
      const box = container.getBoundingClientRect();
      const rect = dom.getBoundingClientRect();
      const next = { top: rect.top - box.top + container.scrollTop, right: rect.right - box.left + container.scrollLeft };
      setPlace((now) => (now && now.top === next.top && now.right === next.right ? now : next));
    };
    measure();
    editor.on("update", measure);
    window.addEventListener("resize", measure);
    return () => {
      editor.off("update", measure);
      window.removeEventListener("resize", measure);
    };
  }, [editor, containerRef, pos]);

  if (!block || !place) return null;
  const choose = (language: string | null) => editor.commands.updateAttributes("codeBlock", { language });
  return (
    <div className="absolute z-10 -translate-x-full" style={{ top: place.top + 4, left: place.right - 6 }}>
      <DropdownMenu open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={t("blockEditor.codeLanguage")}
            className="flex h-6 cursor-pointer items-center gap-1 rounded-inner bg-muted px-1.5 text-xs text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
          >
            {block.language ? languageLabel(block.language) : t("blockEditor.plainText")}
            <ChevronDown aria-hidden className="size-3" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="max-h-72 overflow-y-auto"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            editor.commands.focus();
          }}
        >
          <DropdownMenuItem onSelect={() => choose(null)}>{t("blockEditor.plainText")}</DropdownMenuItem>
          {CODE_LANGUAGES.map(({ id, label }) => (
            <DropdownMenuItem key={id} onSelect={() => choose(id)}>
              {label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
