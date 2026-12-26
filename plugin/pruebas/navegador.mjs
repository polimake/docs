/**
 * `dist-plugin/` de verdad, en Chrome: un marco con el `sandbox` de la app, un
 * núcleo falso fuera y los ficheros servidos SIN permiso de CORS, el caso peor.
 * Falla si hay algo en la consola o si se pide algo que no sea de aquí.
 *
 *   node pruebas/navegador.mjs          las pruebas (CAPTURAS=<carpeta> guarda fotos)
 *   node pruebas/navegador.mjs --ver    lo deja abierto en http://127.0.0.1:5197
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const aqui = fileURLToPath(new URL(".", import.meta.url));
const dist = join(aqui, "../../dist-plugin");
const TIPOS = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json" };

const servir = (carpeta, puerto, inicio) =>
  new Promise((listo, mal) => {
    const s = createServer(async (req, res) => {
      const ruta = decodeURIComponent(new URL(req.url, "http://x").pathname);
      try {
        if (ruta === "/favicon.ico") return res.writeHead(204).end();
        const cuerpo = ruta === "/" && inicio ? inicio() : await readFile(join(carpeta, normalize(ruta)));
        res.writeHead(200, { "content-type": TIPOS[extname(ruta)] ?? "text/html", "cache-control": "no-store" }).end(cuerpo);
      } catch {
        res.writeHead(404).end();
      }
    });
    s.on("error", mal).listen(puerto, "127.0.0.1", () => listo(s));
  });

const EJEMPLO = "---\ntitulo: Prueba\n---\n\n# Documento de prueba\n\nEscribe aquí, o pulsa «/» para insertar un bloque.\n\n* uno\n* dos\n\n|a|b|\n|-|-|\n|1|2|\n";
const manifiesto = JSON.parse(await readFile(join(dist, "manifiesto.json"), "utf8"));
const ver = process.argv.includes("--ver");
let puertoDelPlugin;
const anfitrion = () => `<!doctype html><meta charset="utf-8"><title>Núcleo falso</title>
<style>nav[hidden]{display:none!important}html,body{height:100%;margin:0;display:flex;flex-direction:column;font:13px system-ui}iframe{flex:1;border:0}nav{display:flex;gap:8px;padding:8px;background:#222;color:#fff}</style>
<nav hidden><b>Depuración · núcleo falso</b><button id="fuera">Cambiar desde fuera</button><button id="falla">Fallar al guardar: no</button><button id="cuelgue">Simular cuelgue</button><button id="cerrar">Cerrar</button><button data-p='{"tema":"oscuro"}'>Oscuro</button><button data-p='{"tema":"claro"}'>Claro</button><button data-p='{"idioma":"es-ES"}'>Español</button><button data-p='{"idioma":"en"}'>Inglés</button><span id="dice"></span></nav>
<script type="module">
import { crearNucleoFalso } from "/nucleo-falso.mjs";
const q = new URLSearchParams(location.search);
const marco = document.createElement("iframe");
marco.sandbox = "allow-scripts allow-same-origin allow-forms";
marco.src = "http://127.0.0.1:${puertoDelPlugin}/${manifiesto.entrada}";
addEventListener("message", (e) => {
  if (e.source !== marco.contentWindow || e.data?.polimake !== "listo") return;
  const { port1, port2 } = new MessageChannel();
  const nucleo = (window.nucleo = crearNucleoFalso(port1, { ficheros: window.nucleo?.ficheros, borradores: window.nucleo?.borradores, manifiesto: ${JSON.stringify(manifiesto)}, capacidades: (q.get("capacidades") ?? "documento,enlaces").split(","), tema: q.get("tema") ?? "claro", idioma: q.get("idioma") ?? "es" }));
  if (!nucleo.ficheros.size) nucleo.poner("ref-opaca", q.has("largo") ? ("Una línea cualquiera del documento. ".repeat(3) + "\\n\\n").repeat(3000) : ${JSON.stringify(EJEMPLO)});
  marco.contentWindow.postMessage({ polimake: "puerto" }, "*", [port2]);
  if (!q.has("sinabrir")) window.abierto = nucleo.abrir("ref-opaca", "Prueba.md");
});
document.body.append(marco);
/** El marco se pierde y se abre otro: el núcleo conserva ficheros y borradores. */
window.colgar = () => (marco.src = marco.src);
if (${ver}) {
  document.querySelector("nav").hidden = false;
  const dice = (t) => (document.querySelector("#dice").textContent = t);
  document.querySelector("#fuera").onclick = () => nucleo.cambiarFuera("ref-opaca", nucleo.texto("ref-opaca") + "\\nEscrito desde fuera.\\n");
  const falla = document.querySelector("#falla");
  const fallar = (si) => ((nucleo.falloAlGuardar = si ? "fallo" : null), (falla.textContent = "Fallar al guardar: " + (si ? "sí" : "no")));
  falla.onclick = () => fallar(!nucleo.falloAlGuardar);
  document.querySelector("#cuelgue").onclick = () => (colgar(), fallar(false), dice("Se ha vuelto a abrir"));
  const preferencias = { tema: "claro", idioma: "es-ES" };
  for (const b of document.querySelectorAll("[data-p]")) b.onclick = () => nucleo.avisar("alCambiarPreferencias", Object.assign(preferencias, JSON.parse(b.dataset.p)));
  document.querySelector("#cerrar").onclick = () => nucleo.cerrar().then(() => dice("Se puede cerrar"), (e) => dice("No se puede cerrar: " + e.codigo));
}
</script>`;

const delPlugin = await servir(dist, 0);
puertoDelPlugin = delPlugin.address().port;
const deFuera = await servir(aqui, ver ? 5197 : 0, anfitrion);
const URL_DE_FUERA = `http://127.0.0.1:${deFuera.address().port}/`;

if (ver) console.log(`Abierto en ${URL_DE_FUERA}`);
else {
  const { chromium } = await import("playwright-core");
  // Con las barras de desplazamiento a la vista, como en la app.
  const navegador = await chromium.launch({ channel: "chrome", ignoreDefaultArgs: ["--hide-scrollbars"] });

  /** Una página nueva por prueba, a la vez que las demás. */
  async function probar(nombre, consulta, hacer) {
    const contexto = await navegador.newContext({ viewport: { width: 1100, height: 800 } });
    const pagina = await contexto.newPage();
    pagina.setDefaultTimeout(15000);
    const problemas = [];
    pagina.on("console", (m) => ["error", "warning"].includes(m.type()) && problemas.push(`consola: ${m.text()}`));
    pagina.on("pageerror", (e) => problemas.push(`error: ${e.message}`));
    pagina.on("requestfailed", (r) => problemas.push(`petición fallida: ${r.url()}`));
    pagina.on("request", (r) => /^(http:\/\/127\.0\.0\.1:|data:|blob:)/.test(r.url()) || problemas.push(`petición a fuera: ${r.url()}`));
    // Lo que hay en la página en cada fotograma: si dice «Abriendo…» y si ya está el texto.
    if (consulta === "?largo") await pagina.addInitScript(() => {
      window.visto = [];
      const mirar = () => {
        if (document.querySelector("#raiz")?.firstChild) visto.push([document.body.textContent.includes("Abriendo…"), Boolean(document.querySelector(".ProseMirror")?.textContent)]);
        requestAnimationFrame(mirar);
      };
      mirar();
    });
    try {
      await pagina.goto(URL_DE_FUERA + consulta);
      const marco = pagina.frameLocator("iframe");
      const texto = () => pagina.evaluate(() => nucleo.texto("ref-opaca"));
      const hoja = marco.locator(".ProseMirror");
      const foto = (f) => process.env.CAPTURAS && pagina.screenshot({ path: join(process.env.CAPTURAS, `${f}.png`) });
      await hacer({ pagina, marco, hoja, texto, foto });
      assert.deepEqual(problemas, []);
      return `bien  ${nombre}`;
    } catch (e) {
      process.exitCode = 1;
      return `MAL   ${nombre}\n${e.message}\n${problemas.join("\n")}`;
    } finally {
      await contexto.close();
    }
  }
  /** Escribe al final del párrafo. */
  const escribir = async ({ hoja, pagina }, que) => {
    await hoja.getByText("Escribe aquí").click();
    await pagina.keyboard.press("End");
    await pagina.keyboard.type(que);
  };
  const editado = (que) => EJEMPLO.replace("un bloque.", `un bloque.${que}`);
  const hasta = (pagina, texto) => pagina.waitForFunction((t) => nucleo.texto("ref-opaca") === t, texto);

  const resultados = await Promise.all([
    probar("abre aislado, con sus letras, y cerrar sin editar no escribe", "", async ({ pagina, marco, hoja, texto, foto }) => {
      await hoja.getByRole("heading", { name: "Documento de prueba" }).waitFor();
      await pagina.evaluate(() => abierto);
      const dentro = pagina.frames()[1];
      assert.notEqual(await dentro.evaluate(() => origin), await pagina.evaluate(() => origin));
      const letras = () => [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family.replaceAll('"', ""));
      await dentro.waitForFunction(() => [...document.fonts].filter((f) => f.status === "loaded").length >= 2);
      assert.deepEqual([...new Set(await dentro.evaluate(letras))].sort(), ["Funnel Sans", "Newsreader"]);
      await marco.getByText("Guardado", { exact: true }).waitFor();
      await pagina.evaluate(() => nucleo.cerrar());
      assert.equal(await pagina.evaluate(() => nucleo.pidio("documento.guardar").length), 0);
      assert.equal(await texto(), EJEMPLO);
      await foto("claro");
    }),
    probar("editar y Ctrl+S cambia solo lo tocado", "", async (p) => {
      await escribir(p, " Más.");
      await p.pagina.keyboard.press("Control+s");
      await hasta(p.pagina, editado(" Más."));
      await p.pagina.waitForFunction(() => nucleo.pidio("documento.sucio").length === 2);
      assert.deepEqual(await p.pagina.evaluate(() => nucleo.pidio("documento.sucio").map((x) => x.datos.sucio)), [true, false]);
    }),
    probar("guarda solo", "", async (p) => {
      await escribir(p, " Solo.");
      await hasta(p.pagina, editado(" Solo."));
    }),
    probar("el menú «/» y la barra de formato funcionan dentro del marco", "", async (p) => {
      await escribir(p, "");
      await p.pagina.keyboard.press("Enter");
      await p.pagina.keyboard.type("/");
      await p.marco.getByText("Encabezado 2").waitFor();
      assert.equal(await p.marco.getByText("Imagen de la biblioteca").count(), 0);
      await p.foto("menu");
      await p.pagina.keyboard.type("cita");
      await p.pagina.keyboard.press("Enter");
      await p.pagina.keyboard.type("Citado");
      await p.pagina.keyboard.press("Shift+Home");
      await p.pagina.keyboard.press("Control+b");
      await p.pagina.keyboard.press("Control+s");
      await p.pagina.waitForFunction(() => nucleo.texto("ref-opaca").includes("> **Citado**"));
    }),
    probar("al volver a la pestaña se sigue escribiendo donde se estaba", "", async (p) => {
      await escribir(p, " Uno");
      await p.pagina.evaluate(async () => {
        const marco = document.querySelector("iframe");
        marco.hidden = true;
        await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 100)));
        marco.hidden = false;
        await new Promise((r) => requestAnimationFrame(r));
        marco.focus();
      });
      await p.pagina.keyboard.type(" y dos");
      await p.pagina.evaluate(() => nucleo.cerrar());
      assert.equal(await p.texto(), editado(" Uno y dos"));
    }),
    probar("copiar y pegar", "", async (p) => {
      await escribir(p, "");
      for (const tecla of ["Shift+Home", "Control+c", "End", "Enter", "Control+v"]) await p.pagina.keyboard.press(tecla);
      await p.pagina.evaluate(() => nucleo.cerrar());
      assert.equal((await p.texto()).split("Escribe aquí").length - 1, 2);
    }),
    probar("un divisor pulsado se marca, sin la barra de formato encima", "", async ({ pagina, marco, hoja, foto }) => {
      await hoja.getByText("Escribe aquí").waitFor();
      await pagina.evaluate(() => (nucleo.poner("raya", "Antes.\n\n---\n\nDespués.\n"), nucleo.abrir("raya", "raya.md")));
      await hoja.getByText("Antes.").dblclick();
      await marco.getByRole("button", { name: "Negrita" }).waitFor();
      const raya = hoja.locator(".node-horizontalRule");
      await raya.click();
      await marco.getByRole("button", { name: "Negrita" }).waitFor({ state: "detached" });
      assert.equal(await raya.evaluate((e) => getComputedStyle(e).outlineStyle), "solid");
      await foto("divisor");
      await pagina.keyboard.press("Delete");
      await pagina.evaluate(() => nucleo.cerrar());
      assert.equal(await pagina.evaluate(() => nucleo.texto("raya")), "Antes.\n\nDespués.\n");
    }),
    probar("una nota de HTML no se borra al teclear tras pincharla, ni con Retroceso o Supr al lado", "", async ({ pagina, marco, hoja, foto }) => {
      const md = "Antes.\n\n<!-- nota -->\n\nDespués.\n";
      await hoja.getByText("Escribe aquí").waitFor();
      const queda = async (hacer, espera) => {
        await pagina.evaluate((md) => (nucleo.poner("nota", md), nucleo.abrir("nota", "nota.md")), md);
        await hoja.getByText("Después.").waitFor();
        await hacer();
        await pagina.evaluate(() => nucleo.cerrar());
        assert.equal(await pagina.evaluate(() => nucleo.texto("nota")), espera);
      };
      const teclas = async (...cuales) => { for (const t of cuales) await pagina.keyboard.press(t); };
      await queda(async () => {
        await hoja.locator("[data-html-comment]").click({ position: { x: 20, y: 6 } });
        await pagina.waitForTimeout(300);
        assert.equal(await marco.getByRole("button", { name: "Negrita" }).count(), 0);
        await foto("nota-html");
        await teclas("x");
      }, md.replace("Después", "xDespués"));
      await queda(async () => (await hoja.getByText("Después.").click(), await teclas("Home", "Backspace", "Control+Backspace")), md);
      await queda(async () => (await hoja.getByText("Antes.").click(), await teclas("End", "Delete", "Control+Delete")), md);
      // La línea vacía de al lado sí se va.
      await queda(async () => (await hoja.getByText("Después.").click({ clickCount: 3 }), await teclas("Backspace", "Backspace")), "Antes.\n\n<!-- nota -->\n");
      await queda(async () => (await hoja.getByText("Antes.").click({ clickCount: 3 }), await teclas("Backspace", "Delete")), "<!-- nota -->\n\nDespués.\n");
    }),
    probar("Retroceso al principio de un desplegable o una nota lo deshace entero, y Ctrl+Z lo devuelve abierto", "", async ({ pagina, hoja }) => {
      await hoja.getByText("Escribe aquí").waitFor();
      const abrir = (ref, md) => pagina.evaluate(([ref, md]) => (nucleo.poner(ref, md), nucleo.abrir(ref, `${ref}.md`)), [ref, md]);
      const queda = async (ref) => (await pagina.evaluate(() => nucleo.cerrar()), pagina.evaluate((r) => nucleo.texto(r), ref));
      const plegado = "Antes\n\n<details>\n<summary>Título</summary>\n\nUno\n\nDos\n\n</details>\n\nFin\n";
      await abrir("plegado", plegado);
      await hoja.getByText("Título").click();
      await pagina.keyboard.press("Home");
      await pagina.keyboard.press("Backspace");
      await pagina.keyboard.type("x");
      assert.equal(await queda("plegado"), "Antes\n\nxTítulo\n\nUno\n\nDos\n\nFin\n");
      await pagina.keyboard.press("Control+z");
      await pagina.keyboard.press("Control+z");
      await hoja.getByText("Dos").waitFor();
      assert.equal(await queda("plegado"), plegado);
      await abrir("nota", "> [!NOTE]\n> Una\n>\n> Otra\n");
      await hoja.getByText("Una").click();
      // Al recibir el foco, el editor recoloca el cursor un momento después.
      await pagina.waitForTimeout(500);
      await pagina.keyboard.press("Home");
      await pagina.keyboard.press("Backspace");
      assert.equal(await queda("nota"), "Una\n\nOtra\n");
    }),
    probar("lo pegado de Word entra con sus listas", "", async (p) => {
      await escribir(p, "");
      await p.pagina.keyboard.press("Enter");
      const uno = (texto) => `<p class=MsoListParagraph style='mso-list:l0 level1 lfo1'><span style='mso-list:Ignore'>·&nbsp;&nbsp;</span>${texto}</p>`;
      await p.hoja.evaluate((e, html) => {
        const datos = new DataTransfer();
        datos.setData("text/html", html);
        e.dispatchEvent(new ClipboardEvent("paste", { clipboardData: datos, bubbles: true, cancelable: true }));
      }, uno("Pan") + uno("Vino"));
      await p.pagina.evaluate(() => nucleo.cerrar());
      assert.match(await p.texto(), /\n[*-] Pan\n[*-] Vino\n/);
    }),
    probar("una foto pegada o soltada: dice que aquí todavía no se puede", "", async ({ pagina, marco, hoja, texto, foto }) => {
      await hoja.getByText("Escribe aquí").click();
      const aviso = marco.getByText("Aquí todavía no se pueden poner fotos ni otros archivos.");
      for (const tipo of ["paste", "drop"]) {
        await hoja.evaluate((e, tipo) => {
          const datos = new DataTransfer();
          datos.items.add(new File(["…"], "plato.jpg", { type: "image/jpeg" }));
          const caja = e.getBoundingClientRect();
          const donde = { bubbles: true, cancelable: true, clientX: caja.left + 200, clientY: caja.bottom + 60 };
          if (tipo === "paste") e.dispatchEvent(new ClipboardEvent(tipo, { clipboardData: datos, ...donde }));
          // Debajo del texto, donde la hoja sigue en blanco.
          else document.elementFromPoint(donde.clientX, donde.clientY).dispatchEvent(new DragEvent(tipo, { dataTransfer: datos, ...donde }));
        }, tipo);
        await aviso.waitFor();
        await foto("foto-no-entra");
        await aviso.waitFor({ state: "detached" });
      }
      await pagina.evaluate(() => nucleo.cerrar());
      assert.equal(await texto(), EJEMPLO);
    }),
    probar("arrastrar un bloque por su asa", "", async ({ pagina, marco, hoja, texto, foto }) => {
      const opacidades = () => hoja.evaluate((e) => {
        const raiz = e.closest(".ProseMirror") ?? e.querySelector(".ProseMirror");
        return [...raiz.children].map((n) => [n.textContent.includes("Escribe aquí"), Number(getComputedStyle(n).opacity)]);
      });
      await hoja.getByText("Escribe aquí").hover();
      const titulo = await hoja.getByRole("heading").boundingBox();
      const coger = async () => {
        await pagina.waitForTimeout(350); // el asa sale al cabo de un momento
        const asa = await marco.getByRole("button", { name: "Arrastrar o mover bloque" }).boundingBox();
        await pagina.mouse.move(asa.x + asa.width / 2, asa.y + asa.height / 2);
        await pagina.waitForTimeout(150); // y se recoloca en el siguiente fotograma
        await pagina.mouse.down();
      };
      await coger();
      await pagina.mouse.move(titulo.x + 40, titulo.y + 20, { steps: 10 });
      await pagina.waitForTimeout(100);
      await pagina.mouse.move(titulo.x + 40, titulo.y + 4, { steps: 5 });
      await pagina.waitForTimeout(350);
      const durante = await opacidades();
      assert.ok(durante.length > 1 && durante.every(([suyo, o]) => (suyo ? o === 1 : o < 0.5)), JSON.stringify(durante));
      await foto("arrastrando");
      await pagina.mouse.up();
      await pagina.waitForTimeout(350);
      assert.ok((await opacidades()).every(([, o]) => o === 1), "al soltar, todo como antes");
      await hoja.locator("p:first-child", { hasText: "Escribe aquí" }).waitFor();
      // Queda el cursor en lo movido, no elegido: se sigue escribiendo.
      assert.equal(await marco.getByRole("button", { name: "Negrita" }).count(), 0);
      await pagina.keyboard.type("Ya. ");
      // Una tabla se va entera, sin dejar otra vacía.
      await hoja.locator("td").first().hover();
      await coger();
      await pagina.mouse.move(titulo.x + 40, titulo.y + 20, { steps: 10 });
      await pagina.mouse.move(titulo.x + 40, titulo.y + 2, { steps: 5 });
      await pagina.waitForTimeout(100);
      await pagina.mouse.up();
      await pagina.waitForTimeout(350);
      assert.equal(await hoja.locator("table").count(), 1);
      await pagina.evaluate(() => nucleo.cerrar());
      const t = await texto();
      assert.ok(t.includes("Ya. Escribe aquí") && t.indexOf("Escribe aquí") < t.indexOf("# Documento"));
      assert.ok(t.indexOf("| 1") < t.indexOf("# Documento") && t.split("| 1").length === 2, t);
    }),
    probar("bloques de código: editar uno cambia solo su línea, y se ponen con «/»", "", async ({ pagina, hoja, marco, texto, foto }) => {
      const md = "Antes\n\n```js\nconst a = 1;\n\n\n  b();\n```\n\n* uno\n";
      await hoja.getByText("Escribe aquí").waitFor();
      await pagina.evaluate((md) => (nucleo.poner("codigo", md), nucleo.abrir("codigo", "codigo.md")), md);
      await hoja.locator("pre").click({ position: { x: 60, y: 22 } });
      await pagina.keyboard.press("End");
      await pagina.keyboard.type(" // sí");
      await pagina.keyboard.press("Shift+Home");
      await pagina.waitForTimeout(200);
      assert.equal(await marco.getByRole("button", { name: "Negrita" }).count(), 0);
      await pagina.evaluate(() => nucleo.cerrar());
      assert.equal(await pagina.evaluate(() => nucleo.texto("codigo")), md.replace("const a = 1;", "const a = 1; // sí"));
      await hoja.getByText("Antes").click();
      await pagina.keyboard.press("End");
      await pagina.keyboard.press("Enter");
      await pagina.keyboard.type("/código");
      await marco.getByText("Bloque de código").waitFor();
      await pagina.keyboard.press("Enter");
      await pagina.keyboard.type("x * y");
      await foto("codigo");
      await pagina.evaluate(() => nucleo.cerrar());
      assert.ok((await pagina.evaluate(() => nucleo.texto("codigo"))).startsWith("Antes\n\n```\nx * y\n```\n\n```js\n"));
    }),
    probar("cerrar con cambios los guarda", "", async (p) => {
      await escribir(p, " Fin.");
      await p.pagina.evaluate(() => nucleo.cerrar());
      assert.equal(await p.texto(), editado(" Fin."));
    }),
    probar("cambio desde fuera sin nada propio: recarga", "", async ({ pagina, hoja }) => {
      await hoja.getByText("Escribe aquí").waitFor();
      await pagina.evaluate(() => nucleo.cambiarFuera("ref-opaca", "Desde fuera\n"));
      await hoja.getByText("Desde fuera").waitFor();
    }),
    probar("conflicto: no pisa, no deja cerrar y se queda con lo suyo", "", async (p) => {
      await p.hoja.getByText("Escribe aquí").waitFor();
      await p.pagina.evaluate(() => nucleo.cambiarFuera("ref-opaca", "Desde fuera\n", { avisar: false }));
      await escribir(p, " Mío.");
      await p.pagina.keyboard.press("Control+s");
      await p.marco.getByRole("alert").waitFor();
      await p.foto("conflicto");
      assert.equal(await p.texto(), "Desde fuera\n");
      assert.equal(await p.pagina.evaluate(() => nucleo.cerrar().catch((e) => e.codigo)), "conflicto");
      await p.marco.getByRole("button", { name: "Quedarme con la mía" }).click();
      await hasta(p.pagina, editado(" Mío."));
      await p.marco.getByRole("alert").waitFor({ state: "detached" });
    }),
    probar("conflicto: cargar la otra", "", async (p) => {
      await escribir(p, " Mío.");
      await p.pagina.evaluate(() => nucleo.cambiarFuera("ref-opaca", "Desde fuera\n"));
      await p.marco.getByRole("button", { name: "Cargar la otra versión" }).click();
      await p.hoja.getByText("Desde fuera").waitFor();
      assert.equal(await p.texto(), "Desde fuera\n");
    }),
    probar("el «+» va entre el asa y el texto, y abre el menú en su línea", "", async ({ pagina, marco, hoja, texto, foto }) => {
      const mas = marco.getByRole("button", { name: "Insertar bloque" });
      const asa = marco.getByRole("button", { name: "Arrastrar o mover bloque" });
      const parrafo = hoja.getByText("Escribe aquí");
      await parrafo.click();
      await pagina.waitForTimeout(150);
      const [a, m, p] = await Promise.all([asa, mas, parrafo].map((x) => x.boundingBox()));
      assert.ok(a.x + a.width <= m.x + 1 && m.x + m.width <= p.x, JSON.stringify({ a, m, p }));
      assert.ok(Math.abs(a.y - m.y) <= 1, "a la misma altura");
      assert.equal(await mas.count(), 1);
      // Cancelar no deja rastro.
      await mas.click();
      await marco.getByText("Encabezado 2").waitFor();
      await foto("mas");
      await pagina.keyboard.type("zzz");
      await pagina.keyboard.press("Escape");
      await pagina.evaluate(() => nucleo.cerrar());
      assert.equal(await texto(), EJEMPLO);
      // Intro: el asa y el «+» pasan a la línea nueva, con el ratón quieto en otra.
      await parrafo.click();
      await pagina.keyboard.press("End");
      await pagina.keyboard.press("Enter");
      await pagina.waitForTimeout(500);
      const nueva = await mas.boundingBox();
      assert.ok(nueva.y > m.y + 15, `no baja: ${m.y} → ${nueva.y}`);
      await foto("linea-nueva");
      await mas.click();
      await marco.getByText("Encabezado 2").click();
      await pagina.keyboard.type("Nuevo");
      await pagina.evaluate(() => nucleo.cerrar());
      assert.equal(await texto(), editado("\n\n## Nuevo"));
    }),
    probar("el asa y el «+» solo se ven cuando hacen falta", "", async ({ pagina, marco, hoja }) => {
      const mas = marco.getByRole("button", { name: "Insertar bloque" });
      // Se mira dentro de la página: se ven un segundo, y preguntando desde fuera se puede pasar.
      const llega = async (a, que) => assert.ok(await mas.evaluate((mas, a) => new Promise((listo) => {
        const fin = performance.now() + 4000;
        const opacidad = (e) => { let o = 1; for (let n = e; n; n = n.parentElement) o *= getComputedStyle(n).opacity; return o; };
        const mirar = () => {
          const asa = document.querySelector('[aria-label="Arrastrar o mover bloque"]');
          if (opacidad(mas) === a && opacidad(asa) === a) listo(true);
          else if (performance.now() > fin) listo(false);
          else requestAnimationFrame(mirar);
        };
        mirar();
      }), a), que);
      const parrafo = await hoja.getByText("Escribe aquí").boundingBox();
      assert.equal(await mas.count(), 0, "al abrir no están");
      // De paso no salen: lo que tardan, con el reloj de la página. Primero se pone a mirar, y luego se mueve el ratón.
      const reloj = await pagina.frames()[1].evaluateHandle(() => ({ espera: new Promise((listo) => {
        addEventListener("pointermove", () => {
          const desde = performance.now();
          const mirar = () => {
            const boton = document.querySelector('[aria-label="Insertar bloque"]');
            if (boton && Number(getComputedStyle(boton).opacity) > 0) listo(performance.now() - desde);
            else requestAnimationFrame(mirar);
          };
          mirar();
        }, { once: true });
      }) }));
      await pagina.mouse.move(parrafo.x + 100, parrafo.y + 8);
      const espera = await reloj.evaluate((r) => r.espera);
      assert.ok(espera >= 190, `sale a los ${espera} ms`);
      // Otro toque al ratón con la página ya mirando: el rato que se ven empieza de nuevo.
      await Promise.all([llega(1, "al quedarse"), pagina.mouse.move(parrafo.x + 101, parrafo.y + 8)]);
      // A otro bloque: se va del viejo antes de salir en el nuevo.
      const antes = await mas.boundingBox();
      const titulo = await hoja.getByRole("heading").boundingBox();
      const cambio = await mas.evaluateHandle((e) => ({ salto: new Promise((listo) => {
        // Lo que se veía justo antes y justo después de cambiar de sitio.
        let y = e.getBoundingClientRect().top, o = 1;
        const mirar = () => {
          const [ahora, suya] = [e.getBoundingClientRect().top, Number(getComputedStyle(e).opacity)];
          if (ahora !== y) return listo([o, suya]);
          o = suya;
          requestAnimationFrame(mirar);
        };
        mirar();
      }) }));
      await pagina.mouse.move(titulo.x + 60, titulo.y + 10);
      const salto = await cambio.evaluate((c) => c.salto);
      assert.ok(salto.every((o) => o < 0.5), `salta a la vista: ${salto}`);
      await Promise.all([llega(1, "en el otro bloque"), pagina.mouse.move(titulo.x + 61, titulo.y + 10)]);
      assert.ok((await mas.boundingBox()).y < antes.y);
      await pagina.mouse.move(parrafo.x + 100, parrafo.y + 8);
      await pagina.waitForTimeout(500);
      await llega(0, "al parar");
      const caja = await mas.boundingBox();
      await pagina.mouse.move(caja.x + 10, caja.y + 10, { steps: 3 });
      await llega(1, "al ponerse encima");
      await pagina.waitForTimeout(2000);
      await llega(1, "encima no se va");
      await pagina.mouse.click(parrafo.x + 100, parrafo.y + 8);
      await pagina.keyboard.press("End");
      await pagina.keyboard.type("x");
      await llega(0, "al escribir");
      await Promise.all([llega(1, "en una línea nueva"), pagina.keyboard.press("Enter")]);
      await llega(0, "y al rato, no");
    }),
    probar("tras un cuelgue se recupera lo que no se guardó", "", async (p) => {
      await p.hoja.getByText("Escribe aquí").waitFor();
      await p.pagina.evaluate(() => (nucleo.falloAlGuardar = "disco_lleno"));
      await escribir(p, " Casi perdido.");
      await p.marco.getByRole("button", { name: "Reintentar" }).waitFor();
      await p.foto("error-al-guardar");
      await p.pagina.waitForFunction(() => nucleo.borradores.size === 1);
      await p.pagina.evaluate(() => colgar());
      await p.marco.getByText("Hemos recuperado").waitFor();
      await p.hoja.getByText("Casi perdido.").waitFor();
      await p.foto("recuperado");
      await hasta(p.pagina, editado(" Casi perdido."));
      assert.equal(await p.pagina.evaluate(() => nucleo.borradores.size), 0);
      await p.marco.getByRole("button", { name: "Entendido" }).click();
      assert.equal(await p.marco.getByText("Hemos recuperado").count(), 0);
    }),
    probar("si el fichero desaparece, se guarda una copia y se sigue en ella", "", async (p) => {
      await p.hoja.getByText("Escribe aquí").waitFor();
      await p.pagina.evaluate(() => nucleo.ficheros.delete("ref-opaca"));
      await escribir(p, " A salvo.");
      await p.marco.getByRole("button", { name: "Guardar una copia…" }).click();
      await p.marco.getByText("Guardado", { exact: true }).waitFor();
      await escribir(p, " Y sigo.");
      await p.pagina.evaluate(() => nucleo.cerrar());
      assert.equal(await p.pagina.evaluate(() => nucleo.texto("ref-copia")), editado(" A salvo. Y sigo."));
    }),
    probar("Ctrl+clic en un enlace lo abre fuera, y uno que no se puede lo dice", "", async ({ pagina, marco, hoja }) => {
      await hoja.getByText("Escribe aquí").waitFor();
      await pagina.evaluate(() => (nucleo.poner("e", "Ve a [mi web](https://x.test/a) o [escribe](mailto:a@x.test), o mira [la otra](otra.md) ya.\n"), nucleo.abrir("e", "e.md")));
      const pedidos = () => pagina.evaluate(() => nucleo.pidio("enlaces.abrir").map((p) => p.datos.url));
      await hoja.getByText("mi web").click();
      assert.deepEqual(await pedidos(), []);
      await hoja.getByText("mi web").click({ modifiers: ["Control"] });
      await pagina.waitForFunction(() => nucleo.pidio("enlaces.abrir").length === 1);
      // El párrafo no queda elegido.
      assert.equal(await marco.getByRole("button", { name: "Negrita" }).count(), 0);
      await hoja.getByText("escribe").click({ modifiers: ["Control"] });
      await hoja.getByText("la otra").click({ modifiers: ["Control"] });
      await marco.getByText("No se pudo abrir ese enlace").waitFor();
      assert.deepEqual(await pedidos(), ["https://x.test/a", "mailto:a@x.test", "otra.md"]);
    }),
    probar("poner un enlace: se escribe sin pinchar en la caja, y luego enseña el que hay", "", async ({ pagina, marco, hoja, texto }) => {
      await hoja.getByText("Escribe aquí").dblclick({ position: { x: 5, y: 10 } });
      await marco.getByRole("button", { name: "Enlace" }).click();
      await pagina.keyboard.type("ejemplo.com");
      await pagina.keyboard.press("Enter");
      await hoja.getByRole("link", { name: "Escribe", exact: true }).waitFor();
      await marco.getByRole("button", { name: "Enlace" }).click();
      assert.equal(await marco.getByRole("dialog").getByRole("textbox").inputValue(), "https://ejemplo.com");
      await pagina.keyboard.type("otro.com");
      await pagina.keyboard.press("Enter");
      await marco.getByRole("dialog").waitFor({ state: "detached" });
      // De vuelta en el texto.
      await pagina.keyboard.press("End");
      await pagina.keyboard.type("!");
      await pagina.evaluate(() => nucleo.cerrar());
      assert.match(await texto(), /\[Escribe\]\(https:\/\/otro\.com\) aquí.*!/);
    }),
    probar("títulos con el teclado español, sin pisar lo que escribe AltGr", "", async ({ pagina, hoja, marco }) => {
      const cdp = await pagina.context().newCDPSession(pagina);
      const pulsar = async (numero, key, modifiers, text) => {
        const tecla = { code: `Digit${numero}`, windowsVirtualKeyCode: 48 + numero, key, modifiers };
        await cdp.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", text, ...tecla });
        await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", ...tecla });
      };
      const [alt, ctrl, mayus] = [1, 2, 8];
      await hoja.getByText("Escribe aquí").click();
      const bloque = () => hoja.evaluate((e) => e.editor.state.selection.$from.parent).then((n) => n.attrs?.level ?? 0);
      for (const [numero, key] of [[1, "!"], [2, '"'], [3, "·"], [0, "="]]) {
        await pulsar(numero, key, ctrl + mayus);
        assert.equal(await bloque(), numero, `Ctrl+Mayús+${numero}`);
      }
      assert.equal(await hoja.evaluate((e) => e.closest("[style*=zoom]")?.style.zoom ?? ""), "", "Ctrl+Mayús+0 no agranda");
      await pagina.keyboard.press("End");
      for (const [numero, key] of [[1, "|"], [2, "@"], [3, "#"]]) await pulsar(numero, key, ctrl + alt, key);
      await marco.getByText("|@#").waitFor();
      assert.equal(await bloque(), 0);
    }),
    probar("tablas: añadir, alinear y quitar filas y columnas", "", async ({ pagina, marco, hoja, texto, foto }) => {
      const boton = (name) => marco.getByRole("button", { name, exact: true });
      const elegir = async (menu, opcion, papel = "menuitem") => {
        await boton(menu).click();
        await marco.getByRole(papel, { name: opcion, exact: true }).click();
      };
      const tabla = async () => {
        await pagina.evaluate(() => nucleo.cerrar());
        return (await texto()).split("\n").filter((l) => l.startsWith("|")).map((l) => l.replace(/ /g, "").replace(/-+/g, "-"));
      };
      await hoja.getByRole("cell", { name: "1", exact: true }).hover();
      await boton("Añadir fila").click();
      await pagina.keyboard.type("x");
      await boton("Añadir columna").click();
      assert.deepEqual(await tabla(), ["|a|b||", "|-|-|-|", "|1|2||", "|x|||"]);
      await hoja.getByRole("cell", { name: "2", exact: true }).hover();
      await pagina.waitForTimeout(100);
      await foto("tabla");
      // Sin tapar el párrafo de debajo.
      const mas = await boton("Añadir fila").boundingBox();
      const debajo = (await hoja.locator("> p").last().boundingBox()).y;
      assert.ok(mas.y + mas.height <= debajo, `el «+» acaba en ${mas.y + mas.height} y el texto empieza en ${debajo}`);
      await elegir("Opciones de la columna", "Centrar", "menuitemcheckbox");
      assert.deepEqual((await tabla())[1], "|-|:-:|-|");
      await hoja.getByRole("cell", { name: "2", exact: true }).hover();
      await pagina.waitForTimeout(100);
      await boton("Opciones de la columna").click();
      await marco.getByRole("menuitemcheckbox", { name: "Centrar", checked: true }).waitFor();
      await foto("menu-de-columna");
      await pagina.keyboard.press("Escape");
      // Al arrastrar por varias casillas se ve cuáles están elegidas.
      const fondo = (name) => hoja.getByRole("cell", { name, exact: true }).evaluate((e) => getComputedStyle(e).backgroundColor);
      const sinElegir = await fondo("x");
      await hoja.getByRole("cell", { name: "1", exact: true }).hover();
      await pagina.mouse.down();
      await hoja.getByRole("cell", { name: "2", exact: true }).hover();
      await pagina.mouse.up();
      assert.notEqual(await fondo("1"), sinElegir);
      assert.equal(await fondo("1"), await fondo("2"));
      assert.equal(await fondo("x"), sinElegir);
      await foto("casillas");
      await hoja.getByRole("cell", { name: "1", exact: true }).click();
      await hoja.getByRole("cell", { name: "x", exact: true }).hover();
      await pagina.waitForTimeout(100);
      await elegir("Opciones de la fila", "Eliminar fila");
      await hoja.getByRole("cell", { name: "1", exact: true }).hover();
      await pagina.waitForTimeout(100);
      await elegir("Opciones de la columna", "Eliminar columna");
      assert.deepEqual(await tabla(), ["|b||", "|:-:|-|", "|2||"]);
      await hoja.getByRole("columnheader", { name: "b" }).hover();
      await pagina.waitForTimeout(100);
      await boton("Opciones de la fila").click();
      assert.equal(await marco.getByRole("menuitem", { name: "Insertar fila encima" }).getAttribute("aria-disabled"), "true");
      await foto("menu-de-fila");
      await marco.getByRole("menuitem", { name: "Eliminar tabla" }).click();
      assert.deepEqual(await tabla(), []);
    }),
    probar("tabla ancha: su barra se coge, y no se añade una fila", "", async ({ pagina, hoja, foto }) => {
      await hoja.getByText("Escribe aquí").waitFor();
      const fila = (x) => `|${Array.from({ length: 18 }, (_, i) => ` ${x}${i} `).join("|")}|\n`;
      await pagina.evaluate((md) => (nucleo.poner("ancha", md), nucleo.abrir("ancha", "ancha.md")), `${fila("Columna ")}${fila("---").replace(/---\d+/g, "---")}${fila("a")}${fila("b")}\nFin\n`);
      const casilla = hoja.getByRole("cell", { name: "a1", exact: true });
      await casilla.hover();
      const marcoDeLaTabla = hoja.locator("table").locator("..");
      const m = await marcoDeLaTabla.evaluate((e) => ({ barra: e.offsetHeight - e.clientHeight, sobra: e.scrollWidth - e.clientWidth }));
      assert.ok(m.barra > 5 && m.sobra > 100, JSON.stringify(m));
      const caja = await marcoDeLaTabla.boundingBox();
      await pagina.waitForTimeout(100);
      await foto("tabla-ancha");
      const y = caja.y + caja.height - m.barra / 2;
      await pagina.mouse.move(caja.x + 60, y, { steps: 5 });
      await pagina.mouse.down();
      await pagina.mouse.move(caja.x + 260, y, { steps: 5 });
      await pagina.mouse.up();
      assert.ok((await marcoDeLaTabla.evaluate((e) => e.scrollLeft)) > 50, "la tabla no se ha movido");
      assert.equal(await hoja.getByRole("row").count(), 3);
    }),
    probar("buscar y reemplazar", "", async ({ pagina, marco, hoja, texto, foto }) => {
      await hoja.getByText("Escribe aquí").waitFor();
      // Sin haber pinchado en el texto también busca aquí.
      await marco.getByText("Guardado", { exact: true }).click();
      await pagina.keyboard.press("Control+f");
      const buscar = marco.getByRole("textbox", { name: "Buscar" });
      await buscar.fill("DO");
      const cuenta = marco.getByRole("search").getByRole("status");
      const dice = async (t) => { for (let i = 0; (await cuenta.textContent()) !== t; i++) { assert.ok(i < 50, `${await cuenta.textContent()} y no ${t}`); await pagina.waitForTimeout(20); } };
      await dice("1 de 2");
      await foto("buscar");
      await marco.getByText("Guardado", { exact: true }).waitFor();
      assert.equal(await pagina.evaluate(() => nucleo.pidio("documento.sucio").length), 0);
      await buscar.press("Enter");
      await dice("2 de 2");
      await buscar.press("Enter");
      await dice("1 de 2");
      assert.equal(await buscar.evaluate((e) => e === document.activeElement), true);
      await marco.getByRole("textbox", { name: "Reemplazar por" }).fill("tro");
      await marco.getByRole("button", { name: "Todos" }).click();
      await dice("Nada");
      // Ctrl+Z devuelve el texto, no vacía la caja.
      await pagina.keyboard.press("Control+z");
      await dice("1 de 2");
      await pagina.keyboard.press("Control+y");
      await dice("Nada");
      assert.equal(await marco.getByRole("textbox", { name: "Reemplazar por" }).inputValue(), "tro");
      await pagina.keyboard.press("Escape");
      assert.equal(await marco.getByRole("search").count(), 0);
      await pagina.evaluate(() => nucleo.cerrar());
      assert.equal(await texto(), EJEMPLO.replace("Documento", "trocumento").replace("* dos", "* tros"));
      // Intro sin nada que reemplazar no es un reemplazo: Ctrl+Z sigue siendo de la caja.
      await hoja.getByText("trocumento").click();
      await pagina.keyboard.press("Control+f");
      await buscar.fill("nada de esto");
      await marco.getByRole("textbox", { name: "Reemplazar por" }).press("Enter");
      await pagina.keyboard.press("Control+z");
      await pagina.keyboard.press("Escape");
      await hoja.getByText("trocumento").waitFor();
      // Y se deshace de una vez.
      await pagina.keyboard.press("Control+z");
      await pagina.evaluate(() => nucleo.cerrar());
      assert.equal(await texto(), EJEMPLO);
    }),
    probar("buscar enseña lo encontrado: fuera del buscador, en un párrafo enorme y en un desplegable", "", async ({ pagina, marco, hoja, foto }) => {
      await hoja.getByText("Escribe aquí").waitFor();
      const relleno = "Relleno para llegar. ".repeat(8).trim();
      await pagina.evaluate((md) => (nucleo.poner("largo", md), nucleo.abrir("largo", "largo.md")), [
        ...Array(30).fill(relleno), `${relleno.slice(0, 95)} camarón`, ...Array(30).fill(relleno), `${relleno.repeat(40)} percebe ${relleno.repeat(40)}`,
        "<details>\n<summary>Fuera</summary>\n\n<details>\n<summary>Dentro</summary>\n\nUna nécora.\n\n</details>\n\n</details>",
      ].join("\n\n") + "\n");
      await hoja.getByText("Relleno").first().click();
      await pagina.keyboard.press("Control+f");
      const buscador = marco.getByRole("search");
      const alto = pagina.viewportSize().height;
      // «camarón», volviendo desde abajo, que es cuando queda arriba del todo.
      for (const palabra of ["percebe", "camarón", "nécora"]) {
        await marco.getByRole("textbox", { name: "Buscar" }).fill(palabra);
        await buscador.getByRole("status").getByText("1 de 1").waitFor();
        await pagina.waitForTimeout(300);
        const caja = await hoja.locator(".bg-warning\\/60").boundingBox();
        const barra = await buscador.boundingBox();
        assert.ok(caja && caja.y >= barra.y + barra.height && caja.y + caja.height <= alto, `«${palabra}» no se ve: ${JSON.stringify({ caja, barra, alto })}`);
        await foto(`buscar-${palabra}`);
      }
    }),
    probar("índice: va al título y marca dónde se está", "", async ({ pagina, marco, hoja, foto }) => {
      await hoja.getByText("Escribe aquí").waitFor();
      assert.equal(await marco.getByRole("navigation", { name: "Índice" }).count(), 0, "con un título no sale");
      await pagina.evaluate(() => {
        nucleo.poner("largo", Array.from({ length: 12 }, (_, i) => `${i % 3 ? "##" : "#"} Título ${i + 1}\n\n${"Relleno. ".repeat(180)}\n`).join("\n"));
        return nucleo.abrir("largo", "largo.md");
      });
      const indice = marco.getByRole("navigation", { name: "Índice" });
      await indice.hover();
      await pagina.waitForTimeout(300);
      await foto("indice");
      await indice.getByRole("button", { name: "Título 8" }).click();
      await indice.locator('[aria-current="location"]', { hasText: "Título 8" }).waitFor();
      await pagina.waitForTimeout(600);
      const y = (await hoja.getByRole("heading", { name: "Título 8" }).boundingBox()).y;
      assert.ok(y > 20 && y < 120, `queda en ${y}`);
      // Al quitar el ratón se pliega; con el teclado se abre.
      await pagina.mouse.move(300, 400);
      const opacidad = () => indice.getByRole("list").evaluate((e) => getComputedStyle(e).opacity);
      await pagina.waitForTimeout(400);
      assert.equal(await opacidad(), "0");
      const octavo = indice.getByRole("button", { name: "Título 8" });
      for (let i = 0; i < 30 && !(await octavo.evaluate((e) => e === document.activeElement)); i++) await pagina.keyboard.press("Tab");
      await pagina.waitForTimeout(400);
      assert.equal(await opacidad(), "1");
      await pagina.keyboard.press("Enter");
      await pagina.waitForTimeout(400);
      assert.equal(await opacidad(), "0");
      assert.equal(await pagina.evaluate(() => nucleo.pidio("documento.guardar").length), 0);
      // Y se escribe ahí.
      await pagina.keyboard.type("Nuevo ");
      await hoja.getByRole("heading", { name: "Nuevo Título 8" }).waitFor();
    }),
    probar("código con colores, y se elige el lenguaje", "", async ({ pagina, marco, hoja, foto }) => {
      await hoja.getByText("Escribe aquí").waitFor();
      const md = "Antes\n\n```\n// saluda\nconst a = \"hola\";\nfunction b(n) { return n + 42; }\n```\n";
      await pagina.evaluate((md) => (nucleo.poner("codigo", md), nucleo.abrir("codigo", "codigo.md")), md);
      await hoja.locator("pre").click({ position: { x: 60, y: 22 } });
      assert.equal(await hoja.locator("pre span[class*=text-]").count(), 0);
      await marco.getByRole("button", { name: "Lenguaje del código" }).click();
      await marco.getByRole("menuitem", { name: "JavaScript" }).click();
      await hoja.locator("pre span.text-info", { hasText: "const" }).waitFor();
      await foto("codigo-colores");
      await pagina.evaluate(() => nucleo.cerrar());
      assert.equal(await pagina.evaluate(() => nucleo.texto("codigo")), md.replace("```\n//", "```js\n//"));
      await pagina.evaluate(() => nucleo.avisar("alCambiarPreferencias", { tema: "oscuro", idioma: "es" }));
      await pagina.waitForTimeout(200);
      await foto("codigo-oscuro");
    }),
    probar("uno largo dice «Abriendo…» hasta que se ve", "?largo", async ({ pagina, hoja }) => {
      await hoja.getByText("Una línea").first().waitFor({ timeout: 60000 });
      const visto = await pagina.frames()[1].evaluate(() => visto);
      assert.ok(visto.some(([dice]) => dice), "no se llegó a ver");
      assert.ok(visto.every(([dice, hay]) => dice || hay), "hubo un rato en blanco");
    }),
    probar("si el disco no contesta al guardar, lo dice, y se quita al guardarse", "", async (p) => {
      await escribir(p, " Lento.");
      await p.pagina.evaluate(() => (nucleo.retardo = 11500));
      const aviso = p.marco.getByText("no contesta. Tu texto sigue aquí");
      await aviso.waitFor({ timeout: 30000 });
      await p.foto("tarda");
      await aviso.waitFor({ state: "detached" });
      await hasta(p.pagina, editado(" Lento."));
    }),
    probar("lleva el manifiesto y el icono", "?sinabrir", async () => {
      assert.ok(manifiesto.nombre);
      assert.match(await readFile(join(dist, "icono.svg"), "utf8"), /^<svg /);
    }),
    probar("tema e idioma cambian en vivo", "", async ({ pagina, marco, hoja }) => {
      await hoja.getByText("Escribe aquí").click();
      await pagina.evaluate(() => nucleo.avisar("alCambiarPreferencias", { tema: "oscuro", idioma: "fr" }));
      await marco.getByText("Saved", { exact: true }).waitFor();
      await marco.getByRole("button", { name: "Insert block" }).waitFor();
      assert.equal(await pagina.frames()[1].evaluate(() => document.documentElement.className), "dark");
      // También la guía de uno vacío que ya estaba abierto.
      await pagina.evaluate(() => (nucleo.poner("vacio", ""), nucleo.abrir("vacio", "vacio.md")));
      const guia = hoja.locator("[data-placeholder]");
      const dice = async (t) => { await guia.and(marco.locator(`[data-placeholder^="${t}"]`)).waitFor(); assert.match(await hoja.getAttribute("aria-label"), new RegExp(`^${t}`)); };
      await dice("Write");
      await pagina.evaluate(() => nucleo.avisar("alCambiarPreferencias", { tema: "claro", idioma: "es" }));
      await dice("Escribe");
      assert.equal(await pagina.evaluate(() => nucleo.pidio("documento.sucio").length), 0);
    }),
    probar("la barra de depuración no va dentro del plugin", "", async ({ marco, hoja }) => {
      await hoja.getByText("Escribe aquí").waitFor();
      assert.equal(await marco.getByText("Depuración").count(), 0);
      for (const f of ["index.html", "plugin.js", "style.css"]) assert.ok(!/n[uú]cleo falso|depuraci[oó]n/i.test(await readFile(join(dist, f), "utf8")), f);
    }),
    probar("oscuro e inglés", "?tema=oscuro&idioma=en", async ({ pagina, marco, foto }) => {
      await marco.getByText("Saved", { exact: true }).waitFor();
      const [r] = await pagina.frames()[1].evaluate(() => {
        const c = document.createElement("canvas").getContext("2d");
        c.fillStyle = getComputedStyle(document.body).backgroundColor;
        c.fillRect(0, 0, 1, 1);
        return [...c.getImageData(0, 0, 1, 1).data];
      });
      assert.ok(r < 80, `el fondo no es oscuro (${r})`);
      await foto("oscuro");
    }),
    probar("con medios o sin ellos, igual: no los pide", "?capacidades=documento,medios", async ({ pagina, hoja }) => {
      await hoja.getByText("Escribe aquí").waitFor();
      assert.equal(await pagina.evaluate(() => nucleo.pedidos.filter((x) => x.metodo.startsWith("medios")).length), 0);
    }),
    probar("sin «documento» no arranca y lo dice", "?capacidades=medios&sinabrir", async ({ marco }) => {
      await marco.getByText("no puede abrir documentos").waitFor();
    }),
  ]);
  await navegador.close();
  console.log(resultados.join("\n"));
  delPlugin.close();
  deFuera.close();
}
