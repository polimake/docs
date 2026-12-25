"use client";

import { useCallback, useState } from "react";
import { StudioEditorLinkDialog } from "@polimake/ui";
import { useTextos } from "../textos";

/**
 * El diálogo «Insertar enlace» de la barra flotante y su estado (abierto, lo
 * escrito y si se rechazó). Teclear quita el error. Copia de
 * `shared/ui/editor-link-dialog` de Studio, con los textos del paquete.
 */
export function useLinkDraft() {
  const [open, setOpen] = useState(false);
  const [value, setValueState] = useState("");
  const [invalid, setInvalid] = useState(false);
  const begin = useCallback((initial = "") => {
    setValueState(initial);
    setInvalid(false);
    setOpen(true);
  }, []);
  const setValue = useCallback((next: string) => {
    setValueState(next);
    setInvalid(false);
  }, []);
  return { open, setOpen, value, setValue, invalid, reject: () => setInvalid(true), close: () => setOpen(false), begin };
}

interface EditorLinkDialogProps {
  draft: ReturnType<typeof useLinkDraft>;
  onSubmit: () => void;
  disabled?: boolean;
  onReturnFocus?: () => void;
}

/** Al abrirse, el cursor en la caja: el diálogo de brand se lo queda él, y lo tecleado se perdía. */
const focusInput = (dialog: HTMLElement | null) => {
  const input = dialog?.querySelector("input");
  input?.focus();
  input?.select();
};

export function EditorLinkDialog({ draft, onSubmit, disabled, onReturnFocus }: EditorLinkDialogProps) {
  const { t } = useTextos();
  return (
    <StudioEditorLinkDialog
      ref={focusInput}
      open={draft.open && !disabled}
      onOpenChange={draft.setOpen}
      value={draft.value}
      onValueChange={draft.setValue}
      onSubmit={onSubmit}
      canSubmit={Boolean(draft.value.trim())}
      disabled={disabled}
      error={draft.invalid ? t("blockEditor.link.invalid") : undefined}
      onReturnFocus={onReturnFocus}
      labels={{
        title: t("blockEditor.link.title"),
        description: t("blockEditor.link.description"),
        input: t("blockEditor.link.input"),
        placeholder: "https://",
        submit: t("blockEditor.link.submit"),
        cancel: t("blockEditor.link.cancel"),
        close: t("blockEditor.link.close"),
      }}
    />
  );
}
