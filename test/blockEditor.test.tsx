import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { BlockEditor, markdownToDoc } from "../src/index";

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
