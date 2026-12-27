import { afterEach, describe, expect, it, vi } from "vitest";
import { crearNucleo } from "../nucleo";
import { ESPERA_AL_FALLAR, ESPERA_DEL_BORRADOR, ESPERA_DEL_GUARDADO, Sesion } from "../sesion";
import { crearNucleoFalso } from "./nucleo-falso.mjs";

const cerrar: (() => void)[] = [];
afterEach(() => cerrar.splice(0).forEach((f) => f()));

/** Una sesión con un editor de mentira que escribe las viñetas con «-», como el de verdad. */
function montar(opciones = {}) {
  const { port1, port2 } = new MessageChannel();
  cerrar.push(() => (port1.close(), port2.close()));
  const falso = crearNucleoFalso(port2, opciones);
  const nucleo = crearNucleo(port1);
  const sesion = new Sesion(nucleo);
  nucleo.atender("alAbrir", (d: { ref: unknown; nombre: string }) => sesion.abrir(d));
  nucleo.atender("alCerrar", () => sesion.cerrar());
  nucleo.escuchar("alCambiarFuera", (d: { ref: unknown; revision: unknown }) => void sesion.cambioFuera(d));
  const editor = { texto: "" };
  let clave = 0;
  sesion.suscribir(() => {
    if (sesion.vista.clave === clave || sesion.vista.cuerpo === null) return;
    clave = sesion.vista.clave;
    editor.texto = sesion.vista.cuerpo.replace(/^\* /gm, "- ").trimEnd() + "\n";
    sesion.editorListo(clave, () => editor.texto);
  });
  const escribir = (texto: string) => ((editor.texto = texto), sesion.cambio());
  const abrir = (ref: string) => (sesion.abrir({ ref, nombre: `${ref}.md` }));
  return { falso, sesion, editor, escribir, abrir };
}
const RARO = "\uFEFF---\r\ntitle: A\r\n---\r\n\r\n* uno\r\n* dos\r\n\r\n\r\nFin";

describe("abrir y guardar", () => {
  it("sin editar no se escribe nada, ni al guardar ni al cerrar", async () => {
    const m = montar();
    m.falso.poner("a", RARO);
    await m.abrir("a");
    expect(m.sesion.vista.cuerpo).toBe("* uno\n* dos\n\n\nFin");
    expect(await m.sesion.guardarYa()).toBe(true);
    await m.falso.cerrar();
    expect(m.falso.pidio("documento.guardar")).toHaveLength(0);
    expect(m.falso.texto("a")).toBe(RARO);
  });

  it("al editar, solo cambia lo tocado: BOM, propiedades, saltos y viñetas siguen", async () => {
    const m = montar();
    m.falso.poner("a", RARO);
    await m.abrir("a");
    m.escribir(m.editor.texto.replace("- dos", "- dos y medio"));
    expect(await m.sesion.guardarYa()).toBe(true);
    expect(m.falso.texto("a")).toBe(RARO.replace("* dos", "* dos y medio"));
    // Y si se deshace, vuelve a ser el fichero de antes, letra por letra.
    m.escribir(m.editor.texto.replace("- dos y medio", "- dos"));
    await m.sesion.guardarYa();
    expect(m.falso.texto("a")).toBe(RARO);
  });

  it("guarda solo al rato, y avisa de sucio al empezar y al acabar", async () => {
    const m = montar();
    m.falso.poner("a", "Hola\n");
    await m.abrir("a");
    m.escribir("Hola a\n");
    m.escribir("Hola a todos\n");
    expect(m.sesion.vista.guardado).toBe("sin_guardar");
    await vi.waitFor(() => expect(m.falso.texto("a")).toBe("Hola a todos\n"), ESPERA_DEL_GUARDADO + 1000);
    await vi.waitFor(() => expect(m.falso.pidio("documento.sucio").map((p: any) => p.datos.sucio)).toEqual([true, false]));
    expect(m.falso.pidio("documento.guardar")).toHaveLength(1);
  });

  it("lo que se escribe mientras guarda también se guarda", async () => {
    const m = montar();
    m.falso.poner("a", "Uno\n");
    await m.abrir("a");
    m.falso.retardo = 30;
    m.escribir("Dos\n");
    const guardado = m.sesion.guardarYa();
    m.escribir("Tres\n");
    expect(await guardado).toBe(true);
    expect(m.falso.texto("a")).toBe("Tres\n");
  });

  it("lo que no está en UTF-8, o el editor no entiende, se queda en lectura", async () => {
    const m = montar();
    m.falso.poner("a", new Uint8Array([0x61, 0xf1, 0x6f]));
    await m.abrir("a");
    expect(m.sesion.vista).toMatchObject({ soloLectura: "codificacion", cuerpo: "año" });
    // «ñ» en UTF-16, con sus marcas: como lo deja el Bloc de notas.
    for (const bytes of [[0xff, 0xfe, 0xf1, 0x00], [0xfe, 0xff, 0x00, 0xf1]]) {
      m.falso.poner("u", new Uint8Array(bytes));
      await m.abrir("u");
      expect(m.sesion.vista).toMatchObject({ soloLectura: "codificacion", cuerpo: "ñ" });
    }
    m.falso.poner("b", "uno <!-- nota --> dos\n");
    // Un editor que pierde el comentario.
    const { sesion } = m;
    const deVerdad = sesion.editorListo.bind(sesion);
    sesion.editorListo = (clave) => deVerdad(clave, () => "uno dos\n");
    await m.abrir("b");
    expect(sesion.vista.soloLectura).toBe("no_se_conserva");
    m.escribir("otra cosa\n");
    await m.falso.cerrar();
    expect(m.falso.pidio("documento.guardar")).toHaveLength(0);
  });

  it.each([["fichero", "fichero"], ["permiso", "permiso"], ["otro motivo", "fichero"]])("si el núcleo dice que no se puede escribir (%s), se abre en lectura", async (motivo, soloLectura) => {
    const m = montar();
    m.falso.poner("a", "Hola\n");
    m.falso.soloLectura = motivo;
    await m.abrir("a");
    expect(m.sesion.vista.soloLectura).toBe(soloLectura);
  });

  it("si guarda y lo siguiente falla, el núcleo sabe que sigue sucio", async () => {
    const m = montar();
    m.falso.poner("a", "Uno\n");
    await m.abrir("a");
    m.falso.retardo = 150;
    m.escribir("Dos\n");
    const guardado = m.sesion.guardarYa();
    m.escribir("Tres\n");
    await vi.waitFor(() => expect(m.falso.texto("a")).toBe("Dos\n"));
    m.falso.falloAlGuardar = "disco_lleno";
    expect(await guardado).toBe(false);
    const orden = m.falso.pedidos.map((p: any) => (p.metodo === "documento.sucio" ? p.datos.sucio : p.metodo)).slice(1);
    expect(orden).toEqual([true, "documento.guardar", true, "documento.guardar"]);
  });

  it("si no se puede guardar, lo vuelve a intentar solo, sin que el aviso parpadee", async () => {
    const m = montar();
    m.falso.poner("a", "Hola\n");
    await m.abrir("a");
    m.falso.falloAlGuardar = "no_existe";
    m.escribir("Hola a todos\n");
    expect(await m.sesion.guardarYa()).toBe(false);
    m.falso.falloAlGuardar = null;
    const vistos: string[] = [];
    m.sesion.suscribir(() => void vistos.push(m.sesion.vista.guardado));
    await vi.waitFor(() => expect(m.falso.texto("a")).toBe("Hola a todos\n"), ESPERA_AL_FALLAR + 2000);
    await vi.waitFor(() => expect(m.sesion.vista.guardado).toBe("guardado"));
    expect(vistos).not.toContain("guardando");
  }, ESPERA_AL_FALLAR + 5000);

  it("si el editor no sabe pasarlo a Markdown, no guarda", async () => {
    const m = montar();
    m.falso.poner("a", "Hola\n");
    await m.abrir("a");
    Object.defineProperty(m.editor, "texto", { get: () => { throw new Error("no sé"); } });
    m.sesion.cambio();
    expect(await m.sesion.guardarYa()).toBe(false);
    expect(m.sesion.vista.guardado).toBe("error");
    expect(m.falso.texto("a")).toBe("Hola\n");
  });

  it("al abrir otro guarda el de antes; si no puede, no lo abre", async () => {
    const m = montar();
    m.falso.poner("a", "A\n");
    m.falso.poner("b", "B\n");
    await m.abrir("a");
    m.escribir("A2\n");
    await m.falso.abrir("b", "b.md");
    expect(m.falso.texto("a")).toBe("A2\n");
    m.escribir("B2\n");
    m.falso.falloAlGuardar = "disco_lleno";
    await expect(m.falso.abrir("a", "a.md")).rejects.toMatchObject({ codigo: "sin_guardar" });
    expect(m.editor.texto).toBe("B2\n");
  });

  it("lo que no existe da error", async () => {
    const m = montar();
    await expect(m.falso.abrir("nada")).rejects.toThrow();
    expect(m.sesion.vista.errorAlAbrir).toBe("noSeAbre");
  });

  it("uno de más de 95 MB no se intenta abrir, y se dice que es por lo que pesa", async () => {
    const m = montar();
    m.falso.poner("a", "enorme\n");
    m.falso.soloLectura = "tamano";
    await expect(m.falso.abrir("a")).rejects.toMatchObject({ codigo: "entrada" });
    expect(m.sesion.vista).toMatchObject({ cuerpo: null, errorAlAbrir: "pesaDemasiado" });
  });
});

describe("cambios desde fuera", () => {
  const conConflicto = async () => {
    const m = montar();
    m.falso.poner("a", "Hola\n");
    await m.abrir("a");
    m.falso.cambiarFuera("a", "De fuera\n", { avisar: false });
    m.escribir("Mío\n");
    expect(await m.sesion.guardarYa()).toBe(false);
    expect(m.sesion.vista.guardado).toBe("conflicto");
    expect(m.falso.texto("a")).toBe("De fuera\n");
    return m;
  };

  it("lo que no es un texto no se abre, y si lo de fuera deja de serlo no se pierde lo que se ve", async () => {
    const m = montar();
    m.falso.poner("foto", new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 13]));
    await expect(m.abrir("foto")).rejects.toThrow();
    expect(m.sesion.vista.errorAlAbrir).toBe("noEsTexto");
    m.falso.poner("a", "Uno\n");
    await m.abrir("a");
    m.falso.cambiarFuera("a", new Uint8Array(5));
    await vi.waitFor(() => expect(m.sesion.vista).toMatchObject({ guardado: "conflicto", otraRota: true, cuerpo: "Uno\n" }));
    // Al cerrar se pregunta, y si se corta la luz queda en el borrador.
    await expect(m.falso.cerrar()).rejects.toMatchObject({ codigo: "conflicto" });
    await vi.waitFor(() => expect(m.falso.borradores.has("a")).toBe(true), ESPERA_DEL_BORRADOR + 1000);
    // Si vuelve a estar bien, se carga solo; y si no, se pone el que se ve.
    m.falso.cambiarFuera("a", "Dos\n");
    await vi.waitFor(() => expect(m.sesion.vista).toMatchObject({ guardado: "guardado", otraRota: false, cuerpo: "Dos\n" }));
    m.falso.cambiarFuera("a", new Uint8Array(5));
    await vi.waitFor(() => expect(m.sesion.vista.otraRota).toBe(true));
    await m.sesion.quedarseConLoSuyo();
    expect(m.sesion.vista).toMatchObject({ guardado: "guardado", otraRota: false });
    expect(m.falso.texto("a")).toBe("Dos\n");
  }, 8000);

  it("si quedarse con lo suyo no se puede guardar, sigue sin guardar hasta que se pueda", async () => {
    const m = montar();
    m.falso.poner("a", "Uno\n");
    await m.abrir("a");
    m.falso.cambiarFuera("a", new Uint8Array(5));
    await vi.waitFor(() => expect(m.sesion.vista.otraRota).toBe(true));
    m.falso.falloAlGuardar = "disco_lleno";
    await m.sesion.quedarseConLoSuyo();
    for (const otraVez of [() => m.sesion.guardarYa(), () => m.falso.cerrar().catch(() => {})]) {
      await otraVez();
      expect(m.sesion.vista.guardado).toBe("error");
      expect(m.falso.borradores.has("a")).toBe(true);
    }
    // Lo elegido no se cambia solo por otra versión de fuera.
    m.falso.cambiarFuera("a", "Dos\n");
    await vi.waitFor(() => expect(m.sesion.vista).toMatchObject({ guardado: "conflicto", cuerpo: "Uno\n" }));
    m.falso.falloAlGuardar = null;
    await m.sesion.quedarseConLoSuyo();
    expect(m.sesion.vista.guardado).toBe("guardado");
    expect(m.falso.texto("a")).toBe("Uno\n");
  });

  it("si lo dañado fuera vuelve a estar como al abrirlo, el aviso se quita", async () => {
    const m = montar();
    m.falso.poner("a", "Uno\n");
    await m.abrir("a");
    m.falso.cambiarFuera("a", new Uint8Array(5));
    await vi.waitFor(() => expect(m.sesion.vista.otraRota).toBe(true));
    // La revisión sale de lo que hay dentro: es la misma.
    m.falso.poner("a", "Uno\n");
    m.falso.avisar("alCambiarFuera", { ref: "a", revision: "r1" });
    await vi.waitFor(() => expect(m.sesion.vista).toMatchObject({ guardado: "guardado", otraRota: false, cuerpo: "Uno\n" }));
    await m.falso.cerrar();
    expect(m.falso.pidio("documento.guardar")).toHaveLength(0);
  });

  it("dañado fuera y luego sin poder leerse, tampoco se da por guardado", async () => {
    const m = montar();
    m.falso.poner("a", "Uno\n");
    await m.abrir("a");
    m.falso.cambiarFuera("a", new Uint8Array(5));
    await vi.waitFor(() => expect(m.sesion.vista.otraRota).toBe(true));
    m.falso.ficheros.delete("a");
    m.falso.avisar("alCambiarFuera", { ref: "a", revision: "otra" });
    await vi.waitFor(() => expect(m.sesion.vista.guardado).toBe("error"));
    await expect(m.falso.cerrar()).rejects.toMatchObject({ codigo: "sin_guardar" });
  });

  it("en conflicto no se pisa nada, ni al cerrar", async () => {
    const m = await conConflicto();
    await expect(m.falso.cerrar()).rejects.toMatchObject({ codigo: "conflicto" });
    expect(m.falso.texto("a")).toBe("De fuera\n");
    expect(m.editor.texto).toBe("Mío\n");
  });

  it("recargar trae lo de fuera", async () => {
    const m = await conConflicto();
    await m.sesion.recargar();
    expect(m.editor.texto).toBe("De fuera\n");
    expect(m.sesion.vista.guardado).toBe("guardado");
    await m.falso.cerrar();
  });

  it("quedarse con lo suyo lo escribe encima", async () => {
    const m = await conConflicto();
    await m.sesion.quedarseConLoSuyo();
    expect(m.falso.texto("a")).toBe("Mío\n");
    // La revisión venía en el error: no hace falta releer el fichero.
    expect(m.falso.pidio("documento.leer")).toHaveLength(1);
    expect(m.sesion.vista.guardado).toBe("guardado");
  });

  it("sin cambios propios, recarga; con cambios, conflicto", async () => {
    const m = montar();
    m.falso.poner("a", "Hola\n");
    await m.abrir("a");
    m.falso.cambiarFuera("a", "De fuera\n");
    await vi.waitFor(() => expect(m.editor.texto).toBe("De fuera\n"));
    m.escribir("Mío\n");
    m.falso.cambiarFuera("a", "Otra vez\n");
    await vi.waitFor(() => expect(m.sesion.vista.guardado).toBe("conflicto"));
    expect(m.editor.texto).toBe("Mío\n");
  });

  it("el aviso de lo que acaba de guardar él mismo no recarga", async () => {
    const m = montar();
    m.falso.poner("a", "Hola\n");
    await m.abrir("a");
    m.escribir("Mío\n");
    await m.sesion.guardarYa();
    const { clave } = m.sesion.vista;
    m.falso.avisar("alCambiarFuera", { ref: "a", revision: m.falso.revision("a") });
    await new Promise((r) => setTimeout(r, 30));
    expect(m.sesion.vista).toMatchObject({ clave, guardado: "guardado" });
  });
});

describe("borrador", () => {
  const conBorrador = async () => {
    const m = montar();
    m.falso.poner("a", RARO);
    await m.abrir("a");
    m.falso.falloAlGuardar = "disco_lleno";
    m.escribir(m.editor.texto.replace("- dos", "- dos y medio"));
    await vi.waitFor(() => expect(m.falso.borradores.has("a")).toBe(true), ESPERA_DEL_BORRADOR + 1000);
    return m;
  };
  /** Otra vez, con los mismos ficheros y borradores: como tras un cuelgue. */
  const trasElCuelgue = ({ falso }: any) => montar({ ficheros: falso.ficheros, borradores: falso.borradores });
  const EDITADO = RARO.replace("* dos", "* dos y medio");

  it("lo que no se guarda queda en un borrador; al volver se recupera y se guarda", async () => {
    const m = trasElCuelgue(await conBorrador());
    await m.abrir("a");
    expect(m.sesion.vista).toMatchObject({ recuperado: true, guardado: "sin_guardar" });
    expect(m.editor.texto).toContain("- dos y medio");
    await m.falso.cerrar();
    expect(m.falso.texto("a")).toBe(EDITADO);
    expect(m.falso.borradores.size).toBe(0);
  });

  it("si el fichero cambió después, es un conflicto y no se pisa", async () => {
    const m = trasElCuelgue(await conBorrador());
    m.falso.cambiarFuera("a", "De fuera\n", { avisar: false });
    await m.abrir("a");
    expect(m.sesion.vista.guardado).toBe("conflicto");
    expect(m.editor.texto).toContain("- dos y medio");
    await expect(m.falso.cerrar()).rejects.toMatchObject({ codigo: "conflicto" });
    expect(m.falso.texto("a")).toBe("De fuera\n");
    // Elegir lo de fuera también borra el borrador, y el fichero sigue igual.
    await m.sesion.recargar();
    expect(m.editor.texto).toBe("De fuera\n");
    await m.falso.cerrar();
    expect(m.falso.texto("a")).toBe("De fuera\n");
    expect(m.falso.borradores.size).toBe(0);
    expect(m.falso.pidio("documento.borrador").map((p: any) => p.datos.bytes)).toEqual([null]);
    expect(m.falso.pidio("documento.guardar")).toHaveLength(0);
  });

  it("o se elige el borrador", async () => {
    const m = trasElCuelgue(await conBorrador());
    m.falso.cambiarFuera("a", "De fuera\n", { avisar: false });
    await m.abrir("a");
    await m.sesion.quedarseConLoSuyo();
    expect(m.falso.texto("a")).toBe(EDITADO);
    expect(m.falso.borradores.size).toBe(0);
  });

  it("si se deshace hasta lo guardado, no queda un borrador viejo", async () => {
    const m = await conBorrador();
    m.falso.falloAlGuardar = null;
    m.escribir(m.editor.texto.replace("- dos y medio", "- dos"));
    await m.falso.cerrar();
    expect(m.falso.texto("a")).toBe(RARO);
    expect(m.falso.borradores.size).toBe(0);
  });

  it("lo que no se pudo guardar y se deshace no vuelve la próxima vez", async () => {
    const m = montar();
    m.falso.poner("a", "Hola\n");
    await m.abrir("a");
    m.falso.falloAlGuardar = "disco_lleno";
    m.escribir("Mío\n");
    expect(await m.sesion.guardarYa()).toBe(false);
    expect(m.falso.borradores.size).toBe(1);
    m.escribir("Hola\n");
    await m.falso.cerrar();
    expect(m.falso.borradores.size).toBe(0);
  });

  it("si se vuelve a lo del último borrador después de un guardado fallido, el borrador también vuelve", async () => {
    const m = await conBorrador();
    const antes = m.editor.texto;
    // Lo deja el reloj; el guardado que falla pone otro encima.
    await vi.waitFor(() => expect(m.falso.pidio("documento.borrador")).toHaveLength(1), ESPERA_DEL_BORRADOR + 1000);
    m.escribir("Otra cosa\n");
    expect(await m.sesion.guardarYa()).toBe(false);
    // En conflicto ya no se intenta guardar: solo queda el borrador.
    m.falso.cambiarFuera("a", "De fuera\n");
    await vi.waitFor(() => expect(m.sesion.vista.guardado).toBe("conflicto"));
    m.escribir(antes);
    await vi.waitFor(() => expect(new TextDecoder().decode(m.falso.borradores.get("a").bytes)).toContain("dos y medio"), ESPERA_DEL_BORRADOR + 1000);
  }, 10_000);

  it("si el fichero ya no se puede escribir, se ve el borrador y se guarda en una copia", async () => {
    const m = trasElCuelgue(await conBorrador());
    m.falso.soloLectura = "permiso";
    await m.abrir("a");
    expect(m.sesion.vista).toMatchObject({ recuperado: true, soloLectura: "permiso" });
    // Hasta entonces no está guardado: ni cerrar ni un cambio de fuera se lo llevan.
    await expect(m.falso.cerrar()).rejects.toMatchObject({ codigo: "sin_guardar" });
    m.falso.cambiarFuera("a", "De fuera\n");
    await vi.waitFor(() => expect(m.sesion.vista.guardado).toBe("conflicto"));
    expect(m.sesion.vista.cuerpo).toContain("* dos y medio");
    await expect(m.falso.cerrar()).rejects.toMatchObject({ codigo: "conflicto" });
    expect(m.falso.borradores.size).toBe(1);
    await m.sesion.guardarComo();
    expect(m.falso.texto("ref-copia")).toBe(EDITADO);
    expect(m.falso.texto("a")).toBe("De fuera\n");
    expect(m.sesion.vista.soloLectura).toBe(null);
  });

  it("guardando bien no se manda ninguno", async () => {
    const m = montar();
    m.falso.poner("a", "Hola\n");
    await m.abrir("a");
    m.escribir("Adiós\n");
    await m.sesion.guardarYa();
    await new Promise((r) => setTimeout(r, ESPERA_DEL_BORRADOR + 200));
    expect(m.falso.pidio("documento.borrador")).toHaveLength(0);
  });
});

describe("guardar como", () => {
  it("si el fichero se borró, se salva en otro y se sigue en él", async () => {
    const m = montar();
    m.falso.poner("a", "Hola\n");
    await m.abrir("a");
    m.falso.ficheros.delete("a");
    m.escribir("Mío\n");
    expect(await m.sesion.guardarYa()).toBe(false);
    expect(m.sesion.vista.guardado).toBe("error");
    await m.sesion.guardarComo();
    expect(m.sesion.vista).toMatchObject({ guardado: "guardado", nombre: "Copia.md" });
    m.escribir("Mío y más\n");
    await m.falso.cerrar();
    expect(m.falso.texto("ref-copia")).toBe("Mío y más\n");
    expect(m.falso.ficheros.has("a")).toBe(false);
  });

  it("si no se puede ahí, lo dice y todo sigue igual; con la ref nueva se avisa de lo sucio", async () => {
    const m = montar();
    m.falso.poner("a", "Hola\n");
    m.falso.soloLectura = null;
    await m.abrir("a");
    m.falso.falloAlGuardar = "disco_lleno";
    m.escribir("Mío\n");
    await m.sesion.guardarYa();
    expect(m.sesion.vista).toMatchObject({ guardado: "error", motivo: "disco_lleno" });
    m.falso.alElegir = { ref: "c", nombre: "c.md", enOtroMarco: true };
    await m.sesion.guardarComo();
    expect(m.sesion.vista).toMatchObject({ copiaFallida: true, guardado: "error" });
    m.falso.alElegir = { ref: "c", nombre: "c.exe", noVale: "Un documento no se guarda como «.exe»" };
    await m.sesion.guardarComo();
    expect(m.sesion.vista).toMatchObject({ copiaFallida: "Un documento no se guarda como «.exe»", guardado: "error" });
    m.falso.alElegir = { ref: "c", nombre: "c.md" };
    await m.sesion.guardarComo();
    expect(m.sesion.vista).toMatchObject({ copiaFallida: false, guardado: "guardado" });
    m.falso.falloAlGuardar = null;
    m.escribir("Mío y más\n");
    await m.falso.cerrar();
    await vi.waitFor(() => expect(m.falso.pidio("documento.sucio").map((p: any) => [p.datos.ref, p.datos.sucio])).toEqual([["a", true], ["c", true], ["c", false]]));
    expect(m.falso.texto("c")).toBe("Mío y más\n");
  });

  it("lo escrito con el diálogo abierto queda en un borrador, y luego en la copia", async () => {
    const m = montar();
    m.falso.poner("a", "Hola\n");
    await m.falso.abrir("a");
    let elegir = () => {};
    m.falso.dialogo = new Promise<void>((r) => (elegir = r));
    const copia = m.sesion.guardarComo();
    await vi.waitFor(() => expect(m.falso.pidio("documento.guardarComo")).toHaveLength(1));
    m.escribir("Mientras\n");
    expect(m.sesion.vista.guardado).toBe("sin_guardar");
    await vi.waitFor(() => expect(m.falso.borradores.has("a")).toBe(true), ESPERA_DEL_BORRADOR + 1000);
    elegir();
    await copia;
    await m.falso.cerrar();
    expect(m.falso.texto("ref-copia")).toBe("Mientras\n");
    expect(m.falso.texto("a")).toBe("Hola\n");
    expect(m.falso.borradores.size).toBe(0);
  });

  it("cancelar lo deja como estaba, también en conflicto", async () => {
    const m = montar();
    m.falso.poner("a", "Hola\n");
    await m.abrir("a");
    m.escribir("Mío\n");
    m.falso.cambiarFuera("a", "De fuera\n");
    await vi.waitFor(() => expect(m.sesion.vista.guardado).toBe("conflicto"));
    m.falso.alElegir = null;
    await m.sesion.guardarComo();
    expect(m.sesion.vista.guardado).toBe("conflicto");
    m.falso.alElegir = { ref: "c", nombre: "c.md" };
    await m.sesion.guardarComo();
    expect(m.falso.texto("c")).toBe("Mío\n");
    expect(m.falso.texto("a")).toBe("De fuera\n");
    await m.falso.cerrar();
  });
});

describe("guardar una copia mientras se lee el fichero", () => {
  const conLoMioYLoDeFuera = async () => {
    const m = montar();
    m.falso.poner("a", "Hola\n");
    await m.falso.abrir("a", "a.md");
    m.escribir("Mío\n");
    m.falso.cambiarFuera("a", "De fuera\n");
    await vi.waitFor(() => expect(m.sesion.vista.guardado).toBe("conflicto"));
    return m;
  };
  type Montada = Awaited<ReturnType<typeof conLoMioYLoDeFuera>>;
  const ORDENES = {
    "se recarga, y antes de leerlo se guarda una copia": async ({ falso, sesion }: Montada) => {
      falso.retardo = 30;
      await Promise.all([sesion.recargar(), sesion.guardarComo()]);
      falso.retardo = 0;
    },
    "con el diálogo de la copia abierto, se recarga": async ({ falso, sesion }: Montada) => {
      falso.retardo = 200;
      const copia = sesion.guardarComo();
      await vi.waitFor(() => expect(falso.pidio("documento.guardarComo")).toHaveLength(1));
      falso.retardo = 0;
      await sesion.recargar();
      await copia;
    },
  };
  /** Se sigue en la copia, y lo que se escriba después se guarda en ella. */
  const sigueEnLaCopia = async (m: Montada, texto: string) => {
    expect(m.sesion.vista).toMatchObject({ nombre: "Copia.md", guardado: "guardado" });
    expect(m.editor.texto).toBe(texto);
    m.escribir("Y más\n");
    await m.falso.cerrar();
    expect(m.falso.texto("ref-copia")).toBe("Y más\n");
    expect(m.falso.texto("a")).toBe("De fuera\n");
  };

  it.each(Object.entries(ORDENES))("%s: se sigue en la copia", async (_, hacer) => {
    const m = await conLoMioYLoDeFuera();
    await hacer(m);
    await sigueEnLaCopia(m, "Mío\n");
  });

  it.each(Object.entries(ORDENES))("%s, y si no se hace la copia lo escrito sigue ahí", async (_, hacer) => {
    for (const alElegir of [null, { ref: "c", nombre: "c.md", enOtroMarco: true }]) {
      const m = await conLoMioYLoDeFuera();
      m.falso.alElegir = alElegir;
      await hacer(m);
      expect(m.sesion.vista.guardado).toBe("conflicto");
      expect(m.editor.texto).toBe("Mío\n");
      await m.sesion.recargar();
      expect(m.editor.texto).toBe("De fuera\n");
    }
  });

  it("sin nada escrito, un cambio de fuera a medio leer no quita la copia", async () => {
    const m = montar();
    m.falso.poner("a", "Hola\n");
    await m.falso.abrir("a", "a.md");
    m.falso.cambiarFuera("a", "De fuera\n", { avisar: false });
    await Promise.all([m.sesion.cambioFuera({ ref: "a", revision: m.falso.revision("a") }), m.sesion.guardarComo()]);
    await sigueEnLaCopia(m, "Hola\n");
  });
});
