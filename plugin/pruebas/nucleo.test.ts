import { afterEach, describe, expect, it, vi } from "vitest";
import { ErrorDelNucleo, conectar, crearNucleo } from "../nucleo";

const abiertos: MessagePort[] = [];
function pareja() {
  const { port1, port2 } = new MessageChannel();
  abiertos.push(port1, port2);
  const recibido: any[] = [];
  port2.addEventListener("message", (e) => recibido.push(e.data));
  port2.start();
  return { nucleo: crearNucleo(port1), fuera: port2, recibido };
}
afterEach(() => abiertos.splice(0).forEach((p) => p.close()));

describe("los mensajes con el núcleo", () => {
  it("pide y recibe la respuesta o el error con su código", async () => {
    const { nucleo, fuera, recibido } = pareja();
    const bien = nucleo.pedir("a.b", { x: 1 });
    const mal = nucleo.pedir("a.c").catch((e) => e);
    await vi.waitFor(() => expect(recibido).toHaveLength(2));
    expect(recibido[0]).toEqual({ id: 1, metodo: "a.b", datos: { x: 1 } });
    fuera.postMessage({ id: 2, ok: false, error: { codigo: "conflicto", mensaje: "m" } });
    fuera.postMessage({ id: 1, ok: true, datos: 7 });
    expect(await bien).toBe(7);
    expect(await mal).toMatchObject({ codigo: "conflicto", message: "m" });
  });

  it("los bytes se ceden, no se copian", async () => {
    const { nucleo, recibido } = pareja();
    const bytes = new Uint8Array([1, 2]).buffer;
    void nucleo.pedir("documento.guardar", { bytes }, { transferir: [bytes] });
    expect(bytes.byteLength).toBe(0);
    await vi.waitFor(() => expect(recibido[0].datos.bytes.byteLength).toBe(2));
  });

  it("cancelar avisa al núcleo y corta la espera", async () => {
    const { nucleo, recibido } = pareja();
    const control = new AbortController();
    const algo = nucleo.pedir("largo", {}, { senal: control.signal });
    control.abort();
    await expect(algo).rejects.toMatchObject({ codigo: "cancelado" });
    await vi.waitFor(() => expect(recibido[1]).toEqual({ cancelar: 1 }));
  });

  it("contesta a las peticiones, también cuando fallan, no las conoce o las cancelan", async () => {
    const { nucleo, fuera, recibido } = pareja();
    nucleo.atender("bien", () => ({ si: true }));
    nucleo.atender("mal", () => {
      throw new ErrorDelNucleo("sin_guardar", "no");
    });
    nucleo.atender("largo", (_: unknown, senal) => new Promise((r) => senal.addEventListener("abort", () => r("cortado"))));
    void nucleo.pedir("x");
    fuera.postMessage({ id: 1, metodo: "bien" });
    fuera.postMessage({ id: 2, metodo: "mal" });
    fuera.postMessage({ id: 3, metodo: "otro" });
    fuera.postMessage({ id: 4, metodo: "largo" });
    fuera.postMessage({ cancelar: 4 });
    await vi.waitFor(() => expect(recibido).toHaveLength(5));
    const de = (id: number) => recibido.find((r) => r.id === id && "ok" in r);
    expect(de(1)).toEqual({ id: 1, ok: true, datos: { si: true } });
    expect(de(2).error).toEqual({ codigo: "sin_guardar", mensaje: "no" });
    expect(de(3).error.codigo).toBe("metodo_desconocido");
    expect(de(4).datos).toBe("cortado");
  });

  it("solo acepta el puerto de la ventana de fuera", async () => {
    const { port1 } = new MessageChannel();
    abiertos.push(port1);
    let alRecibir!: (e: unknown) => void;
    const parent = { postMessage: vi.fn() };
    const ventana = { parent, addEventListener: (_: string, f: typeof alRecibir) => (alRecibir = f), removeEventListener: vi.fn() };
    const conectado = vi.fn();
    void conectar(ventana as unknown as Window).then(conectado);
    expect(parent.postMessage).toHaveBeenCalledWith({ polimake: "listo" }, "*");
    alRecibir({ source: {}, data: { polimake: "puerto" }, ports: [port1] });
    await Promise.resolve();
    expect(conectado).not.toHaveBeenCalled();
    alRecibir({ source: parent, data: { polimake: "puerto" }, ports: [port1] });
    await vi.waitFor(() => expect(conectado).toHaveBeenCalled());
  });
});
