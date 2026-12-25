import type { MarkdownToken } from "@tiptap/core";
import { ListItem, OrderedList, TaskList } from "@tiptap/extension-list";

const fromTiptap = OrderedList.config.markdownTokenizer!;
const tasksFromTiptap = TaskList.config.markdownTokenizer!;

/**
 * La lista de tareas de Tiptap. Su lector repasa todo lo que le den, y se le daba en cada
 * bloque lo que queda de documento: uno de 2 MB tardaba dos minutos. Aquí, solo su lista.
 */
export const StudioTaskList = TaskList.extend({
  markdownTokenizer: {
    ...tasksFromTiptap,
    tokenize: (src, tokens, lexer) => {
      if (!/^\s*[-+*]\s+\[[ xX]\]\s/.test(src)) return undefined;
      const end = src.search(/\n(?!\s|[-+*]\s+\[[ xX]\]\s)/);
      return tasksFromTiptap.tokenize(end < 0 ? src : src.slice(0, end + 1), tokens, lexer);
    },
  },
});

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

/** «1.», «2)», «1-», «a)», «iv.» o «2.1.», que es el 1 de los de dentro. Una letra sola es la viñeta de otra fuente. */
const NUMBER = /^[([]?(?:(?:\d+|\p{L}|[ivxlcdm]+)\.)*(\d+|(?:\p{L}|[ivxlcdm]+)(?=[.)\]:–-]))[.)\]:–-]*$/iu;

/**
 * Word no pega sus listas como listas: cada elemento es un párrafo con la viñeta o el
 * número escritos delante, y el nivel en el estilo (`mso-list:l0 level2 lfo1`). Aquí se
 * hacen listas. Lo que numera con palabras («Artículo 1.») se queda en su párrafo, escrito.
 */
export function wordLists(html: string): string {
  if (!html.includes("mso-list")) return html;
  const doc = new DOMParser().parseFromString(html, "text/html");
  // Las que siguen abiertas, de fuera adentro.
  let open: { level: number; list: HTMLElement }[] = [];
  for (const p of doc.querySelectorAll('p[style*="mso-list:l"]')) {
    const mark = p.querySelector('[style*="mso-list:Ignore"]');
    const text = mark?.textContent?.trim() ?? "";
    const number = NUMBER.exec(text)?.[1];
    if (!number && text.length > 1 && /[\p{L}\p{N}]/u.test(text)) {
      mark!.textContent = `${text} `;
      continue;
    }
    if (p.previousElementSibling !== open[0]?.list) open = [];
    const level = Number(/level(\d)/.exec(p.getAttribute("style")!)?.[1] ?? 1);
    mark?.remove();
    const tag = number ? "ol" : "ul";
    while (open.length && (open.at(-1)!.level > level || (open.at(-1)!.level === level && open.at(-1)!.list.localName !== tag))) open.pop();
    if (open.at(-1)?.level !== level) {
      const list = doc.createElement(tag);
      // Una que sigue tras un párrafo no vuelve a empezar por el 1.
      if (Number(number) > 1) list.setAttribute("start", number!);
      if (open.length) open.at(-1)!.list.lastElementChild!.append(list);
      else p.before(list);
      open.push({ level, list });
    }
    const item = doc.createElement("li");
    open.at(-1)!.list.append(item);
    item.append(p);
  }
  return doc.body.innerHTML;
}
