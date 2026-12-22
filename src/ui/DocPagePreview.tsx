"use client";

import * as React from "react";
import { ChevronRight } from "lucide-react";
import {
  StudioBlockCallout,
  StudioBlockDivider,
  StudioBlockList,
  StudioBlockMedia,
  StudioBlockNode,
  StudioBlockTable,
  type StudioBlockNodeVariant,
} from "@polimake/ui";
import { CODE_BLOCK_CLASS } from "../lib/codeBlockClass";
import { sanitizeMediaUrl } from "../lib/mediaUrl";

/**
 * La primera página de un documento en miniatura, para las teselas de una
 * rejilla («Carpetas» en Studio): los primeros bloques con el MISMO aspecto que
 * en el editor (las piezas `StudioBlock*` de @polimake/ui), maquetados a ancho
 * de página real y escalados al de la tesela.
 *
 * - Con el título arriba, lo más grande de la hoja; los encabezados del texto, por debajo.
 * - Todo recto: ni la hoja ni lo de dentro (notas, código, casillas) lleva esquinas redondas.
 * - Sin editor a propósito: una rejilla puede tener decenas de teselas.
 * - Decorativa (`aria-hidden`) y sin nada interactivo (ni enlaces, ni casillas,
 *   ni vídeo): vive dentro del enlace de la tesela. Las URL de imagen se sanean
 *   (solo http/https).
 */

type DocNode = Record<string, unknown>;

/** Ancho de la página: la columna del editor (680 px) más sus márgenes. */
const PAGE_WIDTH = 760;

const MARK_VARIANTS: Record<string, StudioBlockNodeVariant> = {
  bold: "bold",
  italic: "italic",
  underline: "underline",
  strike: "strike",
  code: "code",
  highlight: "highlight",
};

const noop = () => {};
const MEDIA_LABELS = { caption: "", loadError: "", remove: "" };

function childrenOf(node: DocNode): DocNode[] {
  return Array.isArray(node.content)
    ? node.content.filter((child): child is DocNode => Boolean(child) && typeof child === "object")
    : [];
}

function attrsOf(node: DocNode): DocNode {
  return node.attrs && typeof node.attrs === "object" ? (node.attrs as DocNode) : {};
}

function marksOf(node: DocNode): string[] {
  return Array.isArray(node.marks)
    ? node.marks.flatMap((mark) =>
        mark && typeof mark === "object" && typeof (mark as DocNode).type === "string"
          ? [(mark as DocNode).type as string]
          : []
      )
    : [];
}

/** Un texto con sus marcas. Un enlace aquí es un `span`: la tesela ya es un enlace. */
function renderText(node: DocNode, key: React.Key): React.ReactNode {
  let out: React.ReactNode = typeof node.text === "string" ? node.text : "";
  const marks = marksOf(node);
  for (const mark of marks) {
    const variant = MARK_VARIANTS[mark];
    if (variant) out = <StudioBlockNode variant={variant}>{out}</StudioBlockNode>;
  }
  if (marks.includes("link")) {
    out = (
      <StudioBlockNode variant="link" asChild>
        <span>{out}</span>
      </StudioBlockNode>
    );
  }
  return <React.Fragment key={key}>{out}</React.Fragment>;
}

/** Lo de dentro de un párrafo o título: texto y saltos de línea. */
function renderInline(node: DocNode): React.ReactNode {
  return childrenOf(node).map((child, index) =>
    child.type === "hardBreak" ? <br key={index} /> : renderText(child, index)
  );
}

function renderBlocks(nodes: DocNode[]): React.ReactNode {
  return nodes.map((node, index) => renderBlock(node, index));
}

function renderBlock(node: DocNode, key: React.Key): React.ReactNode {
  const attrs = attrsOf(node);
  switch (node.type) {
    case "heading": {
      const level = attrs.level === 1 || attrs.level === 2 ? attrs.level : 3;
      return (
        <StudioBlockNode key={key} variant={`h${level}`}>
          {renderInline(node)}
        </StudioBlockNode>
      );
    }
    case "blockquote":
      return (
        <StudioBlockNode key={key} variant="quote">
          {renderBlocks(childrenOf(node))}
        </StudioBlockNode>
      );
    case "codeBlock":
      return (
        <pre key={key} className={CODE_BLOCK_CLASS}>
          {renderInline(node)}
        </pre>
      );
    case "horizontalRule":
      return (
        <StudioBlockNode key={key} variant="divider">
          <StudioBlockDivider />
        </StudioBlockNode>
      );
    case "callout":
      return (
        <StudioBlockNode key={key} variant="callout">
          <StudioBlockCallout>{renderBlocks(childrenOf(node))}</StudioBlockCallout>
        </StudioBlockNode>
      );
    case "toggle": {
      // Cerrado, como se abre en el editor: solo su título.
      const [summary] = childrenOf(node);
      return (
        <StudioBlockNode key={key} variant="toggle">
          <ChevronRight className="absolute left-1 top-1.5 size-4 text-muted-foreground" aria-hidden />
          {summary ? renderBlock(summary, 0) : null}
        </StudioBlockNode>
      );
    }
    case "bulletList":
    case "orderedList": {
      const items = childrenOf(node).map((item, index) => (
        <StudioBlockNode key={index} variant="listItem">
          {renderBlocks(childrenOf(item))}
        </StudioBlockNode>
      ));
      const start = typeof attrs.start === "number" && attrs.start !== 1 ? attrs.start : undefined;
      return node.type === "orderedList" ? (
        <StudioBlockNode key={key} variant="orderedList" asChild>
          <ol start={start}>{items}</ol>
        </StudioBlockNode>
      ) : (
        <StudioBlockNode key={key} variant="bulletList">
          {items}
        </StudioBlockNode>
      );
    }
    case "taskList":
      return (
        <div key={key}>
          {childrenOf(node).map((item, index) => {
            const checked = Boolean(attrsOf(item).checked);
            return (
              <StudioBlockList key={index} todo checked={checked} marker={<TodoBox checked={checked} />}>
                {renderBlocks(childrenOf(item))}
              </StudioBlockList>
            );
          })}
        </div>
      );
    case "table":
      return (
        <StudioBlockNode key={key} variant="table">
          <StudioBlockTable>
            {childrenOf(node).map((row, r) => (
              <StudioBlockNode key={r} variant="row">
                {childrenOf(row).map((cell, c) => (
                  <StudioBlockNode key={c} variant={cell.type === "tableHeader" ? "headerCell" : "cell"}>
                    {renderBlocks(childrenOf(cell))}
                  </StudioBlockNode>
                ))}
              </StudioBlockNode>
            ))}
          </StudioBlockTable>
        </StudioBlockNode>
      );
    case "mmMedia": {
      const url = sanitizeMediaUrl(attrs.url);
      const aspect =
        typeof attrs.width === "number" && typeof attrs.height === "number" && attrs.height > 0
          ? attrs.width / attrs.height
          : null;
      // Un vídeo se enseña por su póster: nada de reproducir dentro de una tesela.
      return (
        <StudioBlockNode key={key} variant="media">
          <StudioBlockMedia
            kind="image"
            src={url || undefined}
            aspectRatio={aspect}
            caption={typeof attrs.caption === "string" ? attrs.caption : ""}
            readOnly
            labels={MEDIA_LABELS}
            onCaptionChange={noop}
            onRemove={noop}
          />
        </StudioBlockNode>
      );
    }
    default:
      return (
        <StudioBlockNode key={key} variant="paragraph">
          {renderInline(node)}
        </StudioBlockNode>
      );
  }
}

/** La casilla de una tarea, dibujada: una de verdad sería un control dentro del enlace de la tesela. */
function TodoBox({ checked }: { checked: boolean }) {
  return (
    <span className="absolute left-0 top-0 flex size-6 items-center justify-center">
      <span
        className={
          checked ? "size-4 border border-primary bg-primary" : "size-4 border border-muted-foreground/60"
        }
      />
    </span>
  );
}

export interface DocPagePreviewProps {
  title: string;
  /** Si no hay título: se pinta apagado, como el marcador de posición del editor. */
  untitledLabel: string;
  /** Los bloques del documento, tal cual los guarda el editor (`doc_json`). */
  blocks: readonly Record<string, unknown>[];
  /**
   * Ancho al que se maqueta la página antes de escalarla (760 por defecto, el del
   * editor). Una tesela pequeña lo baja para que el texto se lea: menos ancho,
   * letra más grande en proporción.
   */
  pageWidth?: number;
  className?: string;
}

/**
 * La escala de la miniatura. En el editor el título y un H1 miden lo mismo (40 px) y
 * el texto 16; en una hoja estrecha eso deja los encabezados enormes. Aquí el título
 * manda (es lo más grande) y los encabezados bajan por debajo de él, con menos aire.
 */
const TITLE_PX = 30;
const SCALE =
  "[&_[data-variant=h1]]:!mt-4 [&_[data-variant=h1]]:!text-[24px] " +
  "[&_[data-variant=h2]]:!mt-3 [&_[data-variant=h2]]:!text-[20px] " +
  "[&_[data-variant=h3]]:!mt-2 [&_[data-variant=h3]]:!text-[17px]";

export function DocPagePreview({ title, untitledLabel, blocks, pageWidth = PAGE_WIDTH, className }: DocPagePreviewProps) {
  const frameRef = React.useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = React.useState(0);

  // La página se maqueta a su ancho real y se escala al de la tesela: así las
  // proporciones (títulos, imágenes, márgenes) son las del documento.
  React.useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const update = () => setScale(frame.clientWidth / pageWidth);
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(frame);
    return () => observer.disconnect();
  }, [pageWidth]);

  return (
    <div
      ref={frameRef}
      aria-hidden
      data-slot="doc-page-preview"
      className={[
        // Todo recto, también lo de las piezas del editor (notas, código, imágenes).
        "pointer-events-none relative h-full w-full select-none overflow-hidden rounded-none bg-card [&_*]:!rounded-none",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <div
        className={`origin-top-left px-8 pb-8 pt-9 text-base leading-[1.6] text-foreground ${SCALE}`}
        style={{
          width: pageWidth,
          transform: `scale(${scale})`,
          visibility: scale > 0 ? "visible" : "hidden",
        }}
      >
        <p
          data-slot="doc-page-preview-title"
          className={
            "font-brand-serif font-normal leading-[1.15] tracking-tight " +
            (title ? "text-foreground" : "text-muted-foreground/40")
          }
          style={{ fontSize: TITLE_PX }}
        >
          {title || untitledLabel}
        </p>
        <div className="pt-2">{blocks.map((block, index) => renderBlock(block, index))}</div>
      </div>
    </div>
  );
}
