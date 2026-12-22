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
    part.replace(/^&nbsp;$/gm, "").replace(/\n{3,}/g, "\n\n")
  ).replace(/^\n+|\s+$/g, "");
  return tidy ? `${tidy}\n` : "";
}

/** Sin la marca de orden de bytes (BOM) con la que empiezan algunos `.md`. */
export function withoutBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}
