// El formato y los conversores, sin pintar nada (importar, exportar, el agente).
export { DOC_SCHEMA_VERSION, EMPTY_DOC, docOf, type BlockDoc } from "./lib/doc";
export { markdownToDoc, docToMarkdown, htmlToDoc } from "./lib/headless";
export { buildMmMediaNode, type MmMediaAttrs } from "./lib/mmMedia";
