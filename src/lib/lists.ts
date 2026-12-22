import type { MarkdownToken } from "@tiptap/core";
import { ListItem, OrderedList } from "@tiptap/extension-list";

const fromTiptap = OrderedList.config.markdownTokenizer!;

/**
 * El elemento de lista de Tiptap, con cada texto en su párrafo. En una lista sin
 * líneas en blanco, `marked` da el texto sin párrafo, y Tiptap solo lo arregla en el
 * primero: el que va detrás de un código o de una sublista perdía su formato.
 */
export const StudioListItem = ListItem.extend({
  parseMarkdown(token, helpers) {
    const tokens = token.tokens?.map((child) => (child.type === "text" && child.tokens?.length ? { ...child, type: "paragraph" } : child));
    return this.parent?.({ ...token, tokens }, helpers) ?? [];
  },
});

/** El Markdown no tiene tareas numeradas: `1. [x] algo` es texto, y `marked` le quita la casilla. */
function withItsCheckbox(item: MarkdownToken): MarkdownToken {
  if (!item.task) return item;
  const [first, ...rest] = (item.tokens ?? []).filter((token) => token.type !== "checkbox");
  const box = item.checked ? "[x] " : "[ ] ";
  const mark = { type: "text", raw: box, text: box };
  if (!first?.tokens) return { ...item, tokens: [{ ...mark, tokens: [mark] }, ...(first ? [first, ...rest] : [])] };
  return { ...item, tokens: [{ ...first, tokens: [mark, ...first.tokens.filter((token) => token.type !== "checkbox")] }, ...rest] };
}

/**
 * La lista numerada de Tiptap, leída del Markdown como manda la norma. Su lector
 * propio (3.35) cuenta un espacio de menos en la sangría de lo que cuelga de un
 * elemento: el código de dentro ganaba un espacio cada vez que se guardaba. Con
 * cifras lee `marked`, y los elementos pasan por `listItem`, como los de viñetas; el
 * de Tiptap se queda para «a.», «i.», que la norma no tiene.
 */
export const StudioOrderedList = OrderedList.extend({
  markdownTokenizer: {
    ...fromTiptap,
    tokenize: (src, tokens, lexer) => (/^ *\d/.test(src) ? undefined : fromTiptap.tokenize(src, tokens, lexer)),
  },
  parseMarkdown(token, helpers) {
    if (token.type !== "list" || !token.ordered) return [];
    const attrs = {
      ...(token.start && token.start !== 1 ? { start: token.start } : {}),
      ...(token.typeMarker ? { type: token.typeMarker } : {}),
    };
    return {
      type: "orderedList",
      ...(Object.keys(attrs).length ? { attrs } : {}),
      content: helpers.parseChildren((token.items ?? []).map(withItsCheckbox)),
    };
  },
});
