/**
 * El documento abierto y su guardado, sin pintar nada: qué se ha leído, con qué
 * revisión, si hay cambios y qué hacer si alguien lo cambió por fuera.
 */
import { conLoDelFichero, partirLasPropiedades, seConserva } from "./conservar";
import { ErrorDelNucleo, type Codigo, type Nucleo } from "./nucleo";

/** Lo que se espera desde el último cambio para guardar solo. */
export const ESPERA_DEL_GUARDADO = 1200;
/** Lo que se espera para volver a guardar solo lo que no se ha podido. */
export const ESPERA_AL_FALLAR = 10_000;

/** Cada cuánto, como mucho, se deja un borrador en el núcleo si hay algo sin guardar. */
export const ESPERA_DEL_BORRADOR = 3000;

export type EstadoDelGuardado = "guardado" | "sin_guardar" | "guardando" | "error" | "conflicto";

export interface Vista {
  /** Cambia cada vez que hay que montar el editor de nuevo. */
  clave: number;
  nombre: string;
  /** El Markdown con el que abre el editor (`null`: aún no hay documento). */
  cuerpo: string | null;
  soloLectura: null | "fichero" | "permiso" | "codificacion" | "no_se_conserva";
  guardado: EstadoDelGuardado;
  errorAlAbrir: null | "noSeAbre" | "pesaDemasiado" | "noEsTexto";
  /** Se ha abierto con un borrador que no se llegó a guardar. */
  recuperado: boolean;
  /** Por qué no se pudo guardar, si `guardado` es «error». */
  motivo: Codigo | null;
  /** En un conflicto: lo de fuera ya no es un texto, y no se puede cargar. */
  otraRota: boolean;
  /** No se pudo guardar la copia; lo abierto sigue como estaba. Con texto, el motivo que da el núcleo. */
  copiaFallida: boolean | string;
}

interface Abierto {
  ref: unknown;
  nombre: string;
  revision: unknown;
  /** En conflicto, la revisión de fuera, si se sabe. */
  revisionDeFuera?: unknown;
  /** El fichero tal cual, para devolverlo igual si no se cambia nada. */
  bytes: Uint8Array;
  /** De donde sale lo que se ve: el fichero o el borrador recuperado. */
  origen: Uint8Array;
  recuperado: boolean;
  /** El núcleo tiene un borrador: se va al guardar o al descartarlo. */
  hayBorrador: boolean;
  borrador: string | null;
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
  /** Fuera lo han dañado, y lo que se ve ya no está en el fichero: hay que guardarlo aunque no se haya tocado. */
  roto: boolean;
}

/** `soloLectura`: «fichero» o «permiso», si no se puede escribir; «tamano», si no cabría al guardarlo (95 MB). */
type Leido = { bytes: ArrayBuffer; revision: unknown; soloLectura?: unknown; borrador?: { bytes: ArrayBuffer; revision: unknown } };

const iguales = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);

export class Sesion {
  vista: Vista = { clave: 0, nombre: "", cuerpo: null, soloLectura: null, guardado: "guardado", errorAlAbrir: null, recuperado: false, motivo: null, otraRota: false, copiaFallida: false };
  private doc: Abierto | null = null;
  private oyentes = new Set<() => void>();
  private reloj: ReturnType<typeof setTimeout> | undefined;
  private relojDelBorrador: ReturnType<typeof setTimeout> | undefined;
  private guardando: Promise<boolean> | null = null;
  /** La persona está eligiendo dónde va la copia. */
  private eligiendoSitio = false;
  private apertura = 0;

  constructor(private readonly nucleo: Nucleo) {}

  suscribir = (oyente: () => void) => {
    this.oyentes.add(oyente);
    return () => void this.oyentes.delete(oyente);
  };

  private pintar(cambio: Partial<Vista>) {
    this.vista = { ...this.vista, ...(cambio.guardado && { otraRota: false }), ...cambio };
    for (const oyente of this.oyentes) oyente();
  }

  // ── Abrir ────────────────────────────────────────────────────────────────

  async abrir({ ref, nombre }: { ref: unknown; nombre: string }): Promise<void> {
    if (!(await this.guardarYa())) throw this.porQueNoSeGuardo();
    const apertura = ++this.apertura;
    let errorAlAbrir: Vista["errorAlAbrir"] = "noSeAbre";
    try {
      const leido = await this.nucleo.pedir<Leido>("documento.leer", { ref });
      if (apertura !== this.apertura) throw new ErrorDelNucleo("cancelado", "Se ha abierto otro documento");
      // Con tanto texto el editor se queda parado sin llegar a enseñarlo.
      if (leido.soloLectura === "tamano") {
        errorAlAbrir = "pesaDemasiado";
        throw new ErrorDelNucleo("entrada", "El documento pesa demasiado para abrirlo aquí");
      }
      // Uno largo deja la página parada varios segundos: que antes se llegue a ver «Abriendo…».
      if (leido.bytes.byteLength > 200_000) await new Promise((seguir) => setTimeout(seguir, 50));
      // Mientras se leía se pudo seguir escribiendo en el de antes.
      if (!(await this.guardarYa())) throw this.porQueNoSeGuardo();
      errorAlAbrir = "noEsTexto";
      this.poner(ref, nombre, leido, true);
    } catch (e) {
      if (!this.doc && apertura === this.apertura) this.pintar({ nombre, errorAlAbrir });
      throw e;
    }
  }

  /**
   * `recuperar`: si hay un borrador, se abre con él. Si el fichero cambió después,
   * como un conflicto: se elige con cuál quedarse. Si no es un texto, falla y no
   * cambia nada.
   */
  private poner(ref: unknown, nombre: string, { bytes, revision, soloLectura: motivo, borrador }: Leido, recuperar = false) {
    const copia = new Uint8Array(bytes);
    const delBorrador = recuperar && borrador ? new Uint8Array(borrador.bytes) : copia;
    const recuperado = !iguales(delBorrador, copia);
    const origen = recuperado ? delBorrador : copia;
    let texto: string;
    let soloLectura: Vista["soloLectura"] = motivo ? (motivo === "permiso" ? motivo : "fichero") : null;
    try {
      texto = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(origen);
    } catch {
      // El «Unicode» del Bloc de notas se conoce por sus dos primeros bytes.
      const utf16 = { "255,254": "utf-16le", "254,255": "utf-16be" }[origen.slice(0, 2).join()];
      texto = new TextDecoder(utf16 ?? "windows-1252").decode(origen);
      soloLectura = "codificacion";
    }
    // Una foto, un programa, o lo que queda tras un corte de luz: guardar encima lo acabaría de romper.
    if (texto.includes("\0")) throw new ErrorDelNucleo("entrada", "El fichero no es un texto");
    clearTimeout(this.reloj);
    clearTimeout(this.relojDelBorrador);
    this.relojDelBorrador = undefined;
    if (this.doc) this.avisarSucio(this.doc, false);
    const bom = texto.startsWith("\uFEFF") ? "\uFEFF" : "";
    const crlf = /\r\n/.test(texto);
    const { propiedades, resto } = partirLasPropiedades(texto.slice(bom.length).replace(/\r\n/g, "\n"));
    const conflicto = recuperado && !soloLectura && borrador!.revision !== revision;
    this.doc = {
      ref, nombre, bytes: copia, origen, recuperado, hayBorrador: !!borrador, borrador: null,
      revision: conflicto ? borrador!.revision : revision, revisionDeFuera: conflicto ? revision : undefined,
      bom, crlf, propiedades, cuerpo: resto, alAbrir: null, guardado: null, leer: null, sucio: false, roto: false,
    };
    this.pintar({ clave: this.vista.clave + 1, nombre, cuerpo: resto, soloLectura, guardado: conflicto ? "conflicto" : "guardado", errorAlAbrir: null, recuperado, copiaFallida: false });
    if (!recuperado) this.descartarBorrador(this.doc);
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
    // Un borrador ya salió de este editor: mejor poder guardarlo que dejarlo en lectura.
    if (inicial === null || !(doc.recuperado || seConserva(doc.cuerpo, inicial))) return this.pintar({ soloLectura: "no_se_conserva" });
    doc.leer = leer;
    doc.alAbrir = inicial;
    doc.guardado = doc.recuperado ? null : inicial;
    if (doc.recuperado) this.cambio();
  }

  // ── Guardar ──────────────────────────────────────────────────────────────

  /** Ha cambiado el contenido del editor. */
  cambio() {
    const doc = this.doc;
    if (!doc?.leer) return;
    // El editor retoca lo suyo (una línea vacía al final) sin que cambie el fichero.
    if (!doc.sucio && !this.hayCambios(doc)) return;
    this.avisarSucio(doc, true);
    this.borradorLuego();
    if (this.vista.guardado === "conflicto") return;
    if (this.vista.guardado !== "guardando") this.pintar({ guardado: "sin_guardar" });
    this.guardarLuego();
  }

  private guardarLuego() {
    clearTimeout(this.reloj);
    this.reloj = setTimeout(() => void this.guardarYa(), ESPERA_DEL_GUARDADO);
  }

  private borradorLuego() {
    this.relojDelBorrador ??= setTimeout(() => {
      this.relojDelBorrador = undefined;
      const doc = this.doc;
      // Al guardar bien, el núcleo borra el borrador: que no se cruce uno nuevo.
      // Mientras se elige dónde va la copia, sí: puede tardar, y lo escrito solo está en pantalla.
      if (this.guardando && !this.eligiendoSitio) this.borradorLuego();
      else if (doc && this.hayCambios(doc)) this.dejarBorrador(doc);
    }, ESPERA_DEL_BORRADOR);
  }

  private dejarBorrador(doc: Abierto) {
    try {
      const markdown = doc.leer!();
      if (markdown === doc.borrador) return;
      const bytes = this.aBytes(doc, markdown);
      doc.borrador = markdown;
      doc.hayBorrador = true;
      this.nucleo
        .pedir("documento.borrador", { ref: doc.ref, bytes, revision: doc.revision }, { transferir: [bytes] })
        .catch(() => (doc.borrador = null));
    } catch {
      // El editor no supo pasarlo: se dirá al guardar.
    }
  }

  private descartarBorrador(doc: Abierto) {
    if (!doc.hayBorrador) return;
    doc.hayBorrador = false;
    doc.borrador = null;
    this.nucleo.pedir("documento.borrador", { ref: doc.ref, bytes: null, revision: doc.revision }).catch(() => {});
  }

  private avisarSucio(doc: Abierto, sucio: boolean) {
    if (doc.sucio === sucio) return;
    doc.sucio = sucio;
    this.nucleo.pedir("documento.sucio", { ref: doc.ref, sucio }).catch(() => {});
  }

  private hayCambios(doc: Abierto): boolean {
    return doc.roto || this.seHaTocado(doc);
  }

  private seHaTocado(doc: Abierto): boolean {
    // Si no se puede editar, lo único sin guardar es lo recuperado.
    if (!doc.leer) return doc.recuperado;
    try {
      return doc.leer() !== doc.guardado;
    } catch {
      return true;
    }
  }

  /** Guarda lo que quede. `false`: hay cambios que no se han podido guardar. `solo`: nadie lo ha pedido, es otro intento. */
  async guardarYa(solo = false): Promise<boolean> {
    while (this.guardando) await this.guardando;
    this.guardando = this.guardar(solo).finally(() => (this.guardando = null));
    return this.guardando;
  }

  private async guardar(solo = false): Promise<boolean> {
    clearTimeout(this.reloj);
    const doc = this.doc;
    if (!doc?.leer) return !doc || !this.hayCambios(doc);
    try {
      // Otra vuelta si se siguió escribiendo mientras se guardaba.
      while (this.hayCambios(doc)) {
        if (this.vista.guardado === "conflicto") return false;
        const markdown = doc.leer();
        // Mientras se reintenta solo, el aviso se queda quieto.
        if (!solo || this.vista.guardado !== "error") this.pintar({ guardado: "guardando" });
        const bytes = this.aBytes(doc, markdown);
        // Antes de escribir, el núcleo lo deja en el borrador: si falla, ahí se queda.
        doc.hayBorrador = true;
        doc.borrador = null;
        const { revision } = await this.nucleo.pedir<{ revision: unknown }>(
          "documento.guardar",
          { ref: doc.ref, bytes, revision: doc.revision },
          { transferir: [bytes] }
        );
        doc.revision = revision;
        doc.guardado = markdown;
        doc.bytes = new Uint8Array(this.aBytes(doc, markdown));
        doc.hayBorrador = false;
        doc.roto = false;
        // Al guardar, el núcleo lo da por limpio: si se siguió escribiendo, se le vuelve a decir.
        if (this.hayCambios(doc)) {
          doc.sucio = false;
          this.avisarSucio(doc, true);
        }
      }
      // Si queda uno es que se ha deshecho hasta lo guardado.
      this.descartarBorrador(doc);
      this.avisarSucio(doc, false);
      if (this.vista.guardado !== "conflicto") this.pintar({ guardado: "guardado" });
      return true;
    } catch (e) {
      const conflicto = e instanceof ErrorDelNucleo && e.codigo === "conflicto";
      if (conflicto) doc.revisionDeFuera = e.revision;
      this.pintar({ guardado: conflicto ? "conflicto" : "error", motivo: e instanceof ErrorDelNucleo ? e.codigo : "fallo" });
      // La red o el disco pueden volver sin que nadie toque nada.
      if (!conflicto && this.doc === doc) this.reloj = setTimeout(() => void this.guardarYa(true), ESPERA_AL_FALLAR);
      return false;
    }
  }

  /** El fichero entero: lo que no se ha tocado, como estaba. */
  private aBytes(doc: Abierto, markdown: string): ArrayBuffer {
    const texto = doc.propiedades + conLoDelFichero(doc.cuerpo, doc.alAbrir!, markdown);
    return new TextEncoder().encode(doc.bom + (doc.crlf ? texto.replace(/\n/g, "\r\n") : texto)).buffer as ArrayBuffer;
  }

  /** Lo que se ve, en otro fichero, y se sigue en ese. El sitio lo elige el núcleo. */
  async guardarComo(): Promise<void> {
    while (this.guardando) await this.guardando;
    const doc = this.doc;
    if (!doc) return;
    clearTimeout(this.reloj);
    this.pintar({ copiaFallida: false });
    this.guardando = this.enOtroSitio(doc).finally(() => (this.guardando = null));
    await this.guardando;
  }

  private async enOtroSitio(doc: Abierto): Promise<boolean> {
    try {
      const markdown = doc.leer?.() ?? null;
      const contenido = markdown === null ? doc.origen : new Uint8Array(this.aBytes(doc, markdown));
      const bytes = contenido.slice().buffer;
      this.eligiendoSitio = true;
      const nuevo = await this.nucleo
        .pedir<{ ref: unknown; revision: unknown; nombre: string }>("documento.guardarComo", { bytes, nombre: doc.nombre }, { transferir: [bytes] })
        .finally(() => (this.eligiendoSitio = false));
      if (this.doc !== doc) return true;
      // La ref de antes ya no vale: de lo sucio se avisa, si hace falta, con la nueva.
      doc.sucio = false;
      // Estaba solo para leer: la copia ya se puede editar.
      if (markdown === null) {
        this.poner(nuevo.ref, nuevo.nombre, { bytes: contenido.slice().buffer, revision: nuevo.revision });
        return true;
      }
      Object.assign(doc, nuevo, { revisionDeFuera: undefined, bytes: contenido, guardado: markdown, hayBorrador: false, borrador: null, roto: false });
      this.pintar({ nombre: nuevo.nombre, guardado: "guardado" });
      if (this.hayCambios(doc)) this.cambio();
      return true;
    } catch (e) {
      const { codigo, message } = e as ErrorDelNucleo;
      // «entrada»: lo elegido no vale, y el mensaje dice por qué.
      if (codigo !== "cancelado") this.pintar({ copiaFallida: codigo === "entrada" ? message : true });
      if (this.vista.guardado === "sin_guardar") this.guardarLuego();
      return false;
    }
  }

  abrirEnlace = (url: string) => this.nucleo.pedir("enlaces.abrir", { url });

  vistoLoRecuperado() {
    this.pintar({ recuperado: false });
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
    if (!doc || doc.ref !== ref || (doc.revision === revision && !doc.roto)) return;
    if (this.seHaTocado(doc)) return this.enConflicto(doc, revision);
    // «Guardar una copia» puede llevarlo a otro fichero mientras se lee.
    const sigue = () => this.doc === doc && doc.ref === ref;
    let leido: Leido;
    try {
      leido = await this.nucleo.pedir<Leido>("documento.leer", { ref });
    } catch {
      if (sigue()) this.pintar({ guardado: "error", motivo: "fallo" });
      return;
    }
    while (this.guardando) await this.guardando;
    if (!sigue()) return;
    // Mientras se leía se pudo empezar a escribir.
    if (this.seHaTocado(doc)) return this.enConflicto(doc, leido.revision);
    if (!doc.roto && iguales(doc.bytes, new Uint8Array(leido.bytes))) doc.revision = leido.revision;
    else this.cargarLoDeFuera(doc, leido);
  }

  private cargarLoDeFuera(doc: Abierto, leido: Leido) {
    try {
      this.poner(doc.ref, doc.nombre, leido);
    } catch {
      // Se queda lo que se ve, que ya no está en el fichero, y no se escribe encima sin preguntar.
      doc.roto = true;
      this.enConflicto(doc, leido.revision, true);
      this.cambio();
    }
  }

  private enConflicto(doc: Abierto, revision: unknown, otraRota = false) {
    doc.revisionDeFuera = revision;
    clearTimeout(this.reloj);
    this.pintar({ guardado: "conflicto", otraRota });
  }

  /** Ante un conflicto: lo de fuera, y se pierde lo propio. */
  async recargar(): Promise<void> {
    const doc = this.doc;
    // Con una copia a medias no: si se cancela o falla, lo propio solo está en pantalla.
    if (!doc || this.guardando) return;
    try {
      const leido = await this.nucleo.pedir<Leido>("documento.leer", { ref: doc.ref });
      if (this.doc === doc && !this.guardando) this.cargarLoDeFuera(doc, leido);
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
      // Si no se consigue guardar, sigue siendo lo propio y no lo del fichero.
      doc.guardado = null;
      this.pintar({ guardado: "sin_guardar" });
      return this.guardar();
    })().finally(() => (this.guardando = null));
    await this.guardando;
  }

  async cerrar(): Promise<void> {
    if (!(await this.guardarYa())) throw this.porQueNoSeGuardo();
  }
}
