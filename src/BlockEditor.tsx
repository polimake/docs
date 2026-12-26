"use client";

import * as React from "react";
import type { JSONContent } from "@tiptap/core";
import type { Transaction } from "@tiptap/pm/state";
import { EditorContent, useEditor } from "@tiptap/react";
import type { EditorView } from "@tiptap/pm/view";
import { StudioBlockEditorSurface } from "@polimake/ui";
import { TextosProvider, crearTraducir, type Idioma, type Traducir } from "./textos";

import type { BlockHost } from "./lib/catalogue";
import { EMPTY_DOC, docOf, type BlockDoc } from "./lib/doc";
import { CodeColors } from "./lib/codeColors";
import { buildBlockEditorExtensions } from "./lib/extensions";
import { wordLists } from "./lib/lists";
import { tidyMarkdown } from "./lib/markdown";
import { buildMmMediaNode } from "./lib/mmMedia";
import { plainTextOf } from "./lib/plainText";
import { Search } from "./lib/search";
import { useZoomDeHoja } from "./lib/zoom";
import { BlockHandle } from "./ui/BlockHandle";
import { FloatingToolbar } from "./ui/FloatingToolbar";
import { CodeLanguage } from "./ui/CodeLanguage";
import { Outline } from "./ui/Outline";
import { SearchBar } from "./ui/SearchBar";
import { SlashMenu } from "./ui/SlashMenu";
import { TableControls } from "./ui/TableControls";
import { Viewport } from "./ui/Viewport";

/** Lo que el anfitrión puede pedirle al editor (guardar, volver al texto). */
export interface BlockEditorHandle {
  /** Los bloques de primer nivel, para `doc_json`. */
  getDoc: () => BlockDoc;
  /** El documento en Markdown, para `markdown_cache` ("" si falla). */
  getMarkdown: () => string;
  focusStart: () => void;
  /** El teclado, al texto, con el cursor donde estaba. */
  focus: () => void;
  /** Abre el buscador (también con Ctrl/Cmd + F, con el foco en el editor). */
  openSearch: () => void;
}

/** Una ficha de la biblioteca (foto o vídeo), como la da el anfitrión. */
export interface DocsMediaFile {
  id: string;
  type: string;
  previewUrl?: string | null;
  videoUrl?: string | null;
  width?: number | null;
  height?: number | null;
}

/**
 * La biblioteca de Media del anfitrión. Sin ella (`media` nulo) el editor no
 * ofrece bloques de foto ni de vídeo (los que ya haya se siguen viendo).
 */
export interface DocsMedia {
  /**
   * El selector de la biblioteca, abierto para una foto o un vídeo. Lo pinta el
   * editor mientras haga falta; `onPick` mete el bloque donde está el cursor.
   */
  renderPicker: (props: {
    kind: "image" | "video";
    title: string;
    onPick: (file: DocsMediaFile) => void;
    onClose: () => void;
  }) => React.ReactNode;
  /**
   * Pegar fichas copiadas en Media (opcional). Es un hook: el editor lo llama
   * en cada pintado, así que tiene que ser SIEMPRE la misma función.
   */
  usePaste?: (props: {
    enabled: boolean;
    within: React.RefObject<HTMLElement | null>;
    onNotice: (notice: string | null) => void;
    onFiles: (files: DocsMediaFile[]) => void;
  }) => void;
  /**
   * Guarda una foto de este equipo, pegada o soltada en el documento, y da su ficha (con `previewUrl`
   * absoluta). Si no puede, el motivo ya escrito para la persona. Sin él, se dice que aquí no entran.
   */
  upload?: (photo: File) => Promise<DocsMediaFile | string>;
  /** Una URL de vista previa de la biblioteca a URL servible (por defecto, tal cual). */
  resolveUrl?: (url: string) => string;
}

const sinPegar: NonNullable<DocsMedia["usePaste"]> = () => {};

export interface BlockEditorProps {
  /**
   * Documento inicial. Solo cuenta al nacer el editor: el anfitrión re-monta
   * con `key` para re-sembrar.
   */
  initialValue?: BlockDoc;
  /** Cambió el contenido (no la selección). */
  onChange?: () => void;
  onEditorReady?: (handle: BlockEditorHandle) => void;
  placeholder?: string;
  readOnly?: boolean;
  /** Abre un enlace del documento. Sin él, en otra pestaña del navegador. */
  onOpenLink?: (url: string) => void;
  /** La biblioteca de Media (null = sin ella: sin bloques de foto ni vídeo). */
  media?: DocsMedia | null;
  /** Idioma de los textos del paquete (por defecto "es"). */
  idioma?: Idioma;
  /** El `t` del anfitrión, con las claves `blockEditor.…` de `TEXTOS` (todas). Sin él, los del paquete. */
  t?: Traducir;
  className?: string;
  /** Encima del texto, en su mismo scroll (el título del documento). */
  header?: React.ReactNode;
  /**
   * `column` (pestaña Docs de un contenido) o `page`: una hoja de Google Docs
   * sobre el escenario (documento suelto de «Carpetas»). Ver StudioBlockEditorSurface.
   */
  surface?: "column" | "page";
}

const tal = (url: string) => url;

const enOtraPestana = (url: string) => void window.open(url, "_blank", "noopener,noreferrer");

/** Un bloque de Media de una ficha (foto o vídeo) de la biblioteca. */
function mediaNodeOf(file: DocsMediaFile, resolveUrl: (url: string) => string = tal) {
  const isVideo = file.type === "video";
  return buildMmMediaNode({
    mediaFileId: file.id,
    mediaKind: isVideo ? "video" : "image",
    url: resolveUrl(file.previewUrl ?? ""),
    videoUrl: (isVideo && resolveUrl(file.videoUrl ?? "")) || null,
    width: file.width ?? null,
    height: file.height ?? null,
  });
}

/** Los ficheros que trae un pegado o algo soltado. Si trae también texto (Word manda además una foto de él), vale el texto. */
const filesOf = (data: DataTransfer | null) => (data && !data.getData("text/plain") ? [...data.files] : []);

/**
 * Los enlaces se abren con Ctrl/Cmd+clic (o clic en solo lectura); un clic
 * normal al editar pone el cursor.
 */
function openLinkOnClick(view: EditorView, event: MouseEvent, open: (url: string) => void): boolean {
  const anchor = (event.target as HTMLElement | null)?.closest?.("a[href]");
  if (!(anchor instanceof HTMLAnchorElement)) return false;
  event.preventDefault();
  if (view.editable && !(event.ctrlKey || event.metaKey)) return false;
  // Como está escrito: `anchor.href` convertiría «otra.md» en una dirección de esta página.
  open(anchor.getAttribute("href")!);
  return true;
}

/**
 * Editor de bloques tipo Notion de Docs, sobre Tiptap (MIT, studio#492).
 * Catálogo curado + bloque de MediaMonster; el selector de la biblioteca lo da
 * el anfitrión (`media`) y el menú «/» lo abre por contexto.
 *
 * Los textos van por contexto a todas las piezas (también a las vistas de los
 * nodos, que Tiptap pinta en portales dentro de `EditorContent`).
 */
export function BlockEditor({ idioma = "es", t: delAnfitrion, ...props }: BlockEditorProps) {
  const t = React.useMemo(() => crearTraducir(idioma, delAnfitrion), [idioma, delAnfitrion]);
  return (
    <TextosProvider t={t}>
      <Editor {...props} t={t} />
    </TextosProvider>
  );
}

function Editor({
  initialValue,
  onChange,
  onEditorReady,
  onOpenLink = enOtraPestana,
  placeholder,
  readOnly = false,
  media = null,
  className,
  header,
  surface = "column",
  t,
}: Omit<BlockEditorProps, "idioma" | "t"> & { t: Traducir }) {
  const containerRef = React.useRef<HTMLDivElement>(null);
  // Ctrl/Cmd + rueda, pellizcar o Ctrl/Cmd +/−/0: zoom del documento, no de la página.
  useZoomDeHoja(containerRef);
  const label = placeholder ?? t("blockEditor.placeholder");

  const onChangeRef = React.useRef(onChange);
  onChangeRef.current = onChange;
  const onOpenLinkRef = React.useRef(onOpenLink);
  onOpenLinkRef.current = onOpenLink;
  const labelRef = React.useRef(label);
  labelRef.current = label;
  const addFilesRef = React.useRef((_files: File[], _pos: number): boolean => false);

  // Una vez por editor. Con las MISMAS opciones en cada pintado `useEditor` no
  // vuelve a configurar la vista (compara por identidad).
  const [options] = React.useState(() => ({
    extensions: [
      ...buildBlockEditorExtensions({
        placeholder: () => labelRef.current,
        taskLabel: t("blockEditor.completeTask"),
      }),
      // Solo pintan: los conversores sin editor no los necesitan.
      CodeColors,
      Search,
    ],
    content: docOf(initialValue),
    editorProps: {
      attributes: { "aria-label": label, class: "outline-none" },
      transformPastedHTML: wordLists,
      clipboardTextSerializer: plainTextOf,
      handlePaste: (view: EditorView, event: ClipboardEvent) =>
        addFilesRef.current(filesOf(event.clipboardData), view.state.selection.to),
      handleDOMEvents: { click: (view: EditorView, event: MouseEvent) => openLinkOnClick(view, event, onOpenLinkRef.current) },
      // Con Ctrl/Cmd no se elige el párrafo entero: lo siguiente que se teclee lo sustituiría.
      handleClick: (_view: EditorView, _pos: number, event: MouseEvent) => event.ctrlKey || event.metaKey,
    },
  }));
  const editor = useEditor({
    ...options,
    editable: !readOnly,
    // Next pinta en el servidor: el editor nace en el cliente.
    immediatelyRender: false,
    // Cada pieza se suscribe a lo suyo (useEditorState): sin repintar todo por tecla.
    shouldRerenderOnTransaction: false,
    onUpdate: () => onChangeRef.current?.(),
  });

  React.useEffect(() => {
    if (editor && editor.isEditable === readOnly) editor.setEditable(!readOnly);
  }, [editor, readOnly]);

  // Al cambiar de idioma cambia la guía: se repinta sin tocar el documento.
  React.useEffect(() => {
    if (!editor) return;
    editor.view.dom.ariaLabel = label;
    // Si acaba en lista, tabla o divisor, Tiptap le pone una línea vacía detrás con lo primero que pase, aunque
    // sea poner el cursor: que sea ahora, sin contar como un cambio ni como algo que deshacer.
    editor.view.dispatch(editor.state.tr.setMeta("preventUpdate", true).setMeta("addToHistory", false));
  }, [editor, label]);

  const [searching, setSearching] = React.useState(false);
  const openSearch = React.useCallback(() => {
    setSearching(true);
    containerRef.current?.querySelector<HTMLInputElement>("[data-docs-search]")?.select();
  }, []);
  // Ctrl/Cmd + F (o + H) busca en el documento y no en la página, si se está en él.
  React.useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
      if (event.key.toLowerCase() !== "f" && !(event.ctrlKey && event.key.toLowerCase() === "h")) return;
      event.preventDefault();
      openSearch();
    };
    container.addEventListener("keydown", onKeyDown);
    return () => container.removeEventListener("keydown", onKeyDown);
  }, [openSearch]);

  const onEditorReadyRef = React.useRef(onEditorReady);
  onEditorReadyRef.current = onEditorReady;
  React.useEffect(() => {
    if (!editor) return;
    onEditorReadyRef.current?.({
      getDoc: () => editor.getJSON().content ?? EMPTY_DOC,
      getMarkdown: () => {
        try {
          return tidyMarkdown(editor.getMarkdown());
        } catch {
          return "";
        }
      },
      focusStart: () => {
        editor.commands.focus("start");
      },
      focus: () => editor.view.focus(),
      openSearch,
    });
  }, [editor, openSearch]);

  // Ficheros soltados en cualquier sitio de la hoja: donde se sueltan, o al final si es fuera del texto.
  React.useEffect(() => {
    const container = containerRef.current;
    if (!container || !editor || readOnly) return;
    const onDrag = (event: DragEvent) => {
      const { view, state } = editor;
      if (view.dragging || !event.dataTransfer?.types.includes("Files")) return;
      if (event.type === "drop") {
        const at = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos ?? state.doc.content.size;
        if (!addFilesRef.current(filesOf(event.dataTransfer), at)) return;
      }
      event.preventDefault();
    };
    container.addEventListener("dragover", onDrag);
    // Antes que el editor, que así no lo toca: de una foto de una web solo se quedaría con el hueco.
    container.addEventListener("drop", onDrag, true);
    return () => {
      container.removeEventListener("dragover", onDrag);
      container.removeEventListener("drop", onDrag, true);
    };
  }, [editor, readOnly]);

  const [pickerKind, setPickerKind] = React.useState<"image" | "video" | null>(null);
  const requestMediaInsert = React.useCallback(
    (kind: "image" | "video") => {
      if (readOnly || !media) return;
      setPickerKind(kind);
    },
    [readOnly, media]
  );
  const hasMedia = Boolean(media);
  const host = React.useMemo<BlockHost>(
    () => ({ hasMedia, requestMediaInsert }),
    [hasMedia, requestMediaInsert]
  );

  const [notice, setNotice] = React.useState<string | null>(null);
  const adding = t("blockEditor.media.adding");
  React.useEffect(() => {
    if (!notice || notice === adding) return;
    const timer = setTimeout(() => setNotice(null), 8000);
    return () => clearTimeout(timer);
  }, [notice, adding]);

  // Pegar fichas copiadas en Media (otra pestaña): un bloque de Media por ficha
  // donde esté el cursor. Solo fotos y vídeos; lo demás no tiene bloque.
  const usePaste = media?.usePaste ?? sinPegar;
  usePaste({
    enabled: !readOnly && hasMedia,
    within: containerRef,
    onNotice: setNotice,
    onFiles: (files) => {
      const blocks = files
        .filter((f) => f.type === "image" || f.type === "video")
        .map((f) => mediaNodeOf(f, media?.resolveUrl));
      if (!blocks.length || !editor) return;
      editor.chain().focus().insertContent(blocks).run();
    },
  });

  const addPhotos = async (photos: File[], pos: number) => {
    if (!media?.upload || !editor) return setNotice(t("blockEditor.media.noFiles"));
    if (!photos.length) return setNotice(t("blockEditor.media.onlyPhotos"));
    // Mientras se guardan se puede seguir escribiendo: su sitio se mueve con el texto.
    const follow = ({ transaction }: { transaction: Transaction }) => void (pos = transaction.mapping.map(pos, -1));
    editor.on("transaction", follow);
    setNotice(adding);
    const blocks: JSONContent[] = [];
    let problem: string | null = null;
    for (const photo of photos) {
      const file = await media.upload(photo).catch(() => t("blockEditor.media.addFailed"));
      if (typeof file === "string") problem = file;
      else blocks.push(mediaNodeOf(file, media.resolveUrl));
    }
    if (editor.isDestroyed) return;
    editor.off("transaction", follow);
    if (blocks.length) editor.commands.insertContentAt(pos, blocks, { updateSelection: false });
    setNotice(problem);
  };
  addFilesRef.current = (files, pos) => {
    if (files.length) void addPhotos(files.filter((file) => file.type.startsWith("image/")), pos);
    return files.length > 0;
  };

  const handlePick = (file: DocsMediaFile) => {
    if (readOnly || !media || !pickerKind || !editor) return;
    editor.chain().focus().insertContent(mediaNodeOf(file, media.resolveUrl)).run();
    setPickerKind(null);
  };

  // Las piezas de edición (menús, barra, asa) solo existen con el editor editable.
  const editing = editor && !readOnly ? editor : null;
  return (
    <>
      <StudioBlockEditorSurface
        ref={containerRef}
        variant={surface}
        // En una hoja estrecha, el mismo hueco a la izquierda que la columna: caben el asa y el «+».
        className={[
          "max-sm:[&_[data-slot=studio-block-editor-sheet]>div]:pl-12",
          // Al arrastrar un bloque (lo marca el asa), los demás se atenúan.
          "[&_.ProseMirror>*]:transition-opacity [&_.ProseMirror>*]:duration-200",
          // Un bloque elegido entero (un divisor, una foto): se ve cuál borra Supr.
          "not-data-[block-dragging]:[&_.ProseMirror-selectednode]:outline-2 [&_.ProseMirror-selectednode]:outline-offset-2 [&_.ProseMirror-selectednode]:outline-primary",
          // Las casillas elegidas al arrastrar por la tabla: se ve cuáles vacía Supr.
          "[&_.selectedCell]:bg-info/20",
          "data-[block-dragging]:[&_[data-docs-table-controls]]:hidden",
          "data-[block-dragging]:[&_.ProseMirror>:not(.ProseMirror-selectednode)]:opacity-35",
          className,
        ].filter(Boolean).join(" ")}
        header={
          // En columna, siempre con cabecera al editar: así el que se desplaza es el contenedor.
          header || (editing && surface === "column") ? <>{header}</> : undefined
        }
        label={label}
        renderEditor={({ className: contentClassName }) => (
          <EditorContent editor={editor} className={contentClassName} />
        )}
        toolbar={
          editor ? (
            <>
              {editing ? (
                <>
                  <FloatingToolbar editor={editing} containerRef={containerRef} />
                  <BlockHandle editor={editing} containerRef={containerRef} />
                  <TableControls editor={editing} containerRef={containerRef} />
                  <CodeLanguage editor={editing} containerRef={containerRef} />
                  <SlashMenu editor={editing} host={host} />
                </>
              ) : null}
              <Viewport containerRef={containerRef}>
                {({ width }) => (
                  <>
                    {searching ? (
                      <SearchBar editor={editor} editable={!readOnly} onClose={() => setSearching(false)} />
                    ) : (
                      <Outline editor={editor} containerRef={containerRef} width={width} />
                    )}
                    {notice ? (
                      <p
                        role="status"
                        className="absolute inset-x-4 bottom-4 mx-auto w-fit rounded-control border border-border bg-popover px-3 py-2 text-sm text-popover-foreground shadow-md"
                      >
                        {notice}
                      </p>
                    ) : null}
                  </>
                )}
              </Viewport>
            </>
          ) : undefined
        }
      />

      {!readOnly && media && pickerKind
        ? media.renderPicker({
            kind: pickerKind,
            title: t("blockEditor.media.pickTitle"),
            onPick: handlePick,
            onClose: () => setPickerKind(null),
          })
        : null}
    </>
  );
}
