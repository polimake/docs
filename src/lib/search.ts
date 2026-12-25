import { Extension, type Editor } from "@tiptap/core";
import { Plugin, PluginKey, TextSelection, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { Node as PMNode } from "@tiptap/pm/model";

interface Match {
  from: number;
  to: number;
}
export interface SearchState {
  query: string;
  matches: Match[];
  /** El resultado en el que se está; -1 si no hay. */
  index: number;
  decorations: DecorationSet;
}

const EMPTY: SearchState = { query: "", matches: [], index: -1, decorations: DecorationSet.empty };
const searchKey = new PluginKey<SearchState>("studioSearch");

/** Sin mirar mayúsculas; las tildes sí cuentan, que al reemplazar «si» no se toque «sí». */
function fold(text: string): string {
  const lower = text.toLowerCase();
  return lower.length === text.length ? lower : text;
}

/** Dónde sale `query`, también si está a medias en negrita. No cruza de un bloque a otro. */
export function findMatches(doc: PMNode, query: string): Match[] {
  const matches: Match[] = [];
  const wanted = fold(query);
  if (!wanted) return matches;
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    const text = fold(node.textBetween(0, node.content.size, undefined, "￼"));
    for (let at = text.indexOf(wanted); at >= 0; at = text.indexOf(wanted, at + wanted.length)) {
      matches.push({ from: pos + 1 + at, to: pos + 1 + at + wanted.length });
    }
    return false;
  });
  return matches;
}

function stateFor(doc: PMNode, query: string, matches: Match[], index: number): SearchState {
  const decorations = DecorationSet.create(
    doc,
    // El margen, al desplazarse hasta él: lo que ocupa el buscador, para que no lo tape.
    matches.map(({ from, to }, i) => Decoration.inline(from, to, i === index ? { class: "scroll-my-28 bg-warning/60", "data-docs-found": "" } : { class: "bg-warning/25" }))
  );
  return { query, matches, index, decorations };
}

export const Search = Extension.create({
  name: "studioSearch",
  addProseMirrorPlugins() {
    return [
      new Plugin<SearchState>({
        key: searchKey,
        state: {
          init: () => EMPTY,
          apply(tr, prev) {
            const meta = tr.getMeta(searchKey) as { query?: string; index?: number; near?: number } | undefined;
            const query = meta?.query ?? prev.query;
            if (!query) return EMPTY;
            if (!meta && !tr.docChanged) return prev;
            const matches = tr.docChanged || query !== prev.query ? findMatches(tr.doc, query) : prev.matches;
            let index = meta?.index ?? prev.index;
            if (meta?.near !== undefined) index = Math.max(0, matches.findIndex((m) => m.from >= meta.near!));
            return stateFor(tr.doc, query, matches, matches.length ? Math.min(Math.max(index, 0), matches.length - 1) : -1);
          },
        },
        props: { decorations: (state) => searchKey.getState(state)?.decorations },
      }),
    ];
  },
});

export const searchStateOf = (state: EditorState): SearchState => searchKey.getState(state) ?? EMPTY;

/** Lleva el cursor al resultado actual y lo deja a la vista, sin quitarle el foco al buscador. */
function reveal(editor: Editor): void {
  const { matches, index } = searchStateOf(editor.state);
  const match = matches[index];
  if (!match) return;
  const { tr, doc } = editor.state;
  editor.view.dispatch(tr.setSelection(TextSelection.create(doc, match.from, match.to)));
  const found = editor.view.dom.querySelector("[data-docs-found]");
  // Dentro de un desplegable cerrado no se vería: se abre, y los que lo lleven dentro.
  if (found?.checkVisibility?.() === false) {
    for (let at = found.closest('[data-open="false"]'); at; at = at.parentElement!.closest('[data-open="false"]')) at.querySelector("button")?.click();
  }
  requestAnimationFrame(() => found?.scrollIntoView({ block: "nearest" }));
}

/** Busca `query` y va al primero desde `near`. Vacío: deja de buscar. */
export function search(editor: Editor, query: string, near: number): void {
  editor.view.dispatch(editor.state.tr.setMeta(searchKey, { query, near }));
  reveal(editor);
}

export function stepMatch(editor: Editor, offset: 1 | -1): void {
  const { matches, index } = searchStateOf(editor.state);
  if (!matches.length) return;
  editor.view.dispatch(editor.state.tr.setMeta(searchKey, { index: (index + offset + matches.length) % matches.length }));
  reveal(editor);
}

/** Cambia el resultado actual, o todos (en un solo paso de deshacer). Conserva el formato. */
export function replaceMatches(editor: Editor, text: string, all: boolean): void {
  const { matches, index } = searchStateOf(editor.state);
  const chosen = all ? matches : matches.slice(index, index + 1);
  if (!chosen.length || index < 0) return;
  const { tr } = editor.state;
  for (const { from, to } of [...chosen].reverse()) {
    if (text) tr.insertText(text, from, to);
    else tr.delete(from, to);
  }
  // El siguiente se busca detrás de lo que se acaba de poner.
  tr.setMeta(searchKey, { near: chosen[0]!.from + text.length });
  editor.view.dispatch(tr);
  reveal(editor);
}
