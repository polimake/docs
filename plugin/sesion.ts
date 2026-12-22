/**
 * El documento abierto y su guardado, sin pintar nada: qué se ha leído, con qué
 * revisión, si hay cambios y qué hacer si alguien lo cambió por fuera.
 */
import { conLoDelFichero, partirLasPropiedades, seConserva } from "./conservar";
import { ErrorDelNucleo, type Nucleo } from "./nucleo";

/** Lo que se espera desde el último cambio para guardar solo. */
export const ESPERA_DEL_GUARDADO = 1200;

export type EstadoDelGuardado = "guardado" | "sin_guardar" | "guardando" | "error" | "conflicto";

export interface Vista {
  /** Cambia cada vez que hay que montar el editor de nuevo. */
  clave: number;
  nombre: string;
  /** El Markdown con el que abre el editor (`null`: aún no hay documento). */
  cuerpo: string | null;
  soloLectura: null | "fichero" | "codificacion" | "no_se_conserva";
  guardado: EstadoDelGuardado;
  /** No se pudo leer. */
  errorAlAbrir: boolean;
}

interface Abierto {
  ref: unknown;
  nombre: string;
  revision: unknown;
  /** En conflicto, la revisión de fuera, si se sabe. */
  revisionDeFuera?: unknown;
  /** El fichero tal cual, para devolverlo igual si no se cambia nada. */
  bytes: Uint8Array;
  /** Lo que el editor no ve y se guarda como estaba. */
  bom: string;
  crlf: boolean;
  propiedades: string;
  cuerpo: string;
  /** Lo que daba el editor al abrir, y lo último que se guardó. */
  alAbrir: string | null;
  guardado: string | null;
  /** El Markdown de ahora; lanza si el editor no sabe pasarlo. */
  leer: (() => string) | null;
  sucio: boolean;
}

/** `soloLectura`: el motivo, si el fichero no se puede escribir. */
type Leido = { bytes: ArrayBuffer; revision: unknown; soloLectura?: unknown };

const iguales = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);

export class Sesion {
  vista: Vista = { clave: 0, nombre: "", cuerpo: null, soloLectura: null, guardado: "guardado", errorAlAbrir: false };
  private doc: Abierto | null = null;
  private oyentes = new Set<() => void>();
  private reloj: ReturnType<typeof setTimeout> | undefined;
  private guardando: Promise<boolean> | null = null;
  private apertura = 0;

  constructor(private readonly nucleo: Nucleo) {}

  suscribir = (oyente: () => void) => {
    this.oyentes.add(oyente);
    return () => void this.oyentes.delete(oyente);
  };

  private pintar(cambio: Partial<Vista>) {
    this.vista = { ...this.vista, ...cambio };
    for (const oyente of this.oyentes) oyente();
  }

  // ── Abrir ────────────────────────────────────────────────────────────────

  async abrir({ ref, nombre }: { ref: unknown; nombre: string }): Promise<void> {
    if (!(await this.guardarYa())) throw this.porQueNoSeGuardo();
    const apertura = ++this.apertura;
    try {
      const leido = await this.nucleo.pedir<Leido>("documento.leer", { ref });
      if (apertura !== this.apertura) throw new ErrorDelNucleo("cancelado", "Se ha abierto otro documento");
      // Mientras se leía se pudo seguir escribiendo en el de antes.
      if (!(await this.guardarYa())) throw this.porQueNoSeGuardo();
      this.poner(ref, nombre, leido);
    } catch (e) {
      if (!this.doc && apertura === this.apertura) this.pintar({ nombre, errorAlAbrir: true });
      throw e;
    }
  }

  private poner(ref: unknown, nombre: string, { bytes, revision, soloLectura: motivo }: Leido) {
    clearTimeout(this.reloj);
    if (this.doc) this.avisarSucio(this.doc, false);
    const copia = new Uint8Array(bytes);
    let texto: string;
    let soloLectura: Vista["soloLectura"] = motivo ? "fichero" : null;
    try {
      texto = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(copia);
    } catch {
      texto = new TextDecoder("windows-1252").decode(copia);
      soloLectura = "codificacion";
    }
    const bom = texto.startsWith("\uFEFF") ? "\uFEFF" : "";
    const crlf = /\r\n/.test(texto);
    const { propiedades, resto } = partirLasPropiedades(texto.slice(bom.length).replace(/\r\n/g, "\n"));
    this.doc = { ref, nombre, revision, bytes: copia, bom, crlf, propiedades, cuerpo: resto, alAbrir: null, guardado: null, leer: null, sucio: false };
    this.pintar({ clave: this.vista.clave + 1, nombre, cuerpo: resto, soloLectura, guardado: "guardado", errorAlAbrir: false });
  }

  /** El editor ya está montado con el documento de `clave`. */
  editorListo(clave: number, leer: () => string) {
    const doc = this.doc;
    if (!doc || clave !== this.vista.clave || this.vista.soloLectura) return;
    let inicial: string | null = null;
    try {
      inicial = leer();
    } catch {
      // Se queda en solo lectura, aquí abajo.
    }
    if (inicial === null || !seConserva(doc.cuerpo, inicial)) return this.pintar({ soloLectura: "no_se_conserva" });
    doc.leer = leer;
    doc.alAbrir = doc.guardado = inicial;
  }

  // ── Guardar ──────────────────────────────────────────────────────────────

  /** Ha cambiado el contenido del editor. */
  cambio() {
    const doc = this.doc;
    if (!doc?.leer) return;
    this.avisarSucio(doc, true);
    if (this.vista.guardado === "conflicto") return;
    if (this.vista.guardado !== "guardando") this.pintar({ guardado: "sin_guardar" });
    this.guardarLuego();
  }

  private guardarLuego() {
    clearTimeout(this.reloj);
    this.reloj = setTimeout(() => void this.guardarYa(), ESPERA_DEL_GUARDADO);
  }

  private avisarSucio(doc: Abierto, sucio: boolean) {
    if (doc.sucio === sucio) return;
    doc.sucio = sucio;
    this.nucleo.pedir("documento.sucio", { ref: doc.ref, sucio }).catch(() => {});
  }

  private hayCambios(doc: Abierto): boolean {
    if (!doc.leer) return false;
    try {
      return doc.leer() !== doc.guardado;
    } catch {
      return true;
    }
  }

  /** Guarda lo que quede. `false`: hay cambios que no se han podido guardar. */
  async guardarYa(): Promise<boolean> {
    while (this.guardando) await this.guardando;
    this.guardando = this.guardar(false).finally(() => (this.guardando = null));
    return this.guardando;
  }

  private async guardar(aunqueNoCambie: boolean): Promise<boolean> {
    clearTimeout(this.reloj);
    const doc = this.doc;
    if (!doc?.leer) return true;
    try {
      // Otra vuelta si se siguió escribiendo mientras se guardaba.
      while (aunqueNoCambie || this.hayCambios(doc)) {
        if (this.vista.guardado === "conflicto") return false;
        const markdown = doc.leer();
        this.pintar({ guardado: "guardando" });
        const bytes = this.aBytes(doc, markdown);
        const { revision } = await this.nucleo.pedir<{ revision: unknown }>(
          "documento.guardar",
          { ref: doc.ref, bytes, revision: doc.revision },
          { transferir: [bytes] }
        );
        doc.revision = revision;
        doc.guardado = markdown;
        doc.bytes = new Uint8Array(this.aBytes(doc, markdown));
        aunqueNoCambie = false;
        // Al guardar, el núcleo lo da por limpio: si se siguió escribiendo, se le vuelve a decir.
        if (this.hayCambios(doc)) {
          doc.sucio = false;
          this.avisarSucio(doc, true);
        }
      }
      this.avisarSucio(doc, false);
      if (this.vista.guardado !== "conflicto") this.pintar({ guardado: "guardado" });
      return true;
    } catch (e) {
      const conflicto = e instanceof ErrorDelNucleo && e.codigo === "conflicto";
      if (conflicto) doc.revisionDeFuera = e.revision;
      this.pintar({ guardado: conflicto ? "conflicto" : "error" });
      return false;
    }
  }

  /** El fichero entero: lo que no se ha tocado, como estaba. */
  private aBytes(doc: Abierto, markdown: string): ArrayBuffer {
    const texto = doc.propiedades + conLoDelFichero(doc.cuerpo, doc.alAbrir!, markdown);
    return new TextEncoder().encode(doc.bom + (doc.crlf ? texto.replace(/\n/g, "\r\n") : texto)).buffer as ArrayBuffer;
  }

  private porQueNoSeGuardo() {
    return this.vista.guardado === "conflicto"
      ? new ErrorDelNucleo("conflicto", "El documento cambió por fuera y falta elegir con cuál quedarse")
      : new ErrorDelNucleo("sin_guardar", "Hay cambios que no se han podido guardar");
  }

  // ── Cambios desde fuera ──────────────────────────────────────────────────

  async cambioFuera({ ref, revision }: { ref: unknown; revision: unknown }): Promise<void> {
    // Puede ser el eco de lo que se está guardando: se sabe al acabar.
    while (this.guardando) await this.guardando;
    const doc = this.doc;
    if (!doc || doc.ref !== ref || doc.revision === revision) return;
    if (this.hayCambios(doc)) return this.enConflicto(doc, revision);
    let leido: Leido;
    try {
      leido = await this.nucleo.pedir<Leido>("documento.leer", { ref });
    } catch {
      if (this.doc === doc) this.pintar({ guardado: "error" });
      return;
    }
    while (this.guardando) await this.guardando;
    if (this.doc !== doc) return;
    // Mientras se leía se pudo empezar a escribir.
    if (this.hayCambios(doc)) return this.enConflicto(doc, leido.revision);
    if (iguales(doc.bytes, new Uint8Array(leido.bytes))) doc.revision = leido.revision;
    else this.poner(ref, doc.nombre, leido);
  }

  private enConflicto(doc: Abierto, revision: unknown) {
    doc.revisionDeFuera = revision;
    clearTimeout(this.reloj);
    this.pintar({ guardado: "conflicto" });
  }

  /** Ante un conflicto: lo de fuera, y se pierde lo propio. */
  async recargar(): Promise<void> {
    const doc = this.doc;
    if (!doc) return;
    try {
      const leido = await this.nucleo.pedir<Leido>("documento.leer", { ref: doc.ref });
      if (this.doc === doc) this.poner(doc.ref, doc.nombre, leido);
    } catch {
      // No se ha podido leer: sigue el conflicto, con lo propio en pantalla.
    }
  }

  /** Ante un conflicto: lo propio, encima de lo de fuera (de la revisión que hay ahora). */
  async quedarseConLoSuyo(): Promise<void> {
    const doc = this.doc;
    if (!doc || this.guardando) return;
    this.guardando = (async () => {
      try {
        // Si ha vuelto a cambiar, será otro conflicto: tampoco se pisa.
        const revision = doc.revisionDeFuera ?? (await this.nucleo.pedir<Leido>("documento.leer", { ref: doc.ref })).revision;
        if (this.doc !== doc) return false;
        doc.revision = revision;
        doc.revisionDeFuera = undefined;
      } catch {
        return false;
      }
      this.pintar({ guardado: "sin_guardar" });
      return this.guardar(true);
    })().finally(() => (this.guardando = null));
    await this.guardando;
  }

  async cerrar(): Promise<void> {
    if (!(await this.guardarYa())) throw this.porQueNoSeGuardo();
  }
}
