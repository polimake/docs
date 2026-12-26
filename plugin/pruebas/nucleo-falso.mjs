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
  /** Las que dejó de usar un marco al guardar en otro sitio. */
  const caducadas = new Set();
  let abierta;
  let cola = Promise.resolve();
  let siguiente = 1;
  const vale = (ref) => {
    if (caducadas.has(ref)) throw error("sin_permiso");
    if (!ficheros.has(ref)) throw error("no_existe");
  };
  const falso = {
    ficheros,
    /** Lo que quedó sin guardar, por ref. Con `ficheros`, se pasa al núcleo siguiente para fingir un cuelgue. */
    borradores,
    pedidos,
    /** Pon un código aquí y `documento.guardar` falla con él. */
    falloAlGuardar: null,
    /** Si es una promesa, el diálogo de «guardar como» sigue abierto hasta que se cumple. */
    dialogo: null,
    /** Lo que se elige en «guardar como»; `null` es cancelar, con `enOtroMarco` falla y con `noVale` no se admite. */
    alElegir: { ref: "ref-copia", nombre: "Copia.md" },
    /** «fichero» o «permiso»: `documento.leer` lo da como de solo lectura. */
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
    abrir: (ref, nombre = "nota.md") => (caducadas.delete(ref), (abierta = ref), falso.pedir("alAbrir", { ref, nombre })),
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
      return { contrato: 1, capacidades, version: "0.0.0", tema, idioma };
    },
    "documento.leer": ({ ref }) => {
      vale(ref);
      const f = ficheros.get(ref);
      const borrador = borradores.get(ref);
      return { bytes: f.bytes.slice().buffer, revision: f.revision, ...(falso.soloLectura ? { soloLectura: falso.soloLectura } : {}), ...(borrador ? { borrador: { bytes: borrador.bytes.slice(0), revision: borrador.revision } } : {}) };
    },
    "documento.guardar": ({ ref, bytes, revision }) => {
      if (!(bytes instanceof ArrayBuffer)) throw error("entrada");
      vale(ref);
      if (ficheros.get(ref)?.revision !== revision) throw Object.assign(error("conflicto"), { revision: ficheros.get(ref)?.revision });
      // Antes de escribir, lo nuevo va al borrador: si falla, ahí se queda.
      borradores.set(ref, { bytes, revision });
      if (falso.falloAlGuardar) throw error(falso.falloAlGuardar);
      falso.poner(ref, new Uint8Array(bytes), nuevaRevision());
      borradores.delete(ref);
      return { revision: falso.revision(ref) };
    },
    "documento.guardarComo": ({ bytes }) => {
      if (!(bytes instanceof ArrayBuffer)) throw error("entrada");
      if (!falso.alElegir) throw error("cancelado");
      const { ref, nombre, enOtroMarco, noVale } = falso.alElegir;
      if (enOtroMarco) throw error("fallo");
      if (noVale) throw error("entrada", noVale);
      borradores.delete(abierta);
      if (abierta !== ref) caducadas.add(abierta);
      abierta = ref;
      falso.poner(ref, new Uint8Array(bytes), nuevaRevision());
      return { ref, nombre, revision: falso.revision(ref) };
    },
    "documento.borrador": ({ ref, bytes, revision }) => {
      vale(ref);
      if (bytes === null) return borradores.delete(ref), {};
      if (!(bytes instanceof ArrayBuffer)) throw error("entrada");
      borradores.set(ref, { bytes, revision });
      return {};
    },
    "documento.sucio": ({ ref }) => (vale(ref), {}),
    "enlaces.abrir": ({ url }) => {
      if (!/^(https?:\/\/|mailto:)/.test(url)) throw error("entrada");
      return {};
    },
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
    // Lo de `documento.*`, de uno en uno y en el orden en que llega. Mientras se
    // elige sitio en «guardar como», lo de detrás no espera.
    const turno = cola;
    let acabar = () => {};
    if (data.metodo.startsWith("documento.") && data.metodo !== "documento.guardarComo") cola = new Promise((r) => (acabar = r));
    await turno;
    if (data.metodo === "documento.guardarComo") await falso.dialogo;
    if (falso.retardo) await new Promise((r) => setTimeout(r, falso.retardo));
    try {
      const grupo = data.metodo.split(".")[0];
      const declarados = [...(manifiesto?.necesita ?? ["documento"]), ...(manifiesto?.aprovecha ?? [])];
      if (grupo !== GRUPO_LIBRE && !(declarados.includes(grupo) && capacidades.includes(grupo))) throw error("sin_permiso", data.metodo);
      if (!metodos[data.metodo]) throw error("no_existe", data.metodo);
      const datos = metodos[data.metodo](data.datos);
      puerto.postMessage({ id: data.id, ok: true, datos }, datos.bytes ? [datos.bytes] : []);
    } catch (e) {
      puerto.postMessage({ id: data.id, ok: false, error: { codigo: e.codigo ?? "fallo", mensaje: e.message, revision: e.revision } });
    } finally {
      acabar();
    }
  });
  puerto.start();
  return falso;
}
