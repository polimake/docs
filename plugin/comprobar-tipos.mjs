// `tsc` con los tipos de @polimake/ui, esté donde esté (ver kit.mjs).
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { KIT } from "./kit.mjs";

const aqui = fileURLToPath(new URL(".", import.meta.url));
const config = aqui + "node_modules/.tmp/tsconfig.json";
mkdirSync(aqui + "node_modules/.tmp", { recursive: true });
writeFileSync(
  config,
  JSON.stringify({
    extends: "../../../tsconfig.json",
    compilerOptions: { types: ["../vite/client"], paths: { "@polimake/ui": [`${KIT}/dist/index.d.ts`] } },
    include: ["../../*.ts", "../../*.tsx", "../../pruebas/*.ts", "../../../src"],
  })
);
process.exit(spawnSync(process.execPath, [aqui + "node_modules/typescript/bin/tsc", "--noEmit", "-p", config], { stdio: "inherit" }).status ?? 1);
