"use client";

import * as React from "react";

/**
 * Los textos del editor. El paquete trae los suyos (es, en) para que cualquier
 * anfitrión lo monte sin i18n propio, en el `idioma` que diga. El que tenga
 * i18n (Studio, con su `blockEditor.json`) pasa su `t`, y entonces manda en
 * TODOS los textos: tiene que saber todas las claves de `TEXTOS`.
 *
 * Las claves son las de Studio (`blockEditor.…`): así su `t` vale tal cual.
 */
export type Idioma = "es" | "en";

/** Traducir una clave; `vars` rellena los `{{nombre}}`. */
export type Traducir = (clave: string, vars?: Record<string, unknown>) => string;

const es = {
  placeholder: 'Escribe, o pulsa "/" para insertar un bloque…',
  insertBlock: "Insertar bloque",
  slash: {
    groupBasic: "Bloques",
    groupMedia: "Imágenes y vídeo",
    paragraph: "Texto",
    h1: "Encabezado 1",
    h2: "Encabezado 2",
    h3: "Encabezado 3",
    bulletedList: "Lista con viñetas",
    numberedList: "Lista numerada",
    todoList: "Lista de tareas",
    toggle: "Desplegable",
    callout: "Nota destacada",
    quote: "Cita",
    codeBlock: "Bloque de código",
    divider: "Divisor",
    table: "Tabla",
    image: "Imagen de la biblioteca",
    video: "Vídeo de la biblioteca",
    search: "Insertar un bloque",
    empty: "No hay bloques coincidentes",
  },
  toolbar: {
    bold: "Negrita",
    italic: "Cursiva",
    underline: "Subrayado",
    strikethrough: "Tachado",
    code: "Código",
    highlight: "Resaltar",
    link: "Enlace",
  },
  media: {
    pickTitle: "Elegir de la biblioteca",
    captionPlaceholder: "Añade una descripción…",
    replace: "Reemplazar",
    remove: "Quitar bloque",
    loadError: "No se pudo cargar el archivo",
    adding: "Poniendo la foto…",
    addFailed: "No se pudo poner la foto. Prueba otra vez.",
    noFiles: "Aquí todavía no se pueden poner fotos ni otros archivos.",
    onlyPhotos: "Aquí solo se pueden poner fotos.",
  },
  link: {
    title: "Insertar enlace",
    description: "Añade un enlace http, https o mailto al texto seleccionado.",
    input: "URL",
    submit: "Aplicar enlace",
    cancel: "Cancelar",
    close: "Cerrar",
    invalid: "Introduce una URL http, https o mailto válida y selecciona el texto que quieres enlazar.",
  },
  collapse: "Contraer bloque",
  expand: "Expandir bloque",
  completeTask: "Completar tarea",
  blockActions: "Arrastrar o mover bloque",
  moveUp: "Mover arriba",
  moveDown: "Mover abajo",
  outline: "Índice",
  codeLanguage: "Lenguaje del código",
  plainText: "Sin lenguaje",
  search: {
    find: "Buscar",
    replaceWith: "Reemplazar por",
    replace: "Reemplazar",
    replaceAll: "Todos",
    count: "{{index}} de {{total}}",
    none: "Nada",
    previous: "Anterior",
    next: "Siguiente",
    close: "Cerrar el buscador",
  },
  tableMenu: {
    row: "Opciones de la fila",
    column: "Opciones de la columna",
    rowAbove: "Insertar fila encima",
    rowBelow: "Insertar fila debajo",
    rowEnd: "Añadir fila",
    rowDelete: "Eliminar fila",
    headerRow: "Fila de encabezado",
    columnLeft: "Insertar columna a la izquierda",
    columnRight: "Insertar columna a la derecha",
    columnEnd: "Añadir columna",
    columnDelete: "Eliminar columna",
    left: "Alinear a la izquierda",
    center: "Centrar",
    right: "Alinear a la derecha",
    tableDelete: "Eliminar tabla",
  },
};

type Textos = typeof es;

const en: Textos = {
  placeholder: 'Write, or press "/" to insert a block…',
  insertBlock: "Insert block",
  slash: {
    groupBasic: "Blocks",
    groupMedia: "Images & video",
    paragraph: "Text",
    h1: "Heading 1",
    h2: "Heading 2",
    h3: "Heading 3",
    bulletedList: "Bulleted list",
    numberedList: "Numbered list",
    todoList: "To-do list",
    toggle: "Toggle",
    callout: "Callout",
    quote: "Quote",
    codeBlock: "Code block",
    divider: "Divider",
    table: "Table",
    image: "Image from library",
    video: "Video from library",
    search: "Insert a block",
    empty: "No matching blocks",
  },
  toolbar: {
    bold: "Bold",
    italic: "Italic",
    underline: "Underline",
    strikethrough: "Strikethrough",
    code: "Code",
    highlight: "Highlight",
    link: "Link",
  },
  media: {
    pickTitle: "Pick from library",
    captionPlaceholder: "Add a caption…",
    replace: "Replace",
    remove: "Remove block",
    loadError: "Could not load the file",
    adding: "Adding the photo…",
    addFailed: "Could not add the photo. Try again.",
    noFiles: "Photos and other files cannot be added here yet.",
    onlyPhotos: "Only photos can be added here.",
  },
  link: {
    title: "Insert link",
    description: "Add an http, https or mailto link to the selected text.",
    input: "URL",
    submit: "Apply link",
    cancel: "Cancel",
    close: "Close",
    invalid: "Enter a valid http, https or mailto URL and select the text to link.",
  },
  collapse: "Collapse block",
  expand: "Expand block",
  completeTask: "Complete task",
  blockActions: "Drag or move block",
  moveUp: "Move up",
  moveDown: "Move down",
  outline: "Outline",
  codeLanguage: "Code language",
  plainText: "No language",
  search: {
    find: "Find",
    replaceWith: "Replace with",
    replace: "Replace",
    replaceAll: "All",
    count: "{{index}} of {{total}}",
    none: "None",
    previous: "Previous",
    next: "Next",
    close: "Close search",
  },
  tableMenu: {
    row: "Row options",
    column: "Column options",
    rowAbove: "Insert row above",
    rowBelow: "Insert row below",
    rowEnd: "Add row",
    rowDelete: "Delete row",
    headerRow: "Header row",
    columnLeft: "Insert column left",
    columnRight: "Insert column right",
    columnEnd: "Add column",
    columnDelete: "Delete column",
    left: "Align left",
    center: "Center",
    right: "Align right",
    tableDelete: "Delete table",
  },
};

export const TEXTOS: Record<Idioma, Textos> = { es, en };

const PREFIJO = "blockEditor.";

function delDiccionario(idioma: Idioma, clave: string): string | undefined {
  if (!clave.startsWith(PREFIJO)) return undefined;
  let valor: unknown = TEXTOS[idioma];
  for (const parte of clave.slice(PREFIJO.length).split(".")) {
    if (!valor || typeof valor !== "object") return undefined;
    valor = (valor as Record<string, unknown>)[parte];
  }
  return typeof valor === "string" ? valor : undefined;
}

function rellenar(texto: string, vars?: Record<string, unknown>): string {
  if (!vars) return texto;
  return texto.replace(/\{\{\s*(\w+)\s*\}\}/g, (todo, nombre: string) =>
    nombre in vars ? String(vars[nombre]) : todo
  );
}

/** El `t` del editor: el del anfitrión si lo da; si no, el diccionario del paquete. */
export function crearTraducir(idioma: Idioma = "es", delAnfitrion?: Traducir): Traducir {
  if (delAnfitrion) return delAnfitrion;
  return (clave, vars) =>
    rellenar(delDiccionario(idioma, clave) ?? delDiccionario("es", clave) ?? clave, vars);
}

const TextosContext = React.createContext<Traducir>(crearTraducir("es"));

export function TextosProvider({ t, children }: { t: Traducir; children: React.ReactNode }) {
  return <TextosContext.Provider value={t}>{children}</TextosContext.Provider>;
}

/** Igual que `useFeatureTranslation("blockEditor")` de Studio: `{ t }`. */
export function useTextos(): { t: Traducir } {
  return { t: React.useContext(TextosContext) };
}
