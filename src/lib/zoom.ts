import * as React from "react";

/**
 * El zoom del navegador, sobre la hoja: con el editor abierto, Ctrl/Cmd + rueda,
 * pellizcar en el trackpad (llega como rueda con Ctrl; en Safari, como gesto) y
 * Ctrl/Cmd + «+», «−» y «0» agrandan o achican SOLO el documento, desde el
 * centro, y no la página entera: la cabecera de la app se queda como está.
 *
 * Se hace con `zoom` de CSS sobre la hoja (`page`) o sobre el título y el texto
 * (`column`): cambia la maqueta y no solo el dibujo, así que el scroll, la
 * selección y las posiciones de los menús siguen cuadrando. Tras cada cambio se
 * mantiene el punto del centro de la vista en el centro.
 */

export const ZOOM_MIN = 0.5;
export const ZOOM_MAX = 3;
const PASO = 1.1;

export function limitarZoom(valor: number): number {
  if (!Number.isFinite(valor)) return 1;
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(valor * 100) / 100));
}

/** El zoom que deja una tecla con Ctrl/Cmd (`null`: no es de zoom). */
export function zoomDeTecla(key: string, actual: number): number | null {
  if (key === "+" || key === "=") return limitarZoom(actual * PASO);
  if (key === "-" || key === "_") return limitarZoom(actual / PASO);
  if (key === "0") return 1;
  return null;
}

/** Lo que se agranda: la hoja o, sin hoja, el título y el texto. */
function objetivos(contenedor: HTMLElement): HTMLElement[] {
  const hoja = contenedor.querySelector<HTMLElement>('[data-slot="studio-block-editor-sheet"]');
  if (hoja) return [hoja];
  const texto = contenedor.querySelector<HTMLElement>(".block-editor-content");
  if (!texto) return [];
  const cabecera = texto.previousElementSibling;
  return cabecera instanceof HTMLElement ? [cabecera, texto] : [texto];
}

export function useZoomDeHoja(contenedorRef: React.RefObject<HTMLElement | null>, activo = true) {
  const zoomRef = React.useRef(1);

  React.useEffect(() => {
    if (!activo) return;
    const aplicar = (siguiente: number) => {
      const contenedor = contenedorRef.current;
      const anterior = zoomRef.current;
      if (!contenedor || siguiente === anterior) return;
      // El punto del centro de la vista, para dejarlo donde estaba.
      const cx = contenedor.scrollLeft + contenedor.clientWidth / 2;
      const cy = contenedor.scrollTop + contenedor.clientHeight / 2;
      zoomRef.current = siguiente;
      for (const el of objetivos(contenedor)) el.style.zoom = siguiente === 1 ? "" : String(siguiente);
      const ratio = siguiente / anterior;
      contenedor.scrollLeft = Math.max(0, cx * ratio - contenedor.clientWidth / 2);
      contenedor.scrollTop = Math.max(0, cy * ratio - contenedor.clientHeight / 2);
    };

    const alRodar = (event: WheelEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      event.preventDefault();
      // Pellizcar da pasos pequeños; la rueda, de ~100: la exponencial vale para los dos.
      const delta = Math.max(-50, Math.min(50, event.deltaY));
      aplicar(limitarZoom(zoomRef.current * Math.exp(-delta * 0.01)));
    };
    const alTeclear = (event: KeyboardEvent) => {
      // Lo que ya usa el editor no es del zoom: Ctrl+Mayús+0 da «=» en el teclado español.
      if (event.defaultPrevented || !(event.ctrlKey || event.metaKey) || event.altKey) return;
      const siguiente = zoomDeTecla(event.key, zoomRef.current);
      if (siguiente === null) return;
      event.preventDefault();
      aplicar(siguiente);
    };
    // Safari: pellizcar en el trackpad llega como gesto, con su escala acumulada.
    let alEmpezar = 1;
    const alEmpezarGesto = (event: Event) => {
      event.preventDefault();
      alEmpezar = zoomRef.current;
    };
    const alCambiarGesto = (event: Event) => {
      event.preventDefault();
      const escala = (event as Event & { scale?: number }).scale ?? 1;
      aplicar(limitarZoom(alEmpezar * escala));
    };

    window.addEventListener("wheel", alRodar, { passive: false });
    window.addEventListener("keydown", alTeclear);
    window.addEventListener("gesturestart", alEmpezarGesto);
    window.addEventListener("gesturechange", alCambiarGesto);
    return () => {
      window.removeEventListener("wheel", alRodar);
      window.removeEventListener("keydown", alTeclear);
      window.removeEventListener("gesturestart", alEmpezarGesto);
      window.removeEventListener("gesturechange", alCambiarGesto);
    };
  }, [contenedorRef, activo]);
}
