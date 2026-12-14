#!/usr/bin/env node
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildSite, loadCatalog, loadEnabled, setEnabled } from "./extension-system.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const [command = "list", id] = process.argv.slice(2);

const build = async (enabled) => {
  const selected = enabled ?? await loadEnabled(root);
  const descriptors = await buildSite({ root, outDir: path.join(root, "dist"), enabledIds: selected });
  console.log(`Сборка готова: ${descriptors.length} модулей (${descriptors.map((item) => item.id).join(", ") || "только ядро"})`);
};

if (command === "list") {
  const catalog = await loadCatalog(root);
  const enabled = new Set(await loadEnabled(root));
  for (const extensionId of catalog.keys()) console.log(`${enabled.has(extensionId) ? "[on] " : "[off]"} ${extensionId}`);
} else if (command === "build") {
  await build();
} else if (["enable", "disable", "toggle"].includes(command)) {
  if (!id) throw new Error(`Укажите id: npm run extensions -- ${command} <id>`);
  const enabled = await setEnabled(root, id, command);
  await build(enabled);
} else {
  throw new Error(`Неизвестная команда: ${command}`);
}
