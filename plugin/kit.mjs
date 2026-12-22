/**
 * Dónde está `@polimake/ui` (el paquete `packages/ui` de polimake/brand, ya
 * compilado): no está en ningún registro. Lo dice `POLIMAKE_UI`, en el entorno
 * o en `plugin/.env.local`; si no, donde lo tienen Studio y el escritorio.
 */
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const aqui = fileURLToPath(new URL(".", import.meta.url));
if (!process.env.POLIMAKE_UI && existsSync(aqui + ".env.local")) process.loadEnvFile(aqui + ".env.local");

const sitios = process.env.POLIMAKE_UI ? [process.env.POLIMAKE_UI] : ["../../brand-main/packages/ui", "../../../brand/packages/ui"];
const kit = sitios.map((s) => resolve(aqui, s)).find((s) => existsSync(s + "/dist/index.js"));
if (!kit) throw new Error(`No encuentro @polimake/ui compilado en: ${sitios.join(", ")}. Di dónde está con POLIMAKE_UI.`);

export const KIT = kit.replaceAll("\\", "/");
export const TOKENS = resolve(kit, "../tokens").replaceAll("\\", "/");
