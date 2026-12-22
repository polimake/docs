import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import tailwind from "@tailwindcss/vite";
import { defineConfig } from "vite";
import { KIT, TOKENS } from "./kit.mjs";

const aqui = fileURLToPath(new URL(".", import.meta.url));

/** Lo que pide el marco: el manifiesto y el icono dentro y un script normal. */
const paraElMarco = {
  name: "para-el-marco",
  enforce: "pre",
  transform: (codigo, id) => (id.split("?")[0].endsWith("/plugin/estilos.css") ? `${codigo}\n@source "${KIT}/dist";\n` : null),
  generateBundle() {
    for (const fileName of ["manifiesto.json", "icono.svg"]) this.emitFile({ type: "asset", fileName, source: readFileSync(aqui + fileName) });
  },
  transformIndexHtml: {
    order: "post",
    // `type="module"` y `crossorigin` piden permiso de CORS desde un marco sin origen.
    handler: (html) => html.replace(/<script type="module" crossorigin/g, "<script defer").replace(/<link rel="stylesheet" crossorigin/g, '<link rel="stylesheet"'),
  },
};

export default defineConfig({
  root: aqui,
  base: "./",
  publicDir: false,
  plugins: [paraElMarco, tailwind()],
  resolve: {
    alias: [
      { find: /^@polimake\/ui$/, replacement: `${KIT}/dist/index.js` },
      { find: "@polimake/ui/styles.css", replacement: `${KIT}/src/styles.css` },
      { find: /^@polimake\/tokens\/(.*)$/, replacement: `${TOKENS}/src/$1` },
    ],
    dedupe: ["react", "react-dom", "lucide-react"],
  },
  build: {
    outDir: "../dist-plugin",
    emptyOutDir: true,
    modulePreload: false,
    cssCodeSplit: false,
    assetsInlineLimit: (fichero) => (fichero.endsWith(".woff2") ? true : undefined),
    chunkSizeWarningLimit: 2000,
    rollupOptions: { output: { format: "iife", entryFileNames: "plugin.js", assetFileNames: "[name][extname]" } },
  },
});
