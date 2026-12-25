/**
 * Para el `start` de un bloque propio: dónde empieza una línea por `opening`, o -1. Solo se
 * mira hasta la línea en blanco, que es donde acaba el párrafo: hasta el final, un documento
 * largo tardaba minutos en abrirse.
 */
export const startOf = (opening: string) => (src: string) => {
  const end = src.indexOf("\n\n");
  return `\n${end < 0 ? src : src.slice(0, end)}`.indexOf(`\n${opening}`);
};

/** Una valla de código (``` o ~~~), también dentro de una cita o de una lista. */
const FENCE = /^(?:[ \t>]|[-*+][ \t]|\d{1,9}[.)][ \t])*(`{3,}|~{3,})(.*)$/;

/** Aplica `change` a todo menos a los bloques de código, que se quedan como están. */
export function outsideCode(text: string, change: (part: string) => string): string {
  let out = "";
  let part = "";
  let fence: string | null = null;
  for (const line of text.match(/[^\n]*\n|[^\n]+$/g) ?? []) {
    const [, marks, rest] = FENCE.exec(line.trimEnd()) ?? [];
    if (!fence) {
      // Con comillas invertidas detrás no es una valla, es código en línea.
      if (!marks || (marks[0] === "`" && rest!.includes("`"))) {
        part += line;
        continue;
      }
      fence = marks;
      out += change(part);
      part = "";
      out += line;
    } else if (marks && !rest!.trim() && marks[0] === fence[0] && marks.length >= fence.length) {
      fence = null;
      // El salto de después es de lo de fuera: cuenta como línea en blanco.
      out += line.replace(/\n$/, "");
      part = line.endsWith("\n") ? "\n" : "";
    } else out += line;
  }
  return out + change(part);
}

// Lo escapado y el código en línea se saltan; el resto, `[texto](dirección)`. El texto
// no pasa de otro `[`: si no, una línea de miles de ellos tardaba segundos.
const LINK = /\\.|(`+)(?!`)[\s\S]*?[^`]\1(?!`)|\[((?:\\.|[^[\]\\\n])+)\]\(([^\s()<>]+)\)/g;

/**
 * Un enlace cuyo texto es su propia dirección, como se escribe a mano: la dirección
 * sola, o entre `<>` si pegada a lo de al lado no se leería como enlace.
 */
export function bareLinks(text: string): string {
  return text.replace(LINK, (match, _ticks, label: string | undefined, href: string | undefined, at: number) => {
    if (!label || !href) return match;
    const plain = label.replace(/\\(.)/g, "$1").replace(/&amp;/g, "&");
    const www = /^www\./i.test(plain) && /^https?:\/\//i.test(href) && href.replace(/^https?:\/\//i, "") === plain;
    if (plain !== href && `mailto:${plain}` !== href && !www) return match;
    if (!www && !/^(?:https?:\/\/|mailto:)/i.test(href)) return match;
    const alone = /(?:^|[\s(])$/.test(text.slice(Math.max(0, at - 1), at)) && /^(?:$|\s|[.,;:!?)]+(?:\s|$))/.test(text.slice(at + match.length, at + match.length + 9));
    if (alone && /[\p{L}\p{N}/]$/u.test(plain)) return plain;
    return www ? match : `<${plain}>`;
  });
}

/**
 * El Markdown tal cual se guarda: lo que escribe Tiptap, sin lo que nadie ha
 * escrito. Así, abrir un `.md` y guardarlo sin tocar nada lo deja igual (el
 * escritorio guarda el documento en su `.md`; Studio, en `markdown_cache`).
 *
 * Tiptap escribe cada párrafo vacío como una línea en blanco más (y como
 * `&nbsp;` cuando van seguidos) y deja una línea en blanco de más a cada lado
 * de una tabla. Aquí se quedan en una sola línea en blanco entre bloques, sin
 * líneas vacías al principio ni al final, y el texto acaba en un salto de
 * línea, o vacío si no queda nada. Lo de dentro de un bloque de código no se toca.
 */
export function tidyMarkdown(text: string): string {
  const tidy = outsideCode(text, (part) =>
    bareLinks(part.replace(/^&nbsp;$/gm, "")).replace(/\n{3,}/g, "\n\n")
  ).replace(/^\n+|\s+$/g, "");
  return tidy ? `${tidy}\n` : "";
}

/** Lo que empieza una lista numerada, también las de Tiptap con letras («a.», «iv)»). */
const NUMBER = /^(\s*(?:\d{1,9}|[a-z]{1,2}|[A-Z]{1,2}|[ivxlcdm]+|[IVXLCDM]+))(?=[.)](?:\s|$))/;

/**
 * El texto de un párrafo, con escapado lo que al volver a abrirlo sería otra cosa: un
 * título, una lista o una raya al principio de una línea, y código si empieza con sangría.
 */
export function escapeLineStarts(text: string): string {
  return text
    .replace(NUMBER, "$1\\")
    // En mitad de un párrafo, solo el 1 empieza una lista.
    .replace(/(\n[ \t]*1)(?=[.)][ \t])/g, "$1\\")
    .replace(/^([ \t]*)(?=(?:#{1,6}|[-+])(?:[ \t]|$)|[-=]+[ \t]*$)/gm, "$1\\")
    .replace(/^(?: (?= {3}| {0,2}\t)|\t)/, (space) => `&#${space.charCodeAt(0)};`);
}

/** Sin la marca de orden de bytes (BOM) con la que empiezan algunos `.md`. */
export function withoutBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}
