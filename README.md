# @pm/docs

El editor de documentos de Polimake, sobre **Tiptap 3** (MIT). Lo consumen
**Studio** (`polimake/studio`) y el **escritorio** (`polimake/desktop`), cada uno
como submódulo en `packages/docs`, igual que el lienzo (`polimake/canvas`).
Lo que es del editor se cambia aquí y se empuja **antes** que la app que lo
consume, y luego se sube el puntero del submódulo.

Bloques: texto, encabezados 1–3, listas (viñetas, numerada, tareas),
desplegable, nota destacada, cita, bloque de código, divisor, tabla y bloques de Media (foto o
vídeo de la biblioteca). Menú «/», botón «+» junto a cada bloque, barra flotante de
formato con enlace, asa para arrastrar o mover bloques. Sin colaboración en
vivo (se quitó en studio#492).

## Entradas

| Import | Qué trae |
|---|---|
| `@pm/docs` | `BlockEditor` y todo lo demás |
| `@pm/docs/headless` | Formato y conversores, sin pintar: `markdownToDoc`, `docToMarkdown`, `htmlToDoc`, `buildMmMediaNode`, `DOC_SCHEMA_VERSION`, `EMPTY_DOC`, `docOf` |
| `@pm/docs/preview` | `DocPagePreview` (miniatura de la hoja, con su título y toda recta) sin arrastrar el editor |

Se publica en **fuente** (`src/*.ts`): la app lo transpila (`transpilePackages`
en Next, o Vite tal cual).

## Formato

Un documento es la lista de bloques de primer nivel de Tiptap (`doc.content`),
tal cual se guarda en `doc_json` de Studio con `schema_version = 2`
(`DOC_SCHEMA_VERSION`). El Markdown (`getMarkdown()` o `docToMarkdown`) es
la copia legible (`markdown_cache` en Studio, el `.md` en el escritorio).

## `BlockEditor`

```tsx
import { BlockEditor, markdownToDoc, type BlockEditorHandle } from "@pm/docs";

<BlockEditor
  initialValue={markdownToDoc(md)}          // o los bloques guardados
  onChange={() => marcarSinGuardar()}
  onEditorReady={(h: BlockEditorHandle) => (editor.current = h)} // getDoc(), getMarkdown(), focusStart(), openSearch()
  surface="page"                            // "column" (pestaña) | "page" (hoja)
  idioma="es"                               // textos del paquete: "es" | "en"
  media={null}                              // sin biblioteca: no hay bloques de foto ni vídeo
/>
```

- `initialValue` y los textos solo cuentan al nacer: para re-sembrar, re-montar con `key`.
- `readOnly`, `placeholder`, `className` y `header` (lo que va encima del texto, como el título).
- `onOpenLink(url)`: Ctrl/Cmd + clic en un enlace. Sin él, se abre en otra pestaña.
- **Zoom del documento**: con el editor montado, Ctrl/Cmd + rueda, pellizcar en el
  trackpad y Ctrl/Cmd + `+` `−` `0` agrandan solo la hoja (o el título y el texto
  en `column`), desde el centro, y no la página entera (`lib/zoom.ts`, del 50 % al 300 %).
- **Títulos**: Ctrl/Cmd + Mayús + `1` `2` `3`, y `0` para volver a párrafo. También
  con Ctrl + Alt, salvo en los teclados en que eso es AltGr y escribe otro signo.
- **Buscar y reemplazar**: Ctrl/Cmd + F con el foco en el editor, o `openSearch()`.
- **Índice**: a la derecha de la hoja, con dos títulos o más y sitio para él (880 px).
- **Tablas**: los mandos salen en la tabla que está bajo el puntero o el cursor. El
  encabezado es siempre la primera fila, que es lo que sabe guardar Markdown.
- **Código**: se colorea con `lowlight` si el bloque tiene lenguaje; solo pinta.

### `media` (opcional): la biblioteca del anfitrión

```ts
interface DocsMedia {
  renderPicker(p: { kind: "image" | "video"; title: string;
                    onPick(file: DocsMediaFile): void; onClose(): void }): ReactNode;
  usePaste?(p: { enabled: boolean; within: RefObject<HTMLElement | null>;
                 onNotice(n: string | null): void; onFiles(files: DocsMediaFile[]): void }): void; // hook
  upload?(photo: File): Promise<DocsMediaFile | string>; // una foto pegada o soltada; si no se puede, por qué
  resolveUrl?(url: string): string;
}
```

Sin `media` el catálogo no ofrece fotos ni vídeos; los bloques que ya haya se
siguen viendo (sus URLs se sanean: solo http/https). Sin `upload`, al pegar o soltar una
foto se dice que todavía no se puede.

### Textos

El paquete trae sus textos (`TEXTOS.es`, `TEXTOS.en`, claves `blockEditor.…`).
Si el anfitrión tiene i18n puede pasar su `t`, y entonces **manda en todos**:
tiene que saber todas las claves de `TEXTOS` (Studio lo comprueba con un test,
`__tests__/features/docsTextos.test.ts`).

## Dependencias que pone la app

- `react` y `react-dom` 19, `lucide-react` (peers).
- **`@polimake/ui`** (polimake/brand: `studio/editor/*` y `studio/previews/*`).
  No va en `package.json` porque no está en ningún registro: la app lo tiene
  que resolver (Studio lo declara en la raíz de su workspace; el escritorio,
  por su alias a la brand).
- Los `@tiptap/*` sí van como dependencias del paquete.

## Desarrollo

Dentro de la app que lo consume (necesita `@polimake/ui` resuelto):

```sh
npx tsc --noEmit -p packages/docs
cd packages/docs && npx vitest run
```

## Plugin del escritorio (`plugin/`)

El mismo editor como plugin del núcleo de `polimake/desktop` (contrato 1,
borrador: su decisión 0022). Es un adaptador: `src/` no sabe que existe.

```sh
pnpm install --frozen-lockfile                 # en la raíz: también trae react y lucide-react
(cd plugin && pnpm install --ignore-workspace) # sus herramientas, aparte de las de @pm/docs
npm run build:plugin                           # desde la raíz → dist-plugin/
cd plugin && pnpm run test                     # mensajes y guardado, con el núcleo falso
pnpm run check-types
pnpm run test:navegador                        # dist-plugin/ en Chrome, en un marco aislado
pnpm run ver                                   # para probarlo a mano: http://127.0.0.1:5197
```

Las versiones las fija el `pnpm-lock.yaml` de cada carpeta. Al cambiar una dependencia,
`pnpm install` sin `--frozen-lockfile` lo pone al día, y se sube con el cambio.

Necesita `@polimake/ui` compilado (`packages/ui/dist` de la brand). Si no está
donde lo tienen Studio o el escritorio, se dice con `POLIMAKE_UI=<…/packages/ui>`,
en el entorno o en `plugin/.env.local`.

Para verlo en la app: copiar lo de `dist-plugin/` en `plugins/docs/`, en la raíz de
`polimake/desktop` (sin subirlo a git), y lanzar allí `cargo xtask dev`.
