import { mergeAttributes, type AnyExtension, type Node } from "@tiptap/core";
import { ReactNodeViewRenderer } from "@tiptap/react";
import { StarterKit } from "@tiptap/starter-kit";
import { Heading } from "@tiptap/extension-heading";
import { HorizontalRule } from "@tiptap/extension-horizontal-rule";
import { Highlight } from "@tiptap/extension-highlight";
import { TaskItem } from "@tiptap/extension-list";
import { TableKit, TableView } from "@tiptap/extension-table";
import { Placeholder } from "@tiptap/extensions";
import { Markdown } from "@tiptap/markdown";
import type { Node as PMNode } from "@tiptap/pm/model";
import { cn, studioBlockNodeClass as cls, type StudioBlockNodeVariant } from "@polimake/ui";
import { DividerView } from "../ui/blockViews";
import { Callout, ExitBlock, Toggle } from "./blocks";
import { StudioCodeBlock } from "./codeBlock";
import { escapeLineStarts } from "./markdown";
import { StudioListItem, StudioOrderedList, StudioTaskList } from "./lists";
import { MmMedia } from "./mmMedia";
import { SlashCommand } from "./slash";
import { HtmlComment } from "./comment";
import { StudioTable } from "./table";

/**
 * El catálogo de Docs sobre Tiptap (studio#492): lo mismo que tenía con Plate —
 * títulos H1–H3, cita, divisor, nota destacada, desplegable, listas (viñetas,
 * numerada, tareas), tabla, negrita/cursiva/subrayado/tachado/código/resaltado,
 * enlace y el bloque de Media— más los bloques de código.
 *
 * El aspecto es el del kit: los nodos con texto llevan las clases de
 * `StudioBlockNode` en su propio DOM (sin un componente de React por bloque);
 * los que tienen piezas (divisor, nota, desplegable, media) son vistas de React
 * con los componentes del kit.
 */

/** Lo de Tiptap, y que el texto de un párrafo lo siga siendo al volver a abrirlo. */
const StudioStarterKit = StarterKit.extend({
  addExtensions() {
    const extensions = this.parent?.() ?? [];
    return extensions.map((extension) =>
      extension.name !== "paragraph"
        ? extension
        : (extension as Node).extend({
            renderMarkdown(node, helpers, context) {
              const text = this.parent?.(node, helpers, context) ?? "";
              // Una casilla de una tabla no tiene títulos ni listas.
              return context.parentType === "table" ? text : escapeLineStarts(text);
            },
          })
    );
  },
});

/** Lo mismo que pone `StudioBlockNode`: sus clases y su `data-slot`/`data-variant`. */
const attrs = (variant: StudioBlockNodeVariant) => ({
  class: cls(variant),
  "data-slot": "studio-block-node",
  "data-variant": variant,
});

const StudioHeading = Heading.extend({
  // Además de Ctrl+Alt, que en el teclado español es AltGr y escribe | @ #: con Mayúsculas, como las listas (7, 8 y 9).
  addKeyboardShortcuts() {
    const byLevel = this.options.levels.map((level) => [`Mod-Shift-${level}`, () => this.editor.commands.toggleHeading({ level })]);
    return { ...this.parent?.(), ...Object.fromEntries(byLevel), "Mod-Shift-0": () => this.editor.commands.setParagraph() };
  },
  renderHTML({ node, HTMLAttributes }) {
    const levels = this.options.levels as number[];
    const level = levels.includes(node.attrs.level) ? node.attrs.level : levels[0];
    return [
      `h${level}`,
      mergeAttributes(
        this.options.HTMLAttributes,
        HTMLAttributes,
        attrs(`h${level}` as StudioBlockNodeVariant)
      ),
      0,
    ];
  },
}).configure({ levels: [1, 2, 3] });

const StudioDivider = HorizontalRule.extend({
  addNodeView() {
    return ReactNodeViewRenderer(DividerView);
  },
});

/**
 * La casilla de una tarea, apagada en solo lectura (la de Tiptap se deja marcar
 * y se desmarca sola): como `StudioBlockTodo`.
 */
const StudioTaskItem = TaskItem.extend({
  addNodeView() {
    const parent = this.parent?.();
    if (!parent) return null;
    return (props) => {
      const view = parent(props);
      const checkbox = (view.dom as HTMLElement).querySelector<HTMLInputElement>('input[type="checkbox"]');
      if (!checkbox) return view;
      const sync = () => {
        checkbox.disabled = !props.editor.isEditable;
      };
      sync();
      // setEditable avisa con un `update`.
      props.editor.on("update", sync);
      return {
        ...view,
        destroy: () => {
          props.editor.off("update", sync);
          view.destroy?.();
        },
      };
    };
  },
});

/** La tabla en su contenedor del kit (desplazable en horizontal), con sitio debajo para su «+» de añadir fila. */
class StudioTableView extends TableView {
  constructor(node: PMNode, cellMinWidth: number, view: unknown, HTMLAttributes?: Record<string, unknown>) {
    super(node, cellMinWidth, view as never, HTMLAttributes);
    this.dom.className = cn(cls("table"), "mb-5");
  }
}

export function buildBlockEditorExtensions({
  placeholder,
  taskLabel,
}: {
  /** Con una función, se mira cada vez que se pinta. */
  placeholder: string | (() => string);
  /** Nombre accesible de la casilla de una tarea. */
  taskLabel: string;
}): AnyExtension[] {
  return [
    StudioStarterKit.configure({
      heading: false,
      horizontalRule: false,
      codeBlock: false,
      paragraph: { HTMLAttributes: attrs("paragraph") },
      blockquote: { HTMLAttributes: attrs("quote") },
      bold: { HTMLAttributes: attrs("bold") },
      italic: { HTMLAttributes: attrs("italic") },
      underline: { HTMLAttributes: attrs("underline") },
      strike: { HTMLAttributes: attrs("strike") },
      code: { HTMLAttributes: attrs("code") },
      bulletList: { HTMLAttributes: attrs("bulletList") },
      orderedList: false,
      listItem: false,
      link: {
        // Se abre con Ctrl/Cmd+clic (o clic en solo lectura): BlockEditor.
        openOnClick: false,
        autolink: true,
        defaultProtocol: "https",
        HTMLAttributes: { ...attrs("link"), rel: "noopener noreferrer nofollow", target: "_blank" },
      },
      // La línea donde cae un bloque arrastrado: la del kit (bg-info/60).
      dropcursor: { color: false, width: 2, class: "rounded-pill bg-info/60" },
    }),
    StudioHeading,
    StudioCodeBlock,
    StudioListItem.configure({ HTMLAttributes: attrs("listItem") }),
    StudioOrderedList.configure({ HTMLAttributes: attrs("orderedList") }),
    StudioDivider,
    Highlight.configure({ HTMLAttributes: attrs("highlight") }),
    StudioTaskList.configure({ HTMLAttributes: attrs("taskList") }),
    StudioTaskItem.configure({
      nested: true,
      HTMLAttributes: attrs("taskItem"),
      a11y: { checkboxLabel: () => taskLabel },
    }),
    TableKit.configure({
      table: false,
      tableRow: { HTMLAttributes: attrs("row") },
      tableCell: { HTMLAttributes: attrs("cell") },
      tableHeader: { HTMLAttributes: attrs("headerCell") },
    }),
    StudioTable.configure({
      resizable: false,
      // Elegida, es la tabla entera y no el texto de sus casillas: así se mueve sin dejar otra vacía.
      allowTableNodeSelection: true,
      HTMLAttributes: attrs("tableGrid"),
      View: StudioTableView,
    }),
    HtmlComment,
    Callout,
    Toggle,
    ExitBlock,
    MmMedia,
    SlashCommand,
    Placeholder.configure({ placeholder }),
    Markdown,
  ];
}
