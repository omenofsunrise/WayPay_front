const grid = document.querySelector("#extension-grid");
const shellTemplate = document.querySelector("#extension-shell");
const loadedCount = document.querySelector("#loaded-count");
const systemMessage = document.querySelector("#system-message");

const showError = (message) => {
  systemMessage.hidden = false;
  systemMessage.textContent = message;
};

const loadStyle = (href, extensionId) => {
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = href;
  link.dataset.extension = extensionId;
  document.head.append(link);
};

const assertDescriptor = (descriptor) => {
  if (!descriptor.id || !/^[a-z0-9-]+$/.test(descriptor.id)) throw new Error("Некорректный id модуля");
  if (!descriptor.entry?.startsWith(`/extensions/${descriptor.id}/`)) throw new Error(`Некорректная точка входа ${descriptor.id}`);
};

const mountExtension = async (descriptor) => {
  assertDescriptor(descriptor);
  const fragment = shellTemplate.content.cloneNode(true);
  const card = fragment.querySelector(".extension-card");
  const mount = fragment.querySelector(".extension-mount");
  fragment.querySelector("h2").textContent = descriptor.name;
  fragment.querySelector("header p").textContent = descriptor.description;
  card.dataset.extension = descriptor.id;
  grid.append(fragment);
  for (const style of descriptor.styles || []) loadStyle(style, descriptor.id);
  const extension = await import(descriptor.entry);
  if (typeof extension.activate !== "function") throw new Error(`${descriptor.id}: отсутствует activate(context)`);
  await extension.activate(Object.freeze({
    id: descriptor.id,
    version: descriptor.version,
    mount,
    emit: (name, detail) => window.dispatchEvent(new CustomEvent(`waypay:${name}`, { detail })),
  }));
};

try {
  const response = await fetch("/extensions/manifest.json", { cache: "no-store" });
  if (!response.ok) throw new Error(`Манифест недоступен: HTTP ${response.status}`);
  const manifest = await response.json();
  for (const descriptor of manifest.extensions || []) await mountExtension(descriptor);
  loadedCount.textContent = String(manifest.extensions?.length || 0);
  if (!manifest.extensions?.length) showError("Расширения не включены. Ядро работает самостоятельно.");
} catch (error) {
  console.error(error);
  showError(`Не удалось загрузить расширения: ${error.message}`);
}
