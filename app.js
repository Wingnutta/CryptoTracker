// Tokens to show. Edit this list to add or remove one (Binance symbol, without USDT).
const TOKENS = [
  { id: 'BTC',  name: 'Bitcoin' },
  { id: 'TRX',  name: 'TRON' },
  { id: 'XRP',  name: 'XRP' },
  { id: 'ADA',  name: 'Cardano' },
  { id: 'BNB',  name: 'BNB' },
  { id: 'CAKE', name: 'PancakeSwap' },
  { id: 'BTTC', name: 'BitTorrent' },
  { id: 'SOL',  name: 'Solana' },
];
// Binance gives prices in USDT (about 1 US dollar); these are converted to GBP.
const PRICES_URL = 'https://data-api.binance.vision/api/v3/ticker/price?symbols=' +
  encodeURIComponent(JSON.stringify(TOKENS.map(t => t.id + 'USDT')));
const RATE_URL = 'https://api.frankfurter.dev/v1/latest?base=USD&symbols=GBP';
const REFRESH_MS = 10000;
const LAST_KEY = 'lastPrices';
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
      <span class="price">—</span>`;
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

const status = document.getElementById('status');
let rate = null;   // GBP per USD
let rateAt = 0;
let last = null;   // { gbp: {BTC: 123, ...}, at: timestamp }
let busy = false;

async function getJSON(url) {
  const r = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(r.status);
  return r.json();
}

function showPrices() {
  for (const li of list.children) {
    const v = last?.gbp[li.dataset.id];
    li.querySelector('.price').textContent = v === undefined ? '—' : formatGBP(v);
  }
}

function lastTime() {
  return new Date(last.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

async function refresh() {
  if (busy || document.hidden) return;
  busy = true;
  try {
    // The exchange rate changes once a day, so fetch it at most hourly.
    if (!rate || Date.now() - rateAt > 3600000) {
      try {
        rate = (await getJSON(RATE_URL)).rates.GBP;
        rateAt = Date.now();
      } catch (e) {
        if (!rate) throw new Error('exchange rate');
      }
    }
    let prices;
    try { prices = await getJSON(PRICES_URL); } catch (e) { throw new Error('Binance'); }
    const gbp = {};
    for (const p of prices) gbp[p.symbol.replace(/USDT$/, '')] = Number(p.price) * rate;
    last = { gbp, at: Date.now() };
    try { localStorage.setItem(LAST_KEY, JSON.stringify(last)); } catch {}
    showPrices();
    status.textContent = 'Binance, updated ' + lastTime();
    status.classList.remove('stale');
  } catch (e) {
    status.textContent = `Can't reach ${e.message}.` + (last ? ' Showing prices from ' + lastTime() : '');
    status.classList.add('stale');
  } finally {
    busy = false;
  }
}

render();
try { last = JSON.parse(localStorage.getItem(LAST_KEY)); } catch {}
showPrices();
refresh();
setInterval(refresh, REFRESH_MS);
document.addEventListener('visibilitychange', refresh);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
