/**
 * Un núcleo de mentira, al otro lado del puerto: ficheros en memoria con su
 * revisión, y rechaza lo que el plugin no declara. En JS sin nada, para que
 * valga igual en vitest y en la página de pruebas del navegador.
 */
const GRUPO_LIBRE = "nucleo";

export function crearNucleoFalso(puerto, { manifiesto, capacidades = ["documento"], tema = "claro", idioma = "es", ficheros = new Map(), borradores = new Map() } = {}) {
  /** Todo lo que ha pedido el plugin, en orden. */
  const pedidos = [];
  const pendientes = new Map();
  let siguiente = 1;
  const falso = {
    ficheros,
    /** Lo que quedó sin guardar, por ref. Con `ficheros`, se pasa al núcleo siguiente para fingir un cuelgue. */
    borradores,
    pedidos,
    /** Pon un código aquí y `documento.guardar` falla con él. */
    falloAlGuardar: null,
    /** Lo que se elige en «guardar como»; `null` es cancelar. */
    alElegir: { ref: "ref-copia", nombre: "Copia.md" },
    /** El motivo por el que `documento.leer` lo da como de solo lectura. */
    soloLectura: null,
    /** Lo que tarda en contestar, en ms. */
    retardo: 0,
    poner(ref, contenido, revision = "r1") {
      ficheros.set(ref, { bytes: typeof contenido === "string" ? new TextEncoder().encode(contenido) : contenido, revision });
    },
    texto: (ref) => new TextDecoder("utf-8", { ignoreBOM: true }).decode(ficheros.get(ref).bytes),
    revision: (ref) => ficheros.get(ref).revision,
    pidio: (metodo) => pedidos.filter((p) => p.metodo === metodo),
    pedir(metodo, datos = {}) {
      return new Promise((cumplir, fallar) => {
        const id = siguiente++;
        pendientes.set(id, { cumplir, fallar });
        puerto.postMessage({ id, metodo, datos });
      });
    },
    abrir: (ref, nombre = "nota.md") => falso.pedir("alAbrir", { ref, nombre }),
    cerrar: () => falso.pedir("alCerrar"),
    /** Lo que ofrece la ventana si `cerrar` falla. */
    cerrarSinGuardar: (ref) => borradores.delete(ref),
    avisar: (aviso, datos) => puerto.postMessage({ aviso, datos }),
    /** Otro programa escribe el fichero, y se avisa al plugin. */
    cambiarFuera(ref, contenido, { avisar = true } = {}) {
      falso.poner(ref, contenido, nuevaRevision());
      if (avisar) falso.avisar("alCambiarFuera", { ref, revision: falso.revision(ref) });
    },
  };
  const nuevaRevision = () => `r-${Math.random().toString(36).slice(2)}`;
  const error = (codigo, mensaje = codigo) => Object.assign(new Error(mensaje), { codigo });

  const metodos = {
    "nucleo.saludar": ({ contrato }) => {
      if (contrato !== 1) throw error("contrato");
      return { capacidades, tema, idioma };
    },
    "documento.leer": ({ ref }) => {
      const f = ficheros.get(ref);
      if (!f) throw error("no_existe");
      const borrador = borradores.get(ref);
      return { bytes: f.bytes.slice().buffer, revision: f.revision, ...(falso.soloLectura ? { soloLectura: falso.soloLectura } : {}), ...(borrador ? { borrador: { bytes: borrador.bytes.slice(0), revision: borrador.revision } } : {}) };
    },
    "documento.guardar": ({ ref, bytes, revision }) => {
      if (falso.falloAlGuardar) throw error(falso.falloAlGuardar);
      if (!(bytes instanceof ArrayBuffer)) throw error("bytes");
      if (!ficheros.has(ref)) throw error("no_existe");
      if (ficheros.get(ref)?.revision !== revision) throw Object.assign(error("conflicto"), { revision: ficheros.get(ref)?.revision });
      falso.poner(ref, new Uint8Array(bytes), nuevaRevision());
      borradores.delete(ref);
      return { revision: falso.revision(ref) };
    },
    "documento.guardarComo": ({ bytes }) => {
      if (!(bytes instanceof ArrayBuffer)) throw error("bytes");
      if (!falso.alElegir) throw error("cancelado");
      const { ref, nombre } = falso.alElegir;
      falso.poner(ref, new Uint8Array(bytes), nuevaRevision());
      return { ref, nombre, revision: falso.revision(ref) };
    },
    "documento.borrador": ({ ref, bytes, revision }) => {
      if (!(bytes instanceof ArrayBuffer)) throw error("bytes");
      borradores.set(ref, { bytes, revision });
      return {};
    },
    "documento.sucio": () => ({}),
  };

  puerto.addEventListener("message", async ({ data }) => {
    if (typeof data.ok === "boolean") {
      const p = pendientes.get(data.id);
      pendientes.delete(data.id);
      if (data.ok) p.cumplir(data.datos);
      else p.fallar(Object.assign(new Error(data.error.mensaje), { codigo: data.error.codigo }));
      return;
    }
    if (!data.metodo) return;
    pedidos.push(data);
    if (falso.retardo) await new Promise((r) => setTimeout(r, falso.retardo));
    try {
      const grupo = data.metodo.split(".")[0];
      const declarados = [...(manifiesto?.necesita ?? ["documento"]), ...(manifiesto?.aprovecha ?? [])];
      if (grupo !== GRUPO_LIBRE && !(declarados.includes(grupo) && capacidades.includes(grupo))) throw error("sin_permiso", data.metodo);
      if (!metodos[data.metodo]) throw error("metodo_desconocido", data.metodo);
      const datos = metodos[data.metodo](data.datos);
      puerto.postMessage({ id: data.id, ok: true, datos }, datos.bytes ? [datos.bytes] : []);
    } catch (e) {
      puerto.postMessage({ id: data.id, ok: false, error: { codigo: e.codigo ?? "error", mensaje: e.message, revision: e.revision } });
    }
  });
  puerto.start();
  return falso;
}
