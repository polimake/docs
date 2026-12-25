import type { Editor, JSONContent } from "@tiptap/core";
import { Table } from "@tiptap/extension-table";
import { TextSelection, type Transaction } from "@tiptap/pm/state";
import { TableMap, cellAround } from "@tiptap/pm/tables";
import type { Node as PMNode } from "@tiptap/pm/model";

const fromTiptap = Table.config.markdownTokenizer!;

const isEmptyCell = (cell: JSONContent) => (cell.content ?? []).every((block) => !block.content?.length);

/**
 * Markdown no tiene tablas sin cabecera: se escribe una vacía. Al leerla se quita,
 * y así una tabla sin cabecera no gana una fila en blanco cada vez que se abre.
 */
export const StudioTable = Table.extend({
  markdownTokenizer: {
    ...fromTiptap,
    // Mira solo las dos primeras líneas, pero partía en líneas todo lo que queda de documento.
    start: (src) => (fromTiptap.start as (src: string) => number)(src.split("\n", 2).join("\n")),
  },
  parseMarkdown(token, helpers) {
    const table = this.parent?.(token, helpers) as JSONContent;
    const [header, ...rows] = table.content ?? [];
    return rows.length && header?.content?.every(isEmptyCell) ? { ...table, content: rows } : table;
  },
});

/** Una casilla y su sitio en la tabla. */
export interface CellPlace {
  table: PMNode;
  tablePos: number;
  cellPos: number;
  row: number;
  column: number;
  rows: number;
  columns: number;
  /** La fila es de encabezado. */
  header: boolean;
  align: string | null;
}

export type CellAlign = "left" | "center" | "right";

/** La casilla que contiene `pos`, si la hay. */
export function cellAt(doc: PMNode, pos: number): CellPlace | null {
  if (pos < 0 || pos > doc.content.size) return null;
  const $cell = cellAround(doc.resolve(pos));
  if (!$cell) return null;
  const table = $cell.node(-1);
  const map = TableMap.get(table);
  const { left, top } = map.findCell($cell.pos - $cell.start(-1));
  return {
    table,
    tablePos: $cell.before(-1),
    cellPos: $cell.pos,
    row: top,
    column: left,
    rows: map.height,
    columns: map.width,
    header: $cell.parent.firstChild?.type.name === "tableHeader",
    align: ($cell.nodeAfter?.attrs.align as string | null) ?? null,
  };
}

export type TableAction =
  | "rowAbove" | "rowBelow" | "rowDelete" | "headerRow"
  | "columnLeft" | "columnRight" | "columnDelete"
  | "rowEnd" | "columnEnd" | "tableDelete";

/** El cursor, a la casilla de esa fila y esa columna (o la más cercana que haya). */
function focusCell(tr: Transaction, tablePos: number, row: number, column: number): void {
  const table = tr.doc.nodeAt(tablePos);
  if (table?.type.name !== "table") return;
  const map = TableMap.get(table);
  const at = Math.min(row, map.height - 1) * map.width + Math.min(column, map.width - 1);
  tr.setSelection(TextSelection.near(tr.doc.resolve(tablePos + 2 + map.map[at]!)));
}

/** Hace `action` contando desde la casilla `place`; el cursor va a lo nuevo, o a lo que ocupa su sitio. */
export function runTableAction(editor: Editor, place: CellPlace, action: TableAction): void {
  const map = TableMap.get(place.table);
  const start = place.tablePos + 1;
  const from =
    action === "rowEnd" ? start + map.map[(map.height - 1) * map.width]!
    : action === "columnEnd" ? start + map.map[map.width - 1]!
    : place.cellPos;
  // El foco, ya: el de Tiptap llega un fotograma después y se perdería lo tecleado.
  editor.view.focus();
  const chain = editor.chain().command(({ tr }) => {
    tr.setSelection(TextSelection.near(tr.doc.resolve(from + 1)));
    return true;
  });
  switch (action) {
    case "rowAbove": chain.addRowBefore(); break;
    case "rowBelow": case "rowEnd": chain.addRowAfter(); break;
    case "columnLeft": chain.addColumnBefore(); break;
    case "columnRight": case "columnEnd": chain.addColumnAfter(); break;
    case "headerRow": chain.toggleHeaderRow(); break;
    // La última que queda se lleva la tabla.
    case "rowDelete": place.rows > 1 ? chain.deleteRow() : chain.deleteTable(); break;
    case "columnDelete": place.columns > 1 ? chain.deleteColumn() : chain.deleteTable(); break;
    case "tableDelete": chain.deleteTable(); break;
  }
  const { row, column, rows, columns } = place;
  const [toRow, toColumn] =
    action === "rowEnd" ? [rows, 0]
    : action === "columnEnd" ? [0, columns]
    : action === "rowBelow" ? [row + 1, column]
    : action === "columnRight" ? [row, column + 1]
    : [row, column];
  chain.command(({ tr }) => {
    focusCell(tr, place.tablePos, toRow, toColumn);
    return true;
  });
  chain.run();
}

/** Alinea la columna entera, que es lo que sabe guardar Markdown; `null`, sin alinear. */
export function alignColumn(editor: Editor, place: CellPlace, align: CellAlign | null): void {
  const map = TableMap.get(place.table);
  const { tr } = editor.state;
  for (const pos of new Set(Array.from({ length: map.height }, (_, row) => map.map[row * map.width + place.column]!))) {
    tr.setNodeAttribute(place.tablePos + 1 + pos, "align", align);
  }
  editor.view.dispatch(tr);
  editor.commands.focus();
}
