import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { buildSite } from "../scripts/extension-system.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const temporaryOut = () => mkdtemp(path.join(os.tmpdir(), "waypay-extensions-test-"));
const json = async (file) => JSON.parse(await readFile(file, "utf8"));

test("сборка содержит только включённые модули", async () => {
  const out = await temporaryOut();
  await buildSite({ root, outDir: out, enabledIds: ["mini-analytics", "customer-notes"] });
  const manifest = await json(path.join(out, "extensions/manifest.json"));
  assert.deepEqual(manifest.extensions.map(({ id }) => id), ["mini-analytics", "customer-notes"]);
  assert.deepEqual((await readdir(path.join(out, "extensions"))).sort(), ["customer-notes", "manifest.json", "mini-analytics"]);
  await assert.rejects(readFile(path.join(out, "extensions/theme-switcher/index.js")));
});

test("выключенный модуль физически исчезает после новой сборки", async () => {
  const out = await temporaryOut();
  await buildSite({ root, outDir: out, enabledIds: ["mini-analytics", "theme-switcher"] });
  await buildSite({ root, outDir: out, enabledIds: ["mini-analytics"] });
  assert.deepEqual((await readdir(path.join(out, "extensions"))).sort(), ["manifest.json", "mini-analytics"]);
});

test("ядро собирается и без расширений", async () => {
  const out = await temporaryOut();
  await buildSite({ root, outDir: out, enabledIds: [] });
  const manifest = await json(path.join(out, "extensions/manifest.json"));
  assert.deepEqual(manifest.extensions, []);
  assert.match(await readFile(path.join(out, "app.js"), "utf8"), /manifest\.json/);
});

test("сборщик скачивает независимый модуль по HTTPS-совместимому URL", async () => {
  const remoteFiles = {
    "/extension.json": JSON.stringify({ id: "remote-demo", name: "Remote", version: "1.0.0", entry: "index.js", files: ["index.js"] }),
    "/index.js": "export const activate = ({ mount }) => { mount.textContent = 'remote works' }",
  };
  const server = createServer((request, response) => {
    if (!remoteFiles[request.url]) { response.writeHead(404).end(); return; }
    response.writeHead(200, { "Content-Type": request.url.endsWith("json") ? "application/json" : "text/javascript" });
    response.end(remoteFiles[request.url]);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  const project = await temporaryOut();
  await writeFile(path.join(project, "extensions.catalog.json"), JSON.stringify({ extensions: [{ id: "remote-demo", source: `http://127.0.0.1:${port}` }] }));
  await writeFile(path.join(project, "extensions.enabled.json"), JSON.stringify({ enabled: ["remote-demo"] }));
  await import("node:fs/promises").then(({ cp }) => cp(path.join(root, "host"), path.join(project, "host"), { recursive: true }));
  const out = path.join(project, "out");
  try {
    await buildSite({ root: project, outDir: out, enabledIds: ["remote-demo"] });
    assert.match(await readFile(path.join(out, "extensions/remote-demo/index.js"), "utf8"), /remote works/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("неизвестный модуль не попадает в сборку", async () => {
  const out = await temporaryOut();
  await assert.rejects(buildSite({ root, outDir: out, enabledIds: ["missing"] }), /отсутствует в каталоге/);
});
