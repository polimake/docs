/**
 * El Markdown tal cual se guarda: lo que escribe Tiptap, sin lo que nadie ha
 * escrito. Así, abrir un `.md` y guardarlo sin tocar nada lo deja igual (el
 * escritorio guarda el documento en su `.md`; Studio, en `markdown_cache`).
 *
 * Tiptap escribe cada párrafo vacío como una línea en blanco más (y como
 * `&nbsp;` cuando van seguidos) y deja una línea en blanco de más a cada lado
 * de una tabla. Aquí se quedan en una sola línea en blanco entre bloques, sin
 * líneas vacías al principio ni al final, y el texto acaba en un salto de
 * línea, o vacío si no queda nada.
 */
export function tidyMarkdown(text: string): string {
  const tidy = text
    .replace(/^&nbsp;$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/^\n+|\s+$/g, "");
  return tidy ? `${tidy}\n` : "";
}

/** Sin la marca de orden de bytes (BOM) con la que empiezan algunos `.md`. */
export function withoutBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}
