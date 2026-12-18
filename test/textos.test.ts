import { describe, expect, it } from "vitest";
import { TEXTOS, crearTraducir } from "../src/textos";

function claves(valor: unknown, prefijo = ""): string[] {
  if (typeof valor !== "object" || valor === null) return [prefijo];
  return Object.entries(valor).flatMap(([k, v]) => claves(v, prefijo ? `${prefijo}.${k}` : k));
}

describe("textos", () => {
  it("es y en tienen las mismas claves", () => {
    expect(claves(TEXTOS.en)).toEqual(claves(TEXTOS.es));
  });

  it("sin t del anfitrión, los del paquete en su idioma", () => {
    expect(crearTraducir("es")("blockEditor.slash.h1")).toBe("Encabezado 1");
    expect(crearTraducir("en")("blockEditor.slash.h1")).toBe("Heading 1");
    expect(crearTraducir("en")("blockEditor.no.existe")).toBe("blockEditor.no.existe");
  });

  it("con t del anfitrión, manda el suyo", () => {
    const t = crearTraducir("es", (clave) => `<${clave}>`);
    expect(t("blockEditor.slash.h1")).toBe("<blockEditor.slash.h1>");
  });
});
