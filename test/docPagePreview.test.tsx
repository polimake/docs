import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { DocPagePreview } from "../src/preview";

afterEach(cleanup);

// Un documento como los que guarda el editor (JSON de Tiptap).
const text = (value: string, marks?: object[]) => ({ type: "text", text: value, ...(marks ? { marks } : {}) });
const paragraph = (...content: object[]) => ({ type: "paragraph", content });
const BLOCKS = [
  { type: "heading", attrs: { level: 2 }, content: [text("Plan de marzo")] },
  paragraph(text("Texto "), text("en negrita", [{ type: "bold" }]), text(" y "), text("un enlace", [{ type: "link", attrs: { href: "https://x.test" } }])),
  { type: "bulletList", content: [{ type: "listItem", content: [paragraph(text("viñeta"))] }] },
  { type: "orderedList", attrs: { start: 2 }, content: [{ type: "listItem", content: [paragraph(text("segundo"))] }] },
  { type: "taskList", content: [{ type: "taskItem", attrs: { checked: true }, content: [paragraph(text("hecho"))] }] },
  { type: "blockquote", content: [paragraph(text("una cita"))] },
  { type: "horizontalRule" },
  { type: "callout", content: [paragraph(text("una nota"))] },
  { type: "mmMedia", attrs: { mediaKind: "image", url: "https://light-media.test/a.webp", width: 1200, height: 800 } },
  { type: "mmMedia", attrs: { mediaKind: "image", url: "javascript:alert(1)" } },
  { type: "table", content: [{ type: "tableRow", content: [{ type: "tableHeader", content: [paragraph(text("Celda"))] }] }] },
  { type: "toggle", content: [paragraph(text("Desplegable")), paragraph(text("dentro, plegado"))] },
];

it("pinta el título y los bloques con las piezas del editor, sin nada interactivo dentro", () => {
  const { container } = render(<DocPagePreview title="Guion" untitledLabel="Sin título" blocks={BLOCKS} />);
  const page = container.querySelector('[data-slot="doc-page-preview"]')!;
  expect(page.getAttribute("aria-hidden")).toBe("true");

  expect(page.querySelector('[data-slot="doc-page-preview-title"]')?.textContent).toBe("Guion");
  expect(page.querySelector("h2")?.textContent).toBe("Plan de marzo");
  expect(page.querySelector("strong")?.textContent).toBe("en negrita");
  expect(page.querySelector("blockquote")?.textContent).toBe("una cita");
  expect(page.querySelector("hr")).not.toBeNull();
  expect(page.querySelector('ol[start="2"]')?.textContent).toBe("segundo");
  expect(page.querySelector("th")?.textContent).toBe("Celda");
  expect(page.querySelector("li.line-through")?.textContent).toBe("hecho");
  expect(page.querySelector("ul")?.textContent).toBe("viñeta");
  // El desplegable, cerrado: su título y nada de dentro.
  expect(page.textContent).toContain("Desplegable");
  expect(page.textContent).not.toContain("dentro, plegado");

  // La imagen sale con su URL del CDN; una URL peligrosa no llega a <img>.
  const images = [...page.querySelectorAll("img")].map((img) => img.getAttribute("src"));
  expect(images).toEqual(["https://light-media.test/a.webp"]);

  // Vive dentro del enlace de la tesela: ni enlaces, ni casillas, ni vídeo.
  expect(page.querySelector("a, input, button, video")).toBeNull();
  expect(page.textContent).toContain("un enlace");
});

it("todo recto: la hoja quita las esquinas redondas de todo lo de dentro", () => {
  const { container } = render(<DocPagePreview title="Guion" untitledLabel="Sin título" blocks={BLOCKS} />);
  const page = container.querySelector('[data-slot="doc-page-preview"]')!;
  expect(page.className).toContain("rounded-none");
  expect(page.className).toContain("[&_*]:!rounded-none");
});

it("sin título enseña el marcador apagado, y el título es lo más grande de la hoja", () => {
  const { container } = render(<DocPagePreview title="" untitledLabel="Sin título" blocks={[]} pageWidth={300} />);
  const title = container.querySelector<HTMLElement>('[data-slot="doc-page-preview-title"]')!;
  expect(title.textContent).toBe("Sin título");
  expect(title.className).toContain("text-muted-foreground");
  expect(title.style.fontSize).toBe("30px");
  // Los encabezados del texto van por debajo del título (h1 24, h2 20, h3 17).
  const page = container.querySelector('[data-slot="doc-page-preview"]')!;
  expect(page.innerHTML).toContain("!text-[24px]");
});
