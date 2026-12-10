// Tokens to show. Edit this list to add or remove one.
// Prices are placeholders until a live source is added.
const TOKENS = [
  { id: 'BTC',  name: 'Bitcoin',     gbp: 37213.10 },
  { id: 'TRX',  name: 'TRON',        gbp: 0.2083 },
  { id: 'XRP',  name: 'XRP',         gbp: 0.6230 },
  { id: 'ADA',  name: 'Cardano',     gbp: 0.1001 },
  { id: 'BNB',  name: 'BNB',         gbp: 345.12 },
  { id: 'CAKE', name: 'PancakeSwap', gbp: 1.04 },
  { id: 'BTTC', name: 'BitTorrent',  gbp: 0.00000026 },
  { id: 'SOL',  name: 'Solana',      gbp: 46.50 },
];
const KEY = 'tokenOrder';
const list = document.getElementById('list');

function formatGBP(v) {
  const digits = v >= 1 ? 2 : v >= 0.001 ? 4 : 8;
  return '£' + v.toLocaleString('en-GB', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function loadOrder() {
  try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; }
}

function saveOrder() {
  const order = [...list.children].map(li => li.dataset.id);
  try { localStorage.setItem(KEY, JSON.stringify(order)); } catch {}
}

function render() {
  const order = loadOrder();
  const rank = t => { const i = order.indexOf(t.id); return i < 0 ? order.length : i; };
  for (const t of [...TOKENS].sort((a, b) => rank(a) - rank(b))) {
    const li = document.createElement('li');
    li.dataset.id = t.id;
    li.innerHTML = `<span class="grip" aria-label="Drag to reorder">≡</span>
      <span class="name">${t.id}<small>${t.name}</small></span>
      <span class="price">${formatGBP(t.gbp)}</span>`;
    list.append(li);
  }
}

// Drag a row by its handle to reorder. The order is saved on release.
let dragged = null;
list.addEventListener('pointerdown', e => {
  if (!e.target.closest('.grip')) return;
  e.preventDefault();
  dragged = e.target.closest('li');
  dragged.classList.add('dragging');
});
window.addEventListener('pointermove', e => {
  if (!dragged) return;
  // Move the neighbours around the dragged row, so it stays in the page.
  let prev, next;
  while ((prev = dragged.previousElementSibling) && e.clientY < middle(prev)) dragged.after(prev);
  while ((next = dragged.nextElementSibling) && e.clientY > middle(next)) dragged.before(next);
});
function middle(el) { const r = el.getBoundingClientRect(); return r.top + r.height / 2; }
function drop() {
  if (!dragged) return;
  dragged.classList.remove('dragging');
  dragged = null;
  saveOrder();
}
window.addEventListener('pointerup', drop);
window.addEventListener('pointercancel', drop);

render();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
