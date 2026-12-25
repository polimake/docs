"use client";

import * as React from "react";
import type { Editor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import { useTextos } from "../textos";

/** Los títulos de primer nivel del documento. */
export function headingsOf(editor: Editor): { text: string; level: number; index: number }[] {
  const out: { text: string; level: number; index: number }[] = [];
  editor.state.doc.forEach((node, _offset, index) => {
    const text = node.type.name === "heading" ? node.textContent.trim() : "";
    if (text) out.push({ text, level: node.attrs.level as number, index });
  });
  return out;
}

/** Con menos ancho que este, el índice taparía el texto. */
const MIN_WIDTH = 880;
/** Lo que se deja por encima de un título al ir a él. */
const MARGIN = 24;

/**
 * El índice, a la derecha de la hoja: una raya por título, y la lista entera al
 * acercar el puntero o al llegar con el teclado.
 */
export function Outline({
  editor,
  containerRef,
  width,
}: {
  editor: Editor;
  containerRef: React.RefObject<HTMLElement | null>;
  width: number;
}) {
  const { t } = useTextos();
  const headings = useEditorState({ editor, selector: ({ editor: e }) => headingsOf(e) });
  const [current, setCurrent] = React.useState(0);
  const hidden = width < MIN_WIDTH || headings.length < 2;

  const domOf = React.useCallback(
    (index: number) => {
      const { doc } = editor.state;
      const dom = index < doc.childCount ? editor.view.nodeDOM(doc.resolve(0).posAtIndex(index)) : null;
      return dom instanceof HTMLElement ? dom : null;
    },
    [editor]
  );

  React.useEffect(() => {
    const container = containerRef.current;
    if (!container || hidden) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const top = container.getBoundingClientRect().top + MARGIN * 2;
      // Van en orden: el último que ya ha pasado por arriba.
      let low = 0;
      let high = headings.length;
      while (low < high) {
        const middle = (low + high) >> 1;
        if ((domOf(headings[middle]!.index)?.getBoundingClientRect().top ?? 0) <= top) low = middle + 1;
        else high = middle;
      }
      setCurrent(Math.max(0, low - 1));
    };
    const schedule = () => {
      frame ||= requestAnimationFrame(measure);
    };
    schedule();
    container.addEventListener("scroll", schedule, { capture: true, passive: true });
    return () => {
      cancelAnimationFrame(frame);
      container.removeEventListener("scroll", schedule, true);
    };
  }, [containerRef, domOf, headings, hidden]);

  if (hidden) return null;
  const highest = Math.min(...headings.map((h) => h.level));
  const go = (index: number) => {
    const container = containerRef.current;
    const dom = domOf(index);
    if (!container || !dom) return;
    dom.style.scrollMarginTop = `${MARGIN}px`;
    const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    dom.scrollIntoView({ block: "start", behavior: calm ? "auto" : "smooth" });
    dom.style.scrollMarginTop = "";
    // Lo que se teclee después va ahí.
    editor.chain().setTextSelection(editor.view.posAtDOM(dom, 0)).focus(null, { scrollIntoView: false }).run();
  };

  return (
    <nav aria-label={t("blockEditor.outline")} className="group/outline pointer-events-auto absolute right-3 top-20">
      <div aria-hidden className="flex max-h-72 flex-col items-end gap-2 overflow-hidden py-2 pl-4 transition-opacity duration-200 group-has-focus-visible/outline:opacity-0 group-hover/outline:opacity-0">
        {headings.map((h, i) => (
          <span
            key={h.index}
            className={"h-0.5 shrink-0 rounded-pill " + (i === current ? "bg-foreground/70" : "bg-muted-foreground/30")}
            style={{ width: 18 - (h.level - highest) * 5 }}
          />
        ))}
      </div>
      <ul className="pointer-events-none absolute right-0 top-0 m-0 max-h-[60vh] w-60 list-none overflow-y-auto rounded-card border border-border bg-popover p-1.5 opacity-0 shadow-md transition-opacity duration-200 group-has-focus-visible/outline:pointer-events-auto group-has-focus-visible/outline:opacity-100 group-hover/outline:pointer-events-auto group-hover/outline:opacity-100">
        {headings.map((h, i) => (
          <li key={h.index}>
            <button
              type="button"
              aria-current={i === current ? "location" : undefined}
              title={h.text}
              onClick={() => go(h.index)}
              style={{ paddingLeft: 8 + (h.level - highest) * 12 }}
              className={
                "block w-full cursor-pointer truncate rounded-inner py-1 pr-2 text-left text-sm hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring " +
                (i === current ? "font-medium text-foreground" : "text-muted-foreground")
              }
            >
              {h.text}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
