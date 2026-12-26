import type { Fragment, Node as PMNode, Slice } from "@tiptap/pm/model";

/** Un texto con enlace lleva detrás su dirección, si no es lo que ya dice. */
function inlineText(content: Fragment): string {
  let out = "";
  let label = "";
  content.forEach((node, _offset, index) => {
    const text = node.isText ? node.text! : node.type.name === "hardBreak" ? "\n" : "";
    out += text;
    const href = (n?: PMNode | null) => n?.marks.find((mark) => mark.type.name === "link")?.attrs.href as string | undefined;
    const link = href(node);
    if (!link) return;
    label += text;
    if (href(content.maybeChild(index + 1)) === link) return;
    const bare = (url: string) => url.replace(/^(https?:\/\/|mailto:)/i, "").replace(/\/$/, "");
    if (bare(label.trim()) !== bare(link)) out += ` (${link})`;
    label = "";
  });
  return out;
}

const TIGHT = /^(listItem|taskItem|tableRow)$/;

function blocksText(content: Fragment, parent?: PMNode): string {
  if (content.firstChild?.isInline) return inlineText(content);
  const parts: string[] = [];
  content.forEach((node, _offset, index) => {
    const text = blockText(node, parent, index);
    if (text) parts.push(text);
  });
  const tight = parent ? TIGHT.test(parent.type.name) : content.firstChild && TIGHT.test(content.firstChild.type.name);
  return parts.join(tight || /List$/.test(parent?.type.name ?? "") || parent?.type.name === "table" ? "\n" : "\n\n");
}

function blockText(node: PMNode, parent: PMNode | undefined, index: number): string {
  const { name } = node.type;
  if (name === "horizontalRule") return "---";
  if (name === "mmMedia") return (node.attrs.url as string | null) ?? "";
  // Una fila por línea y un tabulador entre casillas: así lo pega bien una hoja de cálculo.
  if (name === "tableRow") {
    const cells: string[] = [];
    node.forEach((cell) => cells.push(blocksText(cell.content).replace(/\s*\n\s*/g, " ")));
    return cells.join("\t");
  }
  const text = blocksText(node.content, node);
  if (name !== "listItem" && name !== "taskItem") return text;
  const mark = name === "taskItem" ? `[${node.attrs.checked ? "x" : " "}] ` : parent?.type.name === "orderedList" ? `${(parent.attrs.start ?? 1) + index}. ` : "- ";
  return mark + text.replace(/\n(?=.)/g, `\n${" ".repeat(mark.length)}`);
}

/** Lo copiado, para donde solo entra texto (el Bloc de notas, un chat): que se lea. */
export function plainTextOf({ content, openStart, openEnd }: Slice): string {
  // Lo elegido dentro de un solo bloque es su texto: sin la viñeta ni la casilla que lo envuelven.
  for (let open = Math.min(openStart, openEnd); open > 0 && content.childCount === 1; open--) {
    const only = content.firstChild!;
    if (!only.isTextblock && only.childCount > 1) break;
    content = only.content;
  }
  const only = content.childCount === 1 ? content.firstChild : null;
  return only?.isText ? only.text! : blocksText(content);
}
