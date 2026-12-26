/**
 * El plugin de documentos del escritorio: monta el `BlockEditor` de siempre y lo
 * une al núcleo. Aquí solo se pinta; abrir y guardar está en `sesion.ts`.
 */
import * as React from "react";
import { createRoot } from "react-dom/client";
import { Button, Toaster, toast } from "@polimake/ui";
import { BlockEditor, markdownToDoc, type BlockEditorHandle, type Idioma } from "../src/index";
import { CONTRATO, ErrorDelNucleo, conectar, type Saludo } from "./nucleo";
import { Sesion } from "./sesion";
import { TEXTOS_DEL_PLUGIN } from "./textos";
import "./estilos.css";

/**
 * `getMarkdown()` da "" si Tiptap no sabe pasarlo: con algo escrito, guardar eso
 * sería vaciar el fichero.
 */
function markdownDe(editor: BlockEditorHandle): string {
  const markdown = editor.getMarkdown();
  const vacio = () => editor.getDoc().every((b) => b.type === "paragraph" && !b.content?.length);
  if (!markdown && !vacio()) throw new Error("El editor no supo pasar el documento a Markdown");
  return markdown;
}

const Aviso = ({ texto, children, ...resto }: React.ComponentProps<"div"> & { texto: string }) => (
  <div className="flex shrink-0 flex-wrap items-center gap-2 bg-muted px-4 py-2 text-sm" {...resto}>
    <span className="grow basis-64">{texto}</span>
    <div className="ml-auto flex flex-wrap justify-end gap-2">{children}</div>
  </div>
);

const Mensaje = ({ children }: { children: React.ReactNode }) => (
  <p role="status" className="grid h-full place-items-center p-6 text-center text-sm text-muted-foreground">
    {children}
  </p>
);

type Preferencias = Pick<Saludo, "tema" | "idioma">;

/** Español si lo es (también es-ES, es-MX…); para los demás, inglés. */
const idiomaDe = ({ idioma }: Preferencias): Idioma => (idioma?.slice(0, 2) === "es" ? "es" : "en");

function vestir(preferencias: Preferencias) {
  document.documentElement.lang = idiomaDe(preferencias);
  document.documentElement.classList.toggle("dark", preferencias.tema === "oscuro");
}

/** Lleva un rato guardando: el disco o la red no contestan. */
function useTarda(guardando: boolean): boolean {
  const [tarda, setTarda] = React.useState(false);
  React.useEffect(() => {
    if (!guardando) return;
    const reloj = setTimeout(() => setTarda(true), 10_000);
    return () => (clearTimeout(reloj), setTarda(false));
  }, [guardando]);
  return tarda;
}

function Documento({ sesion, preferencias }: { sesion: Sesion; preferencias: Preferencias }) {
  const idioma = idiomaDe(preferencias);
  const vista = React.useSyncExternalStore(sesion.suscribir, () => sesion.vista);
  const t = TEXTOS_DEL_PLUGIN[idioma];
  const { clave, cuerpo, soloLectura, guardado } = vista;
  const tarda = useTarda(guardado === "guardando");
  const editorRef = React.useRef<BlockEditorHandle | null>(null);
  // Ctrl/Cmd + F busca aquí, esté donde esté el foco: la ventana entera es el documento.
  React.useEffect(() => {
    const alPulsar = (e: KeyboardEvent) => {
      if (e.defaultPrevented || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== "f") return;
      e.preventDefault();
      editorRef.current?.openSearch();
    };
    // Al volver a esta pestaña el teclado llega al marco, y el texto lo perdió al esconderse.
    const alVolver = () => void (document.activeElement === document.body && editorRef.current?.focus());
    window.addEventListener("keydown", alPulsar);
    window.addEventListener("focus", alVolver);
    return () => {
      window.removeEventListener("keydown", alPulsar);
      window.removeEventListener("focus", alVolver);
    };
  }, []);
  // Uno largo tarda segundos en montarse, y mientras la hoja está en blanco.
  const [montada, setMontada] = React.useState(0);
  const inicial = React.useMemo(() => (cuerpo === null ? null : markdownToDoc(cuerpo)), [clave, cuerpo]);

  if (!inicial) return <Mensaje>{vista.errorAlAbrir ? t[vista.errorAlAbrir] : t.abriendo}</Mensaje>;
  const copia = (
    <Button size="sm" variant="outline" title={t.copiaDetalle} onClick={() => void sesion.guardarComo()}>
      {t.copia}
    </Button>
  );
  return (
    <div className="flex h-full flex-col">
      <header className="flex shrink-0 items-center justify-end px-4 py-2 text-xs text-muted-foreground">
        <span role="status" className={guardado === "error" ? "shrink-0 text-destructive" : "shrink-0"}>
          {montada !== clave ? t.abriendo : soloLectura ? t.soloLectura : t[guardado]}
        </span>
      </header>
      {vista.recuperado && guardado !== "conflicto" ? (
        <Aviso role="status" texto={t.recuperado}>
          <Button size="sm" variant="outline" onClick={() => sesion.vistoLoRecuperado()}>
            {t.entendido}
          </Button>
        </Aviso>
      ) : null}
      {soloLectura ? (
        <Aviso texto={t[soloLectura]}>{soloLectura === "fichero" || soloLectura === "permiso" ? copia : null}</Aviso>
      ) : null}
      {vista.copiaFallida ? (
        <Aviso role="alert" texto={vista.copiaFallida === true ? t.copiaFallida : vista.copiaFallida} />
      ) : null}
      {guardado === "error" && !soloLectura ? (
        <Aviso role="alert" texto={`${t.porque[vista.motivo as keyof typeof t.porque] ?? t.error}. ${t.tuTextoSigue}`}>
          {copia}
          <Button size="sm" onClick={() => void sesion.guardarYa()}>
            {t.reintentar}
          </Button>
        </Aviso>
      ) : null}
      {tarda ? <Aviso role="status" texto={t.tarda} /> : null}
      {guardado === "conflicto" ? (
        <Aviso role="alert" texto={vista.otraRota ? t.otraRota : t.avisoDeConflicto}>
          {copia}
          {vista.otraRota ? null : (
            <Button size="sm" variant="outline" title={t.recargarDetalle} onClick={() => void sesion.recargar()}>
              {t.recargar}
            </Button>
          )}
          {soloLectura ? null : (
            <Button size="sm" title={t.quedarseDetalle} onClick={() => void sesion.quedarseConLoSuyo()}>
              {t.quedarse}
            </Button>
          )}
        </Aviso>
      ) : null}
      <div className="relative min-h-0 flex-1">
        <div className="absolute inset-0 flex flex-col">
          <BlockEditor
            key={clave}
            initialValue={inicial}
            surface="page"
            idioma={idioma}
            media={null}
            readOnly={soloLectura !== null}
            onEditorReady={(editor) => {
              editorRef.current = editor;
              setMontada(clave);
              sesion.editorListo(clave, () => markdownDe(editor));
            }}
            onChange={() => sesion.cambio()}
            onOpenLink={(url) => sesion.abrirEnlace(url).catch(() => toast.error(t.sinAbrir))}
          />
          {montada !== clave ? (
            <div className="absolute inset-0 bg-background">
              <Mensaje>{t.abriendo}</Mensaje>
            </div>
          ) : null}
        </div>
      </div>
      <Toaster theme={preferencias.tema === "oscuro" ? "dark" : "light"} />
    </div>
  );
}

async function arrancar() {
  const raiz = createRoot(document.getElementById("raiz")!);
  const nucleo = await conectar();
  const sesion = new Sesion(nucleo);

  // Todo puesto antes de saludar: con la primera petición empieza a llegar lo del núcleo.
  let saludado = () => {};
  const trasElSaludo = new Promise<void>((cumplir) => (saludado = cumplir));
  nucleo.atender("alAbrir", async (datos: { ref: unknown; nombre: string }) => {
    await trasElSaludo;
    await sesion.abrir(datos);
  });
  nucleo.atender("alCerrar", () => sesion.cerrar());
  nucleo.atender("herramienta", ({ nombre }: { nombre: string }) => {
    throw new ErrorDelNucleo("no_existe", `Documentos no tiene la herramienta «${nombre}»`);
  });
  nucleo.escuchar("alCambiarFuera", (datos: { ref: unknown; revision: unknown }) => void sesion.cambioFuera(datos));

  let cambiadas: Preferencias | undefined;
  let alCambiarlas = (preferencias: Preferencias): void => void (cambiadas = preferencias);
  nucleo.escuchar("alCambiarPreferencias", (preferencias: Preferencias) => alCambiarlas(preferencias));

  let saludo: Saludo;
  try {
    saludo = await nucleo.pedir<Saludo>("nucleo.saludar", { contrato: CONTRATO });
  } catch {
    // Sin saludo no se sabe el idioma: el de Polimake.
    raiz.render(<Mensaje>{TEXTOS_DEL_PLUGIN.es.sinSaludo}</Mensaje>);
    return;
  }
  if (!saludo.capacidades?.includes("documento")) {
    vestir(saludo);
    raiz.render(<Mensaje>{TEXTOS_DEL_PLUGIN[idiomaDe(saludo)].sinDocumento}</Mensaje>);
    return;
  }

  // Ctrl/Cmd + S guarda en el acto (y no la página, que es lo que haría el navegador).
  window.addEventListener("keydown", (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.key.toLowerCase() !== "s") return;
    e.preventDefault();
    void sesion.guardarYa();
  });
  const pintar = (preferencias: Preferencias) => {
    vestir(preferencias);
    raiz.render(<Documento sesion={sesion} preferencias={preferencias} />);
  };
  pintar(cambiadas ?? saludo);
  alCambiarlas = pintar;
  saludado();
}

void arrancar();
