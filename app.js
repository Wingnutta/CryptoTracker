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
    const value = el('span', 'value');
    value.append(el('span', 'price', '—'), el('small', 'gbp'));
    li.append(grip, name, value, el('span', 'change'), remove);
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

function formatUSDT(v) {
  const [min, max] = v >= 1000 ? [2, 2] : v >= 1 ? [2, 4] : v >= 0.001 ? [4, 4] : [8, 8];
  return v.toLocaleString('en-GB', { minimumFractionDigits: min, maximumFractionDigits: max });
}

async function getJSON(url) {
  const r = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(r.status);
  return r.json();
}

function showPrices() {
  for (const li of list.children) {
    const id = li.dataset.id;
    const v = last?.gbp[id];
    // Only show a change that belongs to the period now selected.
    const pct = last?.period === period ? last.change?.[id] : undefined;
    const rounded = pct === undefined ? 0 : Number(pct.toFixed(2));
    li.classList.toggle('up', rounded > 0);
    li.classList.toggle('down', rounded < 0);
    const usdt = last?.usdt?.[id];
    li.querySelector('.price').textContent = usdt === undefined ? '—' : formatUSDT(usdt);
    li.querySelector('.gbp').textContent = v === undefined ? '' : formatGBP(v);
    li.querySelector('.change').textContent = pct === undefined ? '' : (rounded > 0 ? '+' : '') + rounded.toFixed(2) + '%';
  }
}

function lastTime() {
  return new Date(last.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

// Price and change over the chosen period, for every token in the list.
async function getPrices(period) {
  let wanted = tokens.map(t => t.id + 'USDT');
  if (!wanted.length) return [];
  const url = symbols => BINANCE + 'ticker?windowSize=' + period + '&symbols=' + encodeURIComponent(JSON.stringify(symbols));
  try {
    return await getJSON(url(wanted));
  } catch (e) {
    // One delisted token makes Binance reject the whole request, so drop unknown ones.
    if (e.message !== '400') throw e;
    const known = new Set((await getJSON(BINANCE + 'ticker/price')).map(p => p.symbol));
    wanted = wanted.filter(x => known.has(x));
    return wanted.length ? getJSON(url(wanted)) : [];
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
    const asked = period;
    try { prices = await getPrices(asked); } catch (e) { throw new Error('Binance'); }
    // The period was changed while waiting, so this answer is out of date.
    if (asked !== period) { setTimeout(refresh); return; }
    const usdt = {}, gbp = {}, change = {};
    for (const p of prices) {
      const id = p.symbol.replace(/USDT$/, '');
      usdt[id] = Number(p.lastPrice);
      gbp[id] = Number(p.lastPrice) * rate;
      change[id] = Number(p.priceChangePercent);
    }
    last = { usdt, gbp, change, period: asked, at: Date.now() };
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

// Period for the colour and percentage. Binance calls 24 hours '1d'.
const PERIODS = { '1m': '1m', '5m': '5m', '1h': '1h', '4h': '4h', '1d': '24h', '7d': '7d' };
let period = '1d';
try { if (PERIODS[localStorage.getItem('period')]) period = localStorage.getItem('period'); } catch {}
const periods = document.getElementById('periods');
for (const [key, label] of Object.entries(PERIODS)) {
  const button = el('button', '', label);
  button.setAttribute('aria-pressed', key === period);
  button.onclick = () => {
    period = key;
    try { localStorage.setItem('period', key); } catch {}
    for (const b of periods.children) b.setAttribute('aria-pressed', b === button);
    showPrices();
    refresh();
  };
  periods.append(button);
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
