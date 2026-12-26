"use client";

import * as React from "react";
import type { Editor } from "@tiptap/core";
import { AlignCenter, AlignLeft, AlignRight, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Ellipsis, EllipsisVertical, PanelTop, Plus, Trash2 } from "lucide-react";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@polimake/ui";
import { alignColumn, cellAt, runTableAction, type CellAlign, type CellPlace, type TableAction } from "../lib/table";
import { useTextos } from "../textos";

interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}
interface Shown {
  place: CellPlace;
  /** Lo que se ve de la tabla, y la casilla, en el contenedor. */
  table: Box;
  cell: Box;
  /** Lo que ocupa debajo su barra de desplazamiento, si no cabe a lo ancho. */
  bar: number;
}

/** Al salir de la tabla se quedan esto (ms): da tiempo a llegar a los botones. */
const LEAVE_MS = 250;

const same = (a: Box, b: Box) => a.top === b.top && a.left === b.left && a.width === b.width && a.height === b.height;

const BUTTON =
  "absolute z-10 flex cursor-pointer items-center justify-center text-muted-foreground transition-opacity duration-200 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring";
const GRIP = `${BUTTON} rounded-inner border border-border bg-popover shadow-xs aria-expanded:bg-muted`;
const ADD = `${BUTTON} rounded-inner bg-muted/60 hover:bg-muted`;

/**
 * Los mandos de la tabla que está bajo el puntero (o, si no, la del cursor): un
 * tirador en su fila y otro en su columna, con su menú, y un «+» en el borde de
 * la derecha y en el de abajo.
 */
export function TableControls({ editor, containerRef }: { editor: Editor; containerRef: React.RefObject<HTMLElement | null> }) {
  const { t } = useTextos();
  const [shown, setShown] = React.useState<Shown | null>(null);
  const layerRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let hovered: Element | null = null;
    let frame = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const inUse = () => layerRef.current?.querySelector('[aria-expanded="true"]');

    const measure = () => {
      frame = 0;
      if (editor.isDestroyed || inUse()) return;
      const { view, state } = editor;
      if (hovered && !view.dom.contains(hovered)) hovered = null;
      const pos = hovered ? view.posAtDOM(hovered, 0) : editor.isFocused ? state.selection.from : -1;
      const place = cellAt(state.doc, pos);
      const cell = place && view.nodeDOM(place.cellPos);
      const table = cell instanceof HTMLElement ? cell.closest("table") : null;
      if (!place || !table || !(cell instanceof HTMLElement)) return setShown(null);
      const base = container.getBoundingClientRect();
      const box = (left: number, top: number, right: number, bottom: number): Box => ({
        left: left - base.left + container.scrollLeft,
        top: top - base.top + container.scrollTop,
        width: right - left,
        height: bottom - top,
      });
      const grid = table.getBoundingClientRect();
      const c = cell.getBoundingClientRect();
      // Una tabla ancha se desplaza dentro de su marco: cuenta lo que se ve.
      const scroller = table.parentElement ?? table;
      const frameBox = scroller.getBoundingClientRect();
      const left = Math.max(grid.left, frameBox.left);
      const right = Math.min(grid.right, frameBox.right);
      const next: Shown = {
        place,
        table: box(left, grid.top, right, grid.bottom),
        cell: box(Math.max(c.left, left), c.top, Math.max(Math.min(c.right, right), left), c.bottom),
        bar: scroller.offsetHeight - scroller.clientHeight,
      };
      setShown((now) =>
        now && now.place.table === place.table && now.place.cellPos === place.cellPos && same(now.table, next.table) && same(now.cell, next.cell) && now.bar === next.bar ? now : next
      );
    };
    const schedule = () => {
      frame ||= requestAnimationFrame(measure);
    };
    const onMove = (event: PointerEvent) => {
      const at = event.target instanceof Element ? event.target : null;
      if (!at || layerRef.current?.contains(at)) return clearTimeout(timer);
      const cell = at.closest("td, th");
      if (cell && editor.view.dom.contains(cell)) {
        clearTimeout(timer);
        timer = undefined;
        if (cell !== hovered) schedule();
        hovered = cell;
      } else if (hovered && !timer) onLeave();
    };
    const onLeave = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        timer = undefined;
        hovered = null;
        schedule();
      }, LEAVE_MS);
    };
    container.addEventListener("pointermove", onMove);
    container.addEventListener("pointerleave", onLeave);
    container.addEventListener("scroll", schedule, true);
    window.addEventListener("resize", schedule);
    editor.on("transaction", schedule);
    editor.on("focus", schedule);
    editor.on("blur", schedule);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      container.removeEventListener("pointermove", onMove);
      container.removeEventListener("pointerleave", onLeave);
      container.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
      editor.off("transaction", schedule);
      editor.off("focus", schedule);
      editor.off("blur", schedule);
    };
  }, [editor, containerRef]);

  if (!shown) return null;
  const { place, table, cell, bar } = shown;
  const run = (action: TableAction) => () => runTableAction(editor, place, action);
  // Sin quitarle el foco al texto.
  const keepFocus = (event: React.MouseEvent) => event.preventDefault();
  const item = (action: TableAction, Icon: typeof Plus, disabled = false) => (
    <DropdownMenuItem disabled={disabled} onSelect={run(action)}>
      <Icon aria-hidden className="size-4" />
      {t(`blockEditor.tableMenu.${action}`)}
    </DropdownMenuItem>
  );
  const align = (value: CellAlign, Icon: typeof Plus) => (
    <DropdownMenuCheckboxItem checked={place.align === value} onSelect={() => alignColumn(editor, place, place.align === value ? null : value)}>
      <Icon aria-hidden className="size-4" />
      {t(`blockEditor.tableMenu.${value}`)}
    </DropdownMenuCheckboxItem>
  );
  const menu = (label: string, Icon: typeof Plus, className: string, style: React.CSSProperties, items: React.ReactNode) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label={label} title={label} className={`${GRIP} ${className}`} style={style}>
          <Icon aria-hidden className="size-3.5" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          editor.commands.focus();
        }}
      >
        {items}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <div ref={layerRef} data-docs-table-controls="" className="contents">
      {menu(
        t("blockEditor.tableMenu.column"),
        Ellipsis,
        "h-3.5 w-7 -translate-x-1/2 -translate-y-1/2",
        { top: table.top, left: cell.left + cell.width / 2 },
        <>
          {item("columnLeft", ArrowLeft)}
          {item("columnRight", ArrowRight)}
          <DropdownMenuSeparator />
          {align("left", AlignLeft)}
          {align("center", AlignCenter)}
          {align("right", AlignRight)}
          <DropdownMenuSeparator />
          {item("columnDelete", Trash2)}
        </>
      )}
      {menu(
        t("blockEditor.tableMenu.row"),
        EllipsisVertical,
        "h-6 w-3.5 -translate-x-1/2 -translate-y-1/2",
        { top: cell.top + cell.height / 2, left: table.left },
        <>
          {/* En Markdown el encabezado es siempre la primera fila. */}
          {item("rowAbove", ArrowUp, place.header)}
          {item("rowBelow", ArrowDown)}
          {place.row === 0 ? item("headerRow", PanelTop) : null}
          <DropdownMenuSeparator />
          {item("rowDelete", Trash2)}
          {item("tableDelete", Trash2)}
        </>
      )}
      <button
        type="button"
        aria-label={t("blockEditor.tableMenu.columnEnd")}
        title={t("blockEditor.tableMenu.columnEnd")}
        onMouseDown={keepFocus}
        onClick={run("columnEnd")}
        className={`${ADD} w-3.5`}
        style={{ top: table.top, left: table.left + table.width + 3, height: table.height }}
      >
        <Plus aria-hidden className="size-3.5" />
      </button>
      <button
        type="button"
        aria-label={t("blockEditor.tableMenu.rowEnd")}
        title={t("blockEditor.tableMenu.rowEnd")}
        onMouseDown={keepFocus}
        onClick={run("rowEnd")}
        className={`${ADD} h-3.5`}
        style={{ top: table.top + table.height + bar + 3, left: table.left, width: table.width }}
      >
        <Plus aria-hidden className="size-3.5" />
      </button>
    </div>
  );
}
