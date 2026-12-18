import { Extension } from "@tiptap/core";
import { Plugin, PluginKey, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

/**
 * Menú «/» (estilo Notion): al teclear «/» al principio de un bloque o tras un
 * espacio, la barra NO entra en el texto: se abre en su sitio el buscador del
 * kit (`StudioBlockCommand`, un <input> real) dentro de un widget del
 * documento. El documento no cambia hasta elegir; al cancelar, lo tecleado
 * vuelve como texto (ui/SlashMenu.tsx).
 */
export interface SlashState {
  /** Dónde se tecleó la «/»; null = cerrado. */
  pos: number | null;
}

export const slashKey = new PluginKey<SlashState>("studioSlash");

export function slashStateOf(state: EditorState): SlashState {
  return slashKey.getState(state) ?? { pos: null };
}

export interface SlashStorage {
  /** El hueco del widget, donde ui/SlashMenu pinta el buscador por portal. */
  container: HTMLElement | null;
}

declare module "@tiptap/core" {
  interface Storage {
    studioSlash: SlashStorage;
  }
}

export const SlashCommand = Extension.create<Record<string, never>, SlashStorage>({
  name: "studioSlash",

  addStorage() {
    return {
      container: typeof document === "undefined" ? null : document.createElement("span"),
    };
  },

  addProseMirrorPlugins() {
    const container = this.storage.container;
    return [
      new Plugin<SlashState>({
        key: slashKey,
        state: {
          init: () => ({ pos: null }),
          apply(tr, prev) {
            const meta = tr.getMeta(slashKey) as SlashState | undefined;
            if (meta) return meta;
            if (prev.pos === null || !tr.docChanged) return prev;
            const mapped = tr.mapping.mapResult(prev.pos);
            return mapped.deleted ? { pos: null } : { pos: mapped.pos };
          },
        },
        props: {
          handleTextInput(view, from, to, text) {
            if (text !== "/" || from !== to || !view.editable) return false;
            if (slashStateOf(view.state).pos !== null) return false;
            const $from = view.state.doc.resolve(from);
            if (!$from.parent.isTextblock || $from.parent.type.spec.code) return false;
            const before = $from.parent.textBetween(
              Math.max(0, $from.parentOffset - 1),
              $from.parentOffset,
              undefined,
              "￼"
            );
            if (before && !/\s/.test(before)) return false;
            view.dispatch(view.state.tr.setMeta(slashKey, { pos: from }));
            return true;
          },
          decorations(state) {
            const { pos } = slashStateOf(state);
            if (pos === null || !container) return null;
            return DecorationSet.create(state.doc, [
              Decoration.widget(pos, () => container, {
                side: 1,
                key: "studio-slash",
                ignoreSelection: true,
                stopEvent: () => true,
              }),
            ]);
          },
        },
      }),
    ];
  },
});
