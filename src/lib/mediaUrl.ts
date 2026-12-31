/**
 * Solo URLs http(s) absolutas sobreviven al render (anti `javascript:` en doc_json).
 *
 * Aparte de mmMedia.ts para que la miniatura de documentos
 * (`StudioDocPagePreview`, en brand) pueda sanear sin arrastrar el editor, que mmMedia.ts importa para su nodo.
 */
export function sanitizeMediaUrl(url: unknown): string {
  if (typeof url !== 'string') return '';
  return /^https?:\/\//i.test(url) ? url : '';
}
