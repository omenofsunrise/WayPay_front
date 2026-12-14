import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

const readJson = async (file) => JSON.parse(await readFile(file, "utf8"));
const safeId = (id) => typeof id === "string" && /^[a-z0-9-]+$/.test(id);
const safeFile = (file) => typeof file === "string" && !path.isAbsolute(file) && !file.split(/[\\/]/).includes("..");
const isRemoteSource = (source) => /^https:\/\//.test(source) || /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(source);

export const loadCatalog = async (root) => {
  const catalog = await readJson(path.join(root, "extensions.catalog.json"));
  const entries = new Map();
  for (const item of catalog.extensions || []) {
    if (!safeId(item.id)) throw new Error(`Некорректный id в каталоге: ${item.id}`);
    if (entries.has(item.id)) throw new Error(`Повторяющийся id в каталоге: ${item.id}`);
    entries.set(item.id, item);
  }
  return entries;
};

export const loadEnabled = async (root) => {
  const config = await readJson(path.join(root, "extensions.enabled.json"));
  return [...new Set(config.enabled || [])];
};

const readLocalExtension = async (root, source) => {
  const sourceDir = path.resolve(root, source);
  if (!sourceDir.startsWith(`${path.resolve(root)}${path.sep}`)) throw new Error(`Источник вне проекта: ${source}`);
  return { manifest: await readJson(path.join(sourceDir, "extension.json")), getFile: (file) => readFile(path.join(sourceDir, file)), sourceDir };
};

const readRemoteExtension = async (source) => {
  const base = source.replace(/\/$/, "");
  const manifestResponse = await fetch(`${base}/extension.json`);
  if (!manifestResponse.ok) throw new Error(`Не удалось скачать ${base}/extension.json: HTTP ${manifestResponse.status}`);
  const manifest = await manifestResponse.json();
  return {
    manifest,
    getFile: async (file) => {
      const response = await fetch(`${base}/${file}`);
      if (!response.ok) throw new Error(`Не удалось скачать ${base}/${file}: HTTP ${response.status}`);
      return Buffer.from(await response.arrayBuffer());
    },
  };
};

const validateManifest = (expectedId, manifest) => {
  if (manifest.id !== expectedId || !safeId(manifest.id)) throw new Error(`Манифест не соответствует каталогу: ${expectedId}`);
  if (!manifest.name || !manifest.version || !safeFile(manifest.entry)) throw new Error(`Неполный манифест: ${expectedId}`);
  const files = [...new Set(manifest.files || [])];
  if (!files.length || files.some((file) => !safeFile(file))) throw new Error(`Некорректные файлы: ${expectedId}`);
  if (!files.includes(manifest.entry)) throw new Error(`Точка входа не включена в files: ${expectedId}`);
  if ((manifest.styles || []).some((file) => !files.includes(file))) throw new Error(`Стиль не включён в files: ${expectedId}`);
  return files;
};

export const buildSite = async ({ root, outDir, enabledIds }) => {
  const catalog = await loadCatalog(root);
  const out = path.resolve(outDir);
  if (out === path.parse(out).root || out === path.resolve(root)) throw new Error("Небезопасная папка сборки");
  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  await cp(path.join(root, "host"), out, { recursive: true });
  const descriptors = [];

  for (const id of enabledIds) {
    if (!safeId(id)) throw new Error(`Некорректный id расширения: ${id}`);
    const catalogItem = catalog.get(id);
    if (!catalogItem) throw new Error(`Расширение отсутствует в каталоге: ${id}`);
    const source = isRemoteSource(catalogItem.source)
      ? await readRemoteExtension(catalogItem.source)
      : await readLocalExtension(root, catalogItem.source);
    const files = validateManifest(id, source.manifest);
    const extensionOut = path.join(out, "extensions", id);
    await mkdir(extensionOut, { recursive: true });
    for (const file of files) {
      const target = path.join(extensionOut, file);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, await source.getFile(file));
    }
    descriptors.push({
      id,
      name: source.manifest.name,
      version: source.manifest.version,
      description: source.manifest.description || "",
      entry: `/extensions/${id}/${source.manifest.entry}`,
      styles: (source.manifest.styles || []).map((file) => `/extensions/${id}/${file}`),
    });
  }

  const manifestDir = path.join(out, "extensions");
  await mkdir(manifestDir, { recursive: true });
  await writeFile(path.join(manifestDir, "manifest.json"), `${JSON.stringify({ generatedAt: new Date().toISOString(), extensions: descriptors }, null, 2)}\n`);
  return descriptors;
};

export const setEnabled = async (root, id, operation) => {
  const catalog = await loadCatalog(root);
  if (!catalog.has(id)) throw new Error(`Неизвестное расширение: ${id}`);
  const enabled = await loadEnabled(root);
  const current = new Set(enabled);
  if (operation === "enable") current.add(id);
  if (operation === "disable") current.delete(id);
  if (operation === "toggle") current.has(id) ? current.delete(id) : current.add(id);
  const next = [...current];
  await writeFile(path.join(root, "extensions.enabled.json"), `${JSON.stringify({ enabled: next }, null, 2)}\n`);
  return next;
};
