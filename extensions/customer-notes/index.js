const STORAGE_KEY = "waypay-extension-demo-notes";

export async function activate({ mount }) {
  mount.innerHTML = `<form class="notes-form"><input aria-label="Новая заметка" placeholder="Напишите заметку" required><button type="submit">Добавить</button></form><ul class="notes-list"></ul>`;
  const input = mount.querySelector("input");
  const list = mount.querySelector("ul");
  const read = () => JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
  const render = () => {
    const notes = read();
    list.innerHTML = notes.length ? notes.map((note) => `<li>${String(note).replaceAll("<", "&lt;")}</li>`).join("") : "<li class=\"empty-note\">Заметок пока нет</li>";
  };
  mount.querySelector("form").addEventListener("submit", (event) => {
    event.preventDefault();
    const notes = read();
    notes.unshift(input.value.trim());
    localStorage.setItem(STORAGE_KEY, JSON.stringify(notes.slice(0, 5)));
    input.value = "";
    render();
  });
  render();
}
