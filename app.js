// Starting list. After that, add and remove tokens in the app.
const DEFAULTS = [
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
const BINANCE = 'https://data-api.binance.vision/api/v3/';
// Every token Binance is currently trading.
const COINS_URL = BINANCE + 'exchangeInfo?symbolStatus=TRADING&showPermissionSets=false';
// Binance has no full names, so these come from CoinGecko (250 largest coins).
const NAMES_URL = 'https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&per_page=250';
const RATE_URL = 'https://api.frankfurter.dev/v1/latest?base=USD&symbols=GBP';
const REFRESH_MS = 10000;
const LAST_KEY = 'lastPrices';
const KEY = 'tokens';
const list = document.getElementById('list');

function formatGBP(v) {
  const digits = v >= 1 ? 2 : v >= 0.001 ? 4 : 8;
  return '£' + v.toLocaleString('en-GB', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function loadTokens() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (Array.isArray(saved)) return saved;
    // Keep the order saved by the earlier version.
    const order = JSON.parse(localStorage.getItem('tokenOrder')) || [];
    const rank = t => { const i = order.indexOf(t.id); return i < 0 ? order.length : i; };
    return [...DEFAULTS].sort((a, b) => rank(a) - rank(b));
  } catch { return [...DEFAULTS]; }
}

let tokens = loadTokens();

function saveTokens() {
  try { localStorage.setItem(KEY, JSON.stringify(tokens)); } catch {}
}

function saveOrder() {
  const order = [...list.children].map(li => li.dataset.id);
  tokens.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  saveTokens();
}

function el(tag, className, text) {
  const e = document.createElement(tag);
  e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

function render() {
  list.replaceChildren(...tokens.map(t => {
    const li = el('li', '');
    li.dataset.id = t.id;
    const grip = el('span', 'grip', '≡');
    grip.setAttribute('aria-label', 'Drag to reorder');
    const name = el('span', 'name', t.id);
    name.append(el('small', '', t.name));
    const remove = el('button', 'remove', '✕');
    remove.setAttribute('aria-label', 'Remove ' + t.id);
    remove.onclick = () => {
      tokens = tokens.filter(x => x.id !== t.id);
      saveTokens();
      render();
      showPrices();
    };
    li.append(grip, name, el('span', 'price', '—'), remove);
    return li;
  }));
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

async function getPrices() {
  const wanted = tokens.map(t => t.id + 'USDT');
  if (!wanted.length) return [];
  try {
    return await getJSON(BINANCE + 'ticker/price?symbols=' + encodeURIComponent(JSON.stringify(wanted)));
  } catch (e) {
    // One delisted token makes Binance reject the whole request, so fetch everything.
    if (e.message !== '400') throw e;
    return (await getJSON(BINANCE + 'ticker/price')).filter(p => wanted.includes(p.symbol));
  }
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
    try { prices = await getPrices(); } catch (e) { throw new Error('Binance'); }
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

// Edit mode shows a remove button on each row.
const editButton = document.getElementById('edit');
editButton.onclick = () => {
  const on = list.classList.toggle('editing');
  editButton.textContent = on ? 'Done' : 'Remove';
};

// Add screen: search everything Binance trades.
const picker = document.getElementById('picker');
const search = document.getElementById('search');
const results = document.getElementById('results');
let coins = null;   // [{id, name}]

async function loadCoins() {
  const [info, named] = await Promise.all([getJSON(COINS_URL), getJSON(NAMES_URL).catch(() => [])]);
  const names = {};
  // Largest first, so the biggest coin wins when two share a symbol.
  for (const c of named) names[c.symbol.toUpperCase()] ??= c.name;
  for (const t of DEFAULTS) names[t.id] = t.name;
  return info.symbols
    .filter(s => s.quoteAsset === 'USDT')
    .map(s => ({ id: s.baseAsset, name: names[s.baseAsset] || s.baseAsset }))
    .sort((a, b) => a.id.localeCompare(b.id));
}

function showResults() {
  if (!coins) return;
  const q = search.value.trim().toLowerCase();
  const have = new Set(tokens.map(t => t.id));
  const matches = coins.filter(c => !have.has(c.id) && (c.id + ' ' + c.name).toLowerCase().includes(q));
  // Exact and starting-with matches first.
  const score = c => c.id.toLowerCase() === q ? 0 : c.id.toLowerCase().startsWith(q) || c.name.toLowerCase().startsWith(q) ? 1 : 2;
  matches.sort((a, b) => score(a) - score(b));
  results.replaceChildren(...matches.map(c => {
    const button = el('button', '', c.id);
    button.append(el('small', '', c.name));
    button.onclick = () => {
      tokens.push(c);
      saveTokens();
      render();
      showPrices();
      picker.close();
      refresh();
    };
    const li = el('li', '');
    li.append(button);
    return li;
  }));
  if (!matches.length) results.replaceChildren(el('li', 'note', 'No matches'));
}

document.getElementById('add').onclick = async () => {
  search.value = '';
  picker.showModal();
  if (coins) return showResults();
  results.replaceChildren(el('li', 'note', 'Loading tokens…'));
  try {
    coins = await loadCoins();
    showResults();
  } catch {
    results.replaceChildren(el('li', 'note', "Can't load the token list. Close and try again."));
  }
};
document.getElementById('close').onclick = () => picker.close();
search.oninput = showResults;

render();
try { last = JSON.parse(localStorage.getItem(LAST_KEY)); } catch {}
showPrices();
refresh();
setInterval(refresh, REFRESH_MS);
document.addEventListener('visibilitychange', refresh);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
