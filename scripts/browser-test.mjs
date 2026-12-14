import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { buildSite } from "./extension-system.mjs";

const execFileAsync = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = await mkdtemp(path.join(os.tmpdir(), "waypay-browser-build-"));
const profile = await mkdtemp(path.join(os.tmpdir(), "waypay-browser-profile-"));
const chrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const port = 4187;

await buildSite({ root, outDir: out, enabledIds: ["mini-analytics", "customer-notes", "theme-switcher"] });
const server = spawn(process.execPath, [path.join(root, "scripts/serve.mjs"), "--root", out, "--port", String(port)], { stdio: ["ignore", "pipe", "inherit"] });
await new Promise((resolve, reject) => {
  const timeout = setTimeout(() => reject(new Error("Сервер не запустился")), 5000);
  server.stdout.once("data", () => { clearTimeout(timeout); resolve(); });
  server.once("exit", (code) => reject(new Error(`Сервер завершился: ${code}`)));
});

try {
  const { stdout } = await execFileAsync(chrome, [
    "--headless=new",
    "--disable-gpu",
    `--user-data-dir=${profile}`,
    "--virtual-time-budget=3000",
    "--dump-dom",
    `http://127.0.0.1:${port}`,
  ], { maxBuffer: 2_000_000 });
  assert.match(stdout, /data-extension="mini-analytics"/);
  assert.match(stdout, /data-extension="customer-notes"/);
  assert.match(stdout, /data-extension="theme-switcher"/);
  assert.match(stdout, />3<\/strong> модулей загружено/);
  assert.match(stdout, /1 284 000 ₽/);
  console.log("Chrome загрузил ядро и все 3 независимых модуля");
} finally {
  server.kill("SIGTERM");
  await Promise.all([rm(out, { recursive: true, force: true }), rm(profile, { recursive: true, force: true })]);
}
