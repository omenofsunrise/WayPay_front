export async function activate({ mount, emit }) {
  const metrics = [["Оформлено", "38"], ["Получено", "1 284 000 ₽"], ["Просрочка", "3,2%"]];
  mount.innerHTML = `<div class="analytics-metrics">${metrics.map(([label, value]) => `<div><span>${label}</span><strong>${value}</strong></div>`).join("")}</div><button class="extension-action" type="button">Обновить показатели</button>`;
  mount.querySelector("button").addEventListener("click", () => {
    mount.querySelector("strong").textContent = String(38 + Math.floor(Math.random() * 5));
    emit("analytics-refreshed", { at: new Date().toISOString() });
  });
}
