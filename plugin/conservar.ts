// Copia de `packages/interface/src/routes/documento/conservar.ts` del escritorio (polimake/desktop, develop, 22/12/2026).
// Al integrar el plugin, la de allí sobra: esto pasa a ser del plugin.
import { bareLinks } from "../src/lib/markdown";

/**
 * Editar un `.md` de la persona sin reescribírselo (#651).
 *
 * El editor lee Markdown y lo vuelve a escribir a su manera: alinea las tablas,
 * cambia las viñetas, escapa signos. En un fichero que quizá lleva años escrito
 * a mano, cambiar una palabra no puede cambiarlo entero. Aquí se compara lo que
 * el editor escribía al abrir con lo que escribe ahora, y lo que no se ha tocado
 * se queda con las letras del fichero.
 */

/** Las propiedades del principio (`---` … `---`), que el editor no entiende: se guardan como están. */
export function partirLasPropiedades(texto: string): { propiedades: string; resto: string } {
	const m = /^---[ \t]*\n(?:[\s\S]*?\n)?(?:---|\.\.\.)[ \t]*(?:\n+|$)/.exec(texto);
	// Una raya suelta al principio no son propiedades: tiene que haber alguna `clave:`.
	if (!m || !/^[\w"'][^\n]*:/m.test(m[0])) return { propiedades: "", resto: texto };
	return { propiedades: m[0], resto: texto.slice(m[0].length) };
}

/** Lo que dice un texto, sin su marcado: sus letras y sus cifras. */
function loQueDice(texto: string): string {
	// `[url](url)` y la dirección sola dicen lo mismo.
	return bareLinks(texto)
		.replace(/&#x([0-9a-f]{1,6});/gi, (_, n: string) => letra(parseInt(n, 16)))
		.replace(/&#(\d{1,7});/g, (_, n: string) => letra(parseInt(n, 10)))
		.replace(/&(?:amp|lt|gt|nbsp|quot|apos);/g, "")
		// El número de una lista lo pone el editor: «1. 1. 1.» pasa a «1. 2. 3.».
		.replace(/^[ \t>]*\d+[.)][ \t]/gm, "")
		.replace(/[^\p{L}\p{N}]+/gu, "");
}
const letra = (n: number) => (n <= 0x10ffff ? String.fromCodePoint(n) : "");

/** Los comentarios y las etiquetas de HTML que lleva: el editor los hace texto, con las mismas letras. */
function suHtml(texto: string): string {
	const etiquetas = texto.match(/<!--|<\/?[a-z][a-z0-9-]*(?=[\s/>])[^>\n]*>/gi) ?? [];
	return etiquetas.map((e) => /^<!--|^<\/?[a-z0-9-]+/i.exec(e)![0].toLowerCase()).join("");
}

/** Si el editor ha entendido todo el texto: lo que vuelve a escribir dice lo mismo. */
export function seConserva(original: string, delEditor: string): boolean {
	return loQueDice(original) === loQueDice(delEditor) && suHtml(original) === suHtml(delEditor);
}

type Bloques = { bloques: string[]; /** Lo que hay antes del bloque i; el último, lo que queda al final. */ huecos: string[] };

const ES_TITULO = /^#{1,6}(?: |$)/;
const ES_DE_LISTA = /^(?:[-*+]|\d{1,9}[.)])[ \t]/;

/**
 * Por párrafos, títulos y elementos de una lista (con lo que llevan dentro): lo
 * que separa una línea en blanco, o el principio de otro. Un bloque de código,
 * entero.
 */
function enBloques(texto: string): Bloques {
	const bloques: string[] = [];
	const huecos: string[] = [];
	let hueco = "";
	let bloque = "";
	// Se mira al empezarlo: mirar el bloque entero en cada línea, en uno de varios megas, tardaba minutos.
	let esTitulo = false;
	let valla: string | null = null;
	const cerrar = () => {
		// El salto que acaba el bloque es del hueco: así dos bloques iguales lo son también al final del fichero.
		bloques.push(bloque.replace(/\n$/, ""));
		hueco = bloque.endsWith("\n") ? "\n" : "";
		bloque = "";
	};
	for (const linea of texto.match(/[^\n]*\n|[^\n]+$/g) ?? []) {
		if (!valla && !linea.trim()) {
			if (bloque) cerrar();
			hueco += linea;
			continue;
		}
		if (!valla && bloque && (ES_TITULO.test(linea) || esTitulo || ES_DE_LISTA.test(linea))) cerrar();
		const marca = /^[ \t>]*(`{3,}|~{3,})/.exec(linea)?.[1];
		if (marca && !valla) valla = marca;
		else if (marca && valla && marca[0] === valla[0] && marca.length >= valla.length) valla = null;
		if (!bloque) {
			huecos.push(hueco);
			hueco = "";
			esTitulo = ES_TITULO.test(linea);
		}
		bloque += linea;
	}
	if (bloque) cerrar();
	huecos.push(hueco);
	return { bloques, huecos };
}

/** Lo más que se compara uno con otro: más allá, lo del medio se da por cambiado. */
const COMPARACIONES = 4_000_000;

/** Para cada uno de `b`, cuál de `a` es (o -1), en orden: la subsecuencia común más larga. */
function emparejar(a: readonly string[], b: readonly string[]): number[] {
	const pareja = new Array<number>(b.length).fill(-1);
	let desde = 0;
	while (desde < a.length && desde < b.length && a[desde] === b[desde]) {
		pareja[desde] = desde;
		desde++;
	}
	let finA = a.length;
	let finB = b.length;
	while (finA > desde && finB > desde && a[finA - 1] === b[finB - 1]) pareja[--finB] = --finA;
	const n = finA - desde;
	const m = finB - desde;
	if (!n || !m || n * m > COMPARACIONES) return pareja;
	const largo = new Uint32Array((n + 1) * (m + 1));
	const en = (i: number, j: number) => i * (m + 1) + j;
	for (let i = n - 1; i >= 0; i--) {
		for (let j = m - 1; j >= 0; j--) {
			largo[en(i, j)] = a[desde + i] === b[desde + j] ? largo[en(i + 1, j + 1)]! + 1 : Math.max(largo[en(i + 1, j)]!, largo[en(i, j + 1)]!);
		}
	}
	for (let i = 0, j = 0; i < n && j < m; ) {
		if (a[desde + i] === b[desde + j]) pareja[desde + j++] = desde + i++;
		else if (largo[en(i + 1, j)]! >= largo[en(i, j + 1)]!) i++;
		else j++;
	}
	return pareja;
}

function laVinetaMasUsada(texto: string): string {
	const cuantas = (v: string) => texto.split("\n").filter((l) => l.startsWith(`${v} `)).length;
	return ["-", "*", "+"].reduce((mejor, v) => (cuantas(v) > cuantas(mejor) ? v : mejor));
}

/**
 * Lo que se escribe en el fichero: `ahora` (lo que da el editor), con los
 * párrafos que no han cambiado desde `alAbrir` (lo que daba al abrirlo) tal
 * como están en `original`. Sin tocar nada, sale `original` letra por letra.
 */
export function conLoDelFichero(original: string, alAbrir: string, ahora: string): string {
	if (ahora === alAbrir) return original;
	const suyo = enBloques(original);
	const antes = enBloques(alAbrir);
	const nuevo = enBloques(ahora);
	const enElFichero = emparejar(suyo.bloques.map(loQueDice), antes.bloques.map(loQueDice));
	const deAntes = emparejar(antes.bloques, nuevo.bloques);
	const origen = deAntes.map((i) => (i < 0 ? -1 : enElFichero[i]!));
	// Una viñeta distinta en medio de una lista la partiría en tres.
	const vineta = laVinetaMasUsada(original);
	const aSuManera = (bloque: string) => bloque.replace(/^-(?=[ \t])/, vineta);
	let salida = "";
	nuevo.bloques.forEach((bloque, i) => {
		const de = origen[i]!;
		// Entre dos que ya iban seguidos, su hueco; el primero, con lo que hubiera delante.
		const seguidos = de >= 0 && (i === 0 ? de === 0 : de > 0 && origen[i - 1] === de - 1);
		salida += seguidos ? suyo.huecos[de]! : i === 0 ? "" : nuevo.huecos[i]!;
		salida += de >= 0 ? suyo.bloques[de]! : aSuManera(bloque);
	});
	const ultimo = origen.at(-1);
	return salida + (ultimo !== undefined && ultimo >= 0 && ultimo === suyo.bloques.length - 1 ? suyo.huecos.at(-1)! : nuevo.huecos.at(-1)!);
}
