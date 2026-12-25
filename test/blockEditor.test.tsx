import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { BlockEditor, markdownToDoc, type BlockEditorHandle, type DocsMedia } from "../src/index";

afterEach(cleanup);

it.each(["Hola.\n\n- a\n", "Hola.\n\n| a |\n| - |\n", "Hola.\n\n---\n"])("%j no cuenta como cambiado por abrirlo, poner el cursor o cambiar de idioma", async (md) => {
  const onChange = vi.fn();
  const editor = (placeholder: string) => <BlockEditor initialValue={markdownToDoc(md)} placeholder={placeholder} onChange={onChange} />;
  const { container, rerender } = render(editor("Escribe"));
  const sheet = await waitFor(() => container.querySelector<HTMLElement>(".ProseMirror")!);
  await waitFor(() => expect(sheet.lastElementChild?.localName).toBe("p"));
  sheet.focus();
  rerender(editor("Write"));
  await waitFor(() => expect(sheet.ariaLabel).toBe("Write"));
  expect(onChange).not.toHaveBeenCalled();
});

const paste = (files: File[], text = "") =>
  fireEvent.paste(document.querySelector(".ProseMirror")!, { clipboardData: { files, getData: (type: string) => (type === "text/plain" ? text : "") } });

/** Pega dos fotos delante de «Uno», que es donde nace el cursor. */
async function pastePhotos(upload?: DocsMedia["upload"], text = "") {
  let editor: BlockEditorHandle | undefined;
  const media = upload && { upload, renderPicker: () => null };
  render(<BlockEditor initialValue={markdownToDoc("Uno\n\nDos\n")} media={media} onEditorReady={(handle) => (editor = handle)} />);
  await waitFor(() => expect(editor).toBeDefined());
  paste(["plato", "vino"].map((name) => new File(["…"], name, { type: "image/jpeg" })), text);
  return editor!;
}

const saved = (photo: File) => ({ id: photo.name, type: "image", previewUrl: `https://media.test/${photo.name}` });

it("las fotos pegadas entran en su orden y en su sitio, aunque se siga escribiendo mientras llegan", async () => {
  const waiting: (() => void)[] = [];
  const editor = await pastePhotos((photo) => new Promise((done) => waiting.push(() => done(saved(photo)))));
  await screen.findByText("Poniendo la foto…");
  paste([], "Cero");
  await waitFor(() => (waiting.shift()?.(), expect(editor.getMarkdown()).toBe("![](https://media.test/plato)\n\n![](https://media.test/vino)\n\nCeroUno\n\nDos\n")));
  expect(screen.queryByRole("status")).toBeNull();
});

it("si una foto no puede entrar, dice por qué", async () => {
  await pastePhotos();
  await screen.findByText("Aquí todavía no se pueden poner fotos ni otros archivos.");
  cleanup();
  await pastePhotos(async () => "Este proyecto no tiene biblioteca.");
  await screen.findByText("Este proyecto no tiene biblioteca.");
  cleanup();
  const editor = await pastePhotos(async (photo) => { if (photo.name === "vino") throw new Error("sin red"); return saved(photo); });
  await screen.findByText("No se pudo poner la foto. Prueba otra vez.");
  expect(editor.getMarkdown()).toBe("![](https://media.test/plato)\n\nUno\n\nDos\n");
});

it("lo copiado de Word, que trae también su foto, entra como texto", async () => {
  const upload = vi.fn();
  const editor = await pastePhotos(upload, "Cero");
  await waitFor(() => expect(editor.getMarkdown()).toBe("CeroUno\n\nDos\n"));
  expect(upload).not.toHaveBeenCalled();
});
