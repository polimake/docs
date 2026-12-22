/** Los textos del plugin. Los del editor los trae el paquete, en el mismo idioma. */
const es = {
  abriendo: "Abriendo…",
  errorAlAbrir: "No se pudo abrir el documento.",
  sinDocumento: "Esta versión de Polimake no puede abrir documentos con este editor.",
  sinSaludo: "El editor de documentos no pudo conectar con Polimake.",
  guardado: "Guardado",
  sin_guardar: "Cambios sin guardar",
  guardando: "Guardando…",
  error: "No se pudo guardar",
  conflicto: "Sin guardar",
  avisoDeConflicto: "Este documento ha cambiado fuera de aquí y tienes cambios sin guardar.",
  recargar: "Cargar la otra versión",
  recargarDetalle: "Se pierden tus cambios",
  quedarse: "Quedarme con la mía",
  quedarseDetalle: "Sustituye a la otra",
  soloLectura: "Solo para leer",
  fichero: "Solo para leer: el fichero no se puede modificar.",
  codificacion: "Solo para leer: no está guardado en UTF-8.",
  no_se_conserva: "Solo para leer: tiene partes que el editor no entiende y se perderían al guardar.",
};

const en: typeof es = {
  abriendo: "Opening…",
  errorAlAbrir: "The document could not be opened.",
  sinDocumento: "This version of Polimake cannot open documents with this editor.",
  sinSaludo: "The document editor could not connect to Polimake.",
  guardado: "Saved",
  sin_guardar: "Unsaved changes",
  guardando: "Saving…",
  error: "Could not save",
  conflicto: "Not saved",
  avisoDeConflicto: "This document has changed elsewhere and you have unsaved changes.",
  recargar: "Load the other version",
  recargarDetalle: "Your changes are lost",
  quedarse: "Keep mine",
  quedarseDetalle: "Replaces the other one",
  soloLectura: "Read only",
  fichero: "Read only: the file cannot be modified.",
  codificacion: "Read only: it is not saved as UTF-8.",
  no_se_conserva: "Read only: it has parts the editor does not understand, and saving would lose them.",
};

export const TEXTOS_DEL_PLUGIN = { es, en };
