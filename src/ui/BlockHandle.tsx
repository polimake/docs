"use client";

import * as React from "react";
import type { Editor } from "@tiptap/core";
import { NodeSelection, Selection } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { Plus } from "lucide-react";
import { StudioFloatingBlockHandle } from "@polimake/ui";
import { openSlashAt } from "../lib/slash";
import { useTextos } from "../textos";

/** Un bloque de primer nivel: dónde está en el documento y su caja en el contenedor. */
interface Target {
  pos: number;
  index: number;
  top: number;
  left: number;
  height: number;
}

interface Block {
  pos: number;
  index: number;
  dom: HTMLElement;
}

/** El bloque de primer nivel número `index`, con su elemento. */
function blockAt(view: EditorView, index: number): Block | null {
  const { doc } = view.state;
  if (index < 0 || index >= doc.childCount) return null;
  const pos = doc.resolve(0).posAtIndex(index);
  const dom = view.nodeDOM(pos);
  return dom instanceof HTMLElement ? { pos, index, dom } : null;
}

/** Lo que ocupa el botón «+»: el asa se corre eso a la izquierda para dejarle su sitio. */
const PLUS_WIDTH = 20;

/** Lo que hay que estar en un bloque (ms) para que salgan: de paso, no salen. */
const DWELL_MS = 200;
/** Con el puntero quieto este rato (ms), el asa y el «+» se desvanecen. */
const REST_MS = 1200;
/** Y al salir del editor, casi enseguida. */
const LEAVE_MS = 200;

/** Margen (px) por encima y por debajo de un bloque que aún cuenta como suyo. */
const SLACK = 4;

/**
 * El bloque de primer nivel que cae a la altura `y` (coordenadas de ventana).
 * Van uno debajo de otro: se busca por mitades, midiendo unos pocos bloques y
 * no todos (se llama al mover el puntero).
 */
function blockAtY(view: EditorView, y: number): Block | null {
  let low = 0;
  let high = view.state.doc.childCount - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    const block = blockAt(view, middle);
    if (!block) return null;
    const rect = block.dom.getBoundingClientRect();
    if (y < rect.top - SLACK) high = middle - 1;
    else if (y > rect.bottom + SLACK) low = middle + 1;
    else return block;
  }
  return null;
}

/**
 * El asa de arrastre (estilo Notion): UNA sola, del kit, que se coloca junto al
 * bloque de primer nivel que hay bajo el puntero (o el del cursor, al teclear).
 * Arrastrarla mueve el bloque (la caída la hace ProseMirror, con su línea);
 * su menú lo sube o lo baja, también sin ratón.
 *
 * A su derecha, pegado al texto, el botón «+»: abre el menú de bloques en esa
 * línea, o en una nueva debajo si ya tiene algo.
 *
 * Solo se ven cuando hacen falta: al parar el puntero un momento en un bloque o
 * al quedar el cursor en una línea vacía. Se desvanecen al rato, al escribir y al salir; no mientras se tiene
 * el puntero encima, se arrastra o está abierto su menú. Se quedan en el último
 * bloque: solo dejan de verse.
 */
export function BlockHandle({
  editor,
  containerRef,
}: {
  editor: Editor;
  containerRef: React.RefObject<HTMLElement | null>;
}) {
  const { t } = useTextos();
  const [target, setTarget] = React.useState<Target | null>(null);
  const [shown, setShown] = React.useState(false);
  const [dragging, setDragging] = React.useState(false);
  const [handle, setHandle] = React.useState<HTMLButtonElement | null>(null);
  const controlsRef = React.useRef<HTMLDivElement>(null);
  const targetRef = React.useRef(target);
  targetRef.current = target;
  const draggingRef = React.useRef(dragging);
  draggingRef.current = dragging;

  // Todo lo que puede mover el asa (el puntero, el desplazamiento, cada cambio
  // del editor: texto, cursor, foco) pide UNA medida para el próximo fotograma.
  React.useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let pointerY: number | null = null;
    let frame = 0;
    /** Hacen falta; que se vean ya o no, lo dice `visible`. */
    let wanted = false;
    let visible = false;
    let aimed: number | null = null;
    let reveal: ReturnType<typeof setTimeout> | undefined;
    const show = (next: boolean) => {
      visible = next;
      setShown(next);
    };
    /** Salen al cabo de un momento, ya colocados. */
    const revealSoon = () => {
      clearTimeout(reveal);
      reveal = setTimeout(() => {
        reveal = undefined;
        measure(true);
        show(wanted);
      }, DWELL_MS);
    };
    const measure = (place = false) => {
      frame = 0;
      if (draggingRef.current) return;
      const { view } = editor;
      const block =
        (pointerY !== null ? blockAtY(view, pointerY) : null) ??
        (editor.isFocused ? blockAt(view, view.state.selection.$from.index(0)) : null);
      if (!block) return;
      // Al pasar a otro bloque se desvanecen donde están, y luego salen en el nuevo.
      if (!place && wanted && targetRef.current && targetRef.current.index !== block.index) {
        if (aimed === block.index || controlsRef.current?.matches(":hover")) return;
        aimed = block.index;
        show(false);
        revealSoon();
        return;
      }
      aimed = block.index;
      const box = container.getBoundingClientRect();
      const rect = block.dom.getBoundingClientRect();
      const next: Target = {
        pos: block.pos,
        index: block.index,
        top: rect.top - box.top + container.scrollTop,
        left: rect.left - box.left + container.scrollLeft,
        height: rect.height,
      };
      setTarget((current) =>
        current && (Object.keys(next) as (keyof Target)[]).every((key) => current[key] === next[key])
          ? current
          : next
      );
    };
    const schedule = () => {
      frame ||= requestAnimationFrame(() => measure());
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    const rest = () => {
      const controls = controlsRef.current;
      const inUse =
        draggingRef.current || controls?.matches(":hover") || controls?.querySelector('[aria-expanded="true"]');
      if (inUse) timer = setTimeout(rest, REST_MS);
      else {
        wanted = false;
        clearTimeout(reveal);
        reveal = undefined;
        show(false);
      }
    };
    const restIn = (ms: number) => {
      clearTimeout(timer);
      timer = setTimeout(rest, ms);
    };
    const wake = () => {
      wanted = true;
      restIn(DWELL_MS + REST_MS);
      if (!visible && !reveal) revealSoon();
    };
    let last = "";
    const onMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      // Si lo que se mueve es el texto y no el puntero, no cuenta.
      const at = `${event.clientX},${event.clientY}`;
      if (at === last) return;
      last = at;
      wake();
      pointerY = event.clientY;
      schedule();
    };
    const onLeave = () => {
      pointerY = null;
      restIn(LEAVE_MS);
      schedule();
    };
    // Al escribir manda el cursor, aunque el puntero esté quieto sobre otro
    // bloque: con Intro, el asa pasa a la línea nueva.
    const onUpdate = () => {
      pointerY = null;
      const { $from } = editor.state.selection;
      if (editor.isFocused && $from.depth === 1 && $from.parent.content.size === 0) wake();
      else restIn(0);
      schedule();
    };
    container.addEventListener("pointermove", onMove);
    container.addEventListener("pointerleave", onLeave);
    container.addEventListener("scroll", schedule, true);
    window.addEventListener("resize", schedule);
    editor.on("transaction", schedule);
    editor.on("update", onUpdate);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      clearTimeout(reveal);
      container.removeEventListener("pointermove", onMove);
      container.removeEventListener("pointerleave", onLeave);
      container.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
      editor.off("transaction", schedule);
      editor.off("update", onUpdate);
    };
  }, [editor, containerRef]);

  // Arrastre nativo: el bloque entero como selección de nodo; ProseMirror lo
  // suelta donde caiga y borra el original (`move`).
  React.useEffect(() => {
    if (!handle) return;
    handle.draggable = true;
    const onDragStart = (event: DragEvent) => {
      const current = targetRef.current;
      const { view } = editor;
      const node = current ? view.state.doc.nodeAt(current.pos) : null;
      if (!current || !node || !event.dataTransfer) return;
      const selection = NodeSelection.create(view.state.doc, current.pos);
      view.dispatch(view.state.tr.setSelection(selection));
      event.dataTransfer.clearData();
      event.dataTransfer.setData("text/plain", node.textContent);
      event.dataTransfer.effectAllowed = "move";
      const dom = view.nodeDOM(current.pos);
      if (dom instanceof HTMLElement) event.dataTransfer.setDragImage(dom, 0, 0);
      view.dragging = { slice: selection.content(), move: true };
      setDragging(true);
    };
    // El cursor va con él; si se quedara elegido, lo siguiente que se teclee lo sustituiría.
    const onDragEnd = () => {
      setDragging(false);
      const { state, view } = editor;
      view.dispatch(state.tr.setSelection(Selection.near(state.doc.resolve(state.selection.from), 1)));
    };
    handle.addEventListener("dragstart", onDragStart);
    handle.addEventListener("dragend", onDragEnd);
    return () => {
      handle.removeEventListener("dragstart", onDragStart);
      handle.removeEventListener("dragend", onDragEnd);
    };
  }, [editor, handle]);

  // Marca el contenedor mientras se arrastra: el editor atenúa los demás bloques.
  React.useEffect(() => {
    const container = containerRef.current;
    if (!container || !dragging) return;
    container.setAttribute("data-block-dragging", "");
    return () => container.removeAttribute("data-block-dragging");
  }, [containerRef, dragging]);

  /** Cambia el bloque por su vecino de arriba (-1) o de abajo (1); el cursor va con él. */
  const move = (offset: -1 | 1) => {
    const current = targetRef.current;
    const { state, view } = editor;
    const node = current ? state.doc.nodeAt(current.pos) : null;
    const neighbour = current ? state.doc.maybeChild(current.index + offset) : null;
    if (!current || !node || !neighbour) return;
    const tr = state.tr.delete(current.pos, current.pos + node.nodeSize);
    const at = current.pos + offset * neighbour.nodeSize;
    tr.insert(at, node).setSelection(Selection.near(tr.doc.resolve(at), 1));
    view.dispatch(tr.scrollIntoView());
    editor.commands.focus();
  };

  const count = editor.state.doc.childCount;
  if (!target || target.index >= count) return null;
  return (
    <div
      ref={controlsRef}
      className="contents [&_[data-slot=studio-block-draggable]>div]:duration-200"
    >
      <StudioFloatingBlockHandle
        position={{ ...target, left: target.left - PLUS_WIDTH }}
        handleRef={setHandle}
        visible={shown}
        dragging={dragging}
        labels={{
          handle: t("blockEditor.blockActions"),
          moveUp: t("blockEditor.moveUp"),
          moveDown: t("blockEditor.moveDown"),
        }}
        onMoveUp={target.index > 0 ? () => move(-1) : undefined}
        onMoveDown={target.index < count - 1 ? () => move(1) : undefined}
      />
      <button
        type="button"
        aria-label={t("blockEditor.insertBlock")}
        title={t("blockEditor.insertBlock")}
        // Sin quitarle el foco al texto: lo coge el buscador al abrirse.
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => openSlashAt(editor, target.pos)}
        style={{ top: target.top, left: target.left }}
        className={
          "absolute z-10 -ml-7 mt-0.5 flex h-6 w-5 cursor-pointer select-none items-center justify-center rounded-inner text-muted-foreground/60 transition-opacity duration-200 hover:bg-muted hover:text-muted-foreground focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-ring [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:opacity-100 " +
          (shown && !dragging ? "opacity-100" : "opacity-0")
        }
      >
        <Plus aria-hidden className="size-4" />
      </button>
    </div>
  );
}
