export async function activate({ mount }) {
  mount.innerHTML = `<div class="theme-options"><button data-theme="teal">Бирюзовая</button><button data-theme="violet">Фиолетовая</button><button data-theme="graphite">Графитовая</button></div>`;
  const themes = { teal: ["#078b95", "#e8f6f6"], violet: ["#7057c8", "#f0edfb"], graphite: ["#3f4b57", "#edf1f3"] };
  mount.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-theme]");
    if (!button) return;
    const [accent, soft] = themes[button.dataset.theme];
    document.documentElement.style.setProperty("--accent", accent);
    document.documentElement.style.setProperty("--accent-soft", soft);
  });
}
