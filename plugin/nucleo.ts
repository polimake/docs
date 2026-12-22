/**
 * El cliente de mensajes con el núcleo del escritorio (contrato 1, borrador).
 * Sin dependencias y sin saber nada de documentos: sirve igual a otro plugin.
 */
export const CONTRATO = 1;

/** Los códigos de error del contrato, en los dos sentidos. Uno que no esté aquí cuenta como «fallo». */
export const CODIGOS = [
  "contrato", "sin_permiso", "no_existe", "entrada", "conflicto", "sin_guardar",
  "cancelado", "solo_lectura", "disco_lleno", "sin_respuesta", "fallo",
] as const;
export type Codigo = (typeof CODIGOS)[number];

export class ErrorDelNucleo extends Error {
  constructor(
    readonly codigo: Codigo,
    mensaje: string,
    /** En un «conflicto», la revisión que hay ahora, si el núcleo la da. */
    readonly revision?: unknown
  ) {
    super(mensaje);
    this.name = "ErrorDelNucleo";
  }
}

export interface Saludo {
  capacidades: string[];
  tema: string;
  idioma: string;
}

type Atender = (datos: never, senal: AbortSignal) => unknown;
type Pendiente = { cumplir: (datos: never) => void; fallar: (error: unknown) => void };

export interface Nucleo {
  /** Pide algo al núcleo. `transferir`: los ArrayBuffer que se ceden. */
  pedir<T>(metodo: string, datos?: unknown, opciones?: { transferir?: Transferable[]; senal?: AbortSignal }): Promise<T>;
  /** Contesta a una petición del núcleo con lo que devuelva `hacer`, o con su error. */
  atender<D>(metodo: string, hacer: (datos: D, senal: AbortSignal) => unknown): void;
  /** Escucha un aviso del núcleo, que no espera respuesta. */
  escuchar<D>(aviso: string, hacer: (datos: D) => void): void;
}

/** El puerto no empieza a recibir hasta la primera petición: antes se ponen los `atender`. */
export function crearNucleo(puerto: MessagePort): Nucleo {
  let siguiente = 1;
  const pendientes = new Map<number, Pendiente>();
  const atenciones = new Map<string, Atender>();
  const escuchas = new Map<string, (datos: never) => void>();
  const enCurso = new Map<unknown, AbortController>();

  async function contestar(id: unknown, metodo: string, datos: unknown) {
    const control = new AbortController();
    enCurso.set(id, control);
    try {
      const hacer = atenciones.get(metodo);
      if (!hacer) throw new ErrorDelNucleo("no_existe", `El plugin no atiende «${metodo}»`);
      const respuesta = await hacer(datos as never, control.signal);
      puerto.postMessage({ id, ok: true, datos: respuesta ?? {} });
    } catch (e) {
      const codigo = e instanceof ErrorDelNucleo ? e.codigo : "fallo";
      puerto.postMessage({ id, ok: false, error: { codigo, mensaje: e instanceof Error ? e.message : String(e) } });
    } finally {
      enCurso.delete(id);
    }
  }

  puerto.addEventListener("message", ({ data }: MessageEvent) => {
    if (!data || typeof data !== "object") return;
    if ("cancelar" in data) enCurso.get(data.cancelar)?.abort();
    else if (typeof data.metodo === "string") void contestar(data.id, data.metodo, data.datos);
    else if (typeof data.aviso === "string") escuchas.get(data.aviso)?.(data.datos as never);
    else if (typeof data.ok === "boolean") {
      const pendiente = pendientes.get(data.id);
      pendientes.delete(data.id);
      if (data.ok) pendiente?.cumplir(data.datos as never);
      else pendiente?.fallar(new ErrorDelNucleo(CODIGOS.includes(data.error?.codigo) ? data.error.codigo : "fallo", data.error?.mensaje ?? "", data.error?.revision));
    }
  });

  return {
    pedir<T>(metodo: string, datos: unknown = {}, { transferir = [], senal }: { transferir?: Transferable[]; senal?: AbortSignal } = {}) {
      return new Promise<T>((cumplir, fallar) => {
        const cancelado = () => new ErrorDelNucleo("cancelado", "Cancelado");
        if (senal?.aborted) return fallar(cancelado());
        const id = siguiente++;
        const alCancelar = () => {
          pendientes.delete(id);
          puerto.postMessage({ cancelar: id });
          fallar(cancelado());
        };
        const soltar = () => senal?.removeEventListener("abort", alCancelar);
        senal?.addEventListener("abort", alCancelar, { once: true });
        pendientes.set(id, {
          cumplir: (respuesta: T) => (soltar(), cumplir(respuesta)),
          fallar: (error) => (soltar(), fallar(error)),
        });
        puerto.postMessage({ id, metodo, datos }, transferir);
        puerto.start();
      });
    },
    atender: (metodo, hacer) => void atenciones.set(metodo, hacer as Atender),
    escuchar: (aviso, hacer) => void escuchas.set(aviso, hacer as (datos: never) => void),
  };
}

/** Dice «listo» a la ventana de fuera y espera su puerto. */
export function conectar(ventana: Window = window): Promise<Nucleo> {
  return new Promise((cumplir) => {
    const alRecibir = (e: MessageEvent) => {
      if (e.source !== ventana.parent || e.data?.polimake !== "puerto" || !e.ports[0]) return;
      ventana.removeEventListener("message", alRecibir);
      cumplir(crearNucleo(e.ports[0]));
    };
    ventana.addEventListener("message", alRecibir);
    // «*»: desde un marco aislado no se sabe el origen de fuera, y el mensaje no lleva nada.
    ventana.parent.postMessage({ polimake: "listo" }, "*");
  });
}
