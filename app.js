import * as E from './engine.js';
import { COINS } from './coins.js';

const $ = s => document.querySelector(s);
const API = 'https://data-api.binance.vision/api/v3';
const LS = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('sygnal.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('sygnal.' + k, JSON.stringify(v)); } catch {} },
};
const st = {
  candles: {}, res: {}, reg: null, rate: LS.get('rate', 3.7), stats: null,
  pos: LS.get('pos', []), hist: LS.get('hist', []), extra: LS.get('extra', []),
  set: { feePct: 1.75, platform: 'revolut', capital: 0, ...LS.get('settings', {}) }, filter: 'all', range: 180, loadedAt: 0,
};
const opt = () => ({ ...E.DEFAULTS, feePct: +st.set.feePct || 1.75 });
const coinList = () => [...COINS, ...st.extra.map(s => [s, s])];
const nameOf = s => (coinList().find(c => c[0] === s) || [s, s])[1];

// ---------- formatowanie ----------
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function pln(usd, d) {
  const v = usd * st.rate;
  const dig = d ?? (v >= 1000 ? 0 : v >= 10 ? 2 : v >= 0.1 ? 3 : v >= 0.001 ? 5 : 8);
  return v.toLocaleString('pl-PL', { minimumFractionDigits: dig, maximumFractionDigits: dig }).replace(/[\u00a0\u202f]/g, '\u2009') + '\u00a0zł';
}
const pct = (x, sign = true) => (sign && x > 0 ? '+' : '') + (x * 100).toLocaleString('pl-PL', { maximumFractionDigits: Math.abs(x) < 0.1 ? 1 : 0 }) + '%';
const cls = x => x > 0 ? 'up' : x < 0 ? 'dn' : '';
const days = n => n === 1 ? '1 dzień' : `${Math.round(n)} dni`;
const weeks = n => n < 10 ? days(n) : `${Math.round(n / 7)} tyg.`;
const dateStr = t => new Date(t).toLocaleDateString('pl-PL', { day: 'numeric', month: 'short', year: '2-digit' });
const COLORS = { BTC: '#f7931a', ETH: '#8c8cff', SOL: '#14f195', XRP: '#9aa4b2', ADA: '#3c8dff', DOGE: '#c2a633', AVAX: '#e84142', DOT: '#e6007a', LINK: '#2a5ada', LTC: '#bfbbbb', SHIB: '#ffa409', PEPE: '#4c9a2a', SUI: '#4da2ff', TRX: '#ff4b4b' };

// ---------- dane ----------
async function klines(sym, limit = 1000) {
  const r = await fetch(`${API}/klines?symbol=${sym}USDT&interval=1d&limit=${limit}`);
  if (!r.ok) throw new Error(sym + ': ' + r.status);
  return (await r.json()).map(x => [x[0], +x[1], +x[2], +x[3], +x[4], +x[7]]);
}
// przy odświeżaniu pobieraj tylko najnowsze świece i dopisz je do tych, które już są
async function refreshCandles(sym, full) {
  const have = st.candles[sym];
  if (!have || full && have.length < 900) { st.candles[sym] = await klines(sym, full ? 1000 : 500); return; }
  const fresh = await klines(sym, 3), m = new Map(have.map(x => [x[0], x]));
  fresh.forEach(x => m.set(x[0], x)); st.candles[sym] = [...m.values()].sort((a, b) => a[0] - b[0]);
}
async function getRate() {
  try {
    const r = await fetch('https://api.coingecko.com/api/v3/simple/price?ids=tether&vs_currencies=pln');
    const v = (await r.json()).tether.pln; if (v > 1) return v;
  } catch {}
  try { const r = await fetch('https://api.frankfurter.app/latest?from=USD&to=PLN'); const v = (await r.json()).rates.PLN; if (v > 1) return v; } catch {}
  return st.rate;
}
async function load() {
  const btn = $('#refresh'); btn.classList.add('spin');
  try {
    const [rate, stats] = await Promise.all([getRate(), fetch(st.set.platform === 'x' ? 'stats-x.json' : 'stats.json').then(r => r.json()).catch(() => null), refreshCandles('BTC', true)]);
    st.rate = rate; LS.set('rate', rate); st.stats = stats;
    const dop = await fetch(SERWER + '/doplyw', { signal: AbortSignal.timeout(6000) }).then(r => r.ok ? r.json() : null).then(d => d && !d.brak ? d : null).catch(() => null);
    fetch(SERWER + '/panika', { signal: AbortSignal.timeout(9000) }).then(r => r.ok ? r.json() : null).then(d => { st.panika = d?.doo > Date.now() ? d : null; route(true); }).catch(() => {});
    fetch(SERWER + '/dolek', { signal: AbortSignal.timeout(9000) }).then(r => r.ok ? r.json() : null).then(d => { st.dolek = d && d.srednia ? { ...d, mapa: new Map(d.seria) } : null; route(true); }).catch(() => {});
    const btc = st.candles.BTC; st.reg = E.zDoplywem(E.btcRegime(btc.slice(0, btc[btc.length - 1][0] + 864e5 > Date.now() ? -1 : undefined)), dop);
    const held = new Set(st.pos.map(p => p.sym));
    const syms = [...new Set([...coinList().map(c => c[0]), ...held])].filter(s => s !== 'BTC');
    for (let i = 0; i < syms.length; i += 8) {
      await Promise.all(syms.slice(i, i + 8).map(async s => { try { await refreshCandles(s, held.has(s)); } catch (e) { console.warn(e); } }));
    }
    analyzeAll(); st.loadedAt = Date.now();
    notify();
  } catch (e) {
    $('#v-market').innerHTML = `<div class="empty">Nie udało się pobrać danych (${esc(e.message)}). Sprawdź internet i odśwież.</div>`;
  }
  btn.classList.remove('spin');
  route();
}
function analyzeAll() {
  for (const s in st.candles) {
    const d = st.candles[s]; if (!d || d.length < 230) continue;
    try { st.res[s] = E.analyze(d, st.reg, null, { ...opt(), wielka: wielka(s) }); } catch (e) { console.warn(s, e); }
  }
}
const DEC = LS.get('dec', {}); // cena o 9:00 w dniu decyzji, per pozycja
function posRes(p) {
  const d = st.candles[p.sym]; if (!d) return null;
  const r = E.analyze(d, st.reg, { date: p.date, price: p.priceUsd, decision: DEC[p.id] }, opt());
  if (r.pos.phase === 'czekam' && !DEC['_busy' + p.id]) { // pobierz cenę z 9:00 i przelicz
    DEC['_busy' + p.id] = 1;
    fetch(`${API}/klines?symbol=${p.sym}USDT&interval=1m&startTime=${r.pos.decT}&limit=1`).then(x => x.json()).then(k => {
      if (k[0]) { DEC[p.id] = { t: r.pos.decT, price: +k[0][1] }; LS.set('dec', Object.fromEntries(Object.entries(DEC).filter(([key]) => !key.startsWith('_')))); route(true); }
    }).catch(() => {}).finally(() => { delete DEC['_busy' + p.id]; });
  }
  return r;
}

// ---------- pilnowanie w tle: serwer Sygnału na VPS pilnuje pozycji co minutę i pisze na WhatsApp ----------
const SERWER = 'https://188-68-247-201.sslip.io/sygnal-api';
st.srv = null; // null = nie sprawdzono, true/false
async function syncPositions() {
  try {
    const r = await fetch(SERWER + '/pozycje', { method: 'PUT', headers: { 'content-type': 'application/json', 'x-sygnal': '1' },
      body: JSON.stringify(st.pos.map(p => ({ id: p.id, sym: p.sym, date: p.date, priceUsd: p.priceUsd, feePct: +st.set.feePct || 1.75 }))) });
    st.srv = r.ok; LS.set('synced', r.ok ? JSON.stringify(st.pos.map(p => p.id)) : '');
  } catch { st.srv = false; LS.set('synced', ''); }
  if (location.hash === '#wallet') renderWallet();
}
async function serverHello() {
  try {
    const r = await fetch(SERWER + '/pozycje'); if (!r.ok) throw 0;
    const remote = await r.json(); st.srv = true;
    // nowe urządzenie albo wyczyszczona pamięć: przejmij pozycje z serwera
    if (!st.pos.length && remote.length) { st.pos = remote.map(p => ({ ...p, pricePln: p.priceUsd * st.rate, amountPln: null })); LS.set('pos', st.pos); }
    // telefon ma inne pozycje niż serwer (np. zapis się nie udał): wyślij ponownie
    else if (JSON.stringify(remote.map(p => p.id).sort()) !== JSON.stringify(st.pos.map(p => p.id).sort())) await syncPositions();
  } catch { st.srv = false; }
}

// ---------- pasek „WhatsApp nie działa” ----------
// krótkie zerwania Goniec naprawia sam, dlatego pasek dopiero po 3 minutach
const waZle = () => !!st.wa && !st.wa.ok && Date.now() - st.wa.od > 3 * 60e3;
async function waCheck() {
  if (document.visibilityState !== 'visible') return;
  const bylo = waZle();
  try { const r = await fetch(SERWER + '/zdrowie', { signal: AbortSignal.timeout(15000) }); if (!r.ok) return; st.wa = (await r.json()).whatsapp || null; } catch { return; }
  const el = $('#waBar'), zle = waZle(), klucz = zle ? st.wa.powod + st.wa.od : '';
  if (el.dataset.k !== klucz) {
    el.dataset.k = klucz; el.hidden = !zle;
    if (zle) {
      const d = new Date(st.wa.od), dzis = d.toDateString() === new Date().toDateString();
      const kiedy = (dzis ? '' : d.toLocaleDateString('pl-PL', { day: 'numeric', month: 'long' }) + ', ') + d.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
      const gon = st.wa.powod === 'goniec';
      el.innerHTML = `<div class="waTop"><span class="si">${ic('alert')}</span><div><b>WhatsApp nie działa (od: ${kiedy})</b><div>Nie dostaniesz KUP ani SPRZEDAJ. Zaglądaj do aplikacji, dopóki tego nie naprawisz.</div></div></div>
        <details><summary>Jak naprawić</summary>${gon ? '<p>Goniec nie odpowiada. Uruchom go ponownie na serwerze:</p><div class="cmd">sudo systemctl restart goniec</div>' : '<p>1. Sprawdź, czy WhatsApp na telefonie bota działa.</p><p>2. Na serwerze wpisz, podając numer bota:</p><div class="cmd">sudo goniec paruj 48NUMER_BOTA</div><p>3. Na telefonie bota: Ustawienia → Połączone urządzenia → Połącz urządzenie → „Połącz przy użyciu numeru telefonu” i wpisz kod w ciągu 2 minut.</p>'}<p>Pasek zniknie sam do 2 minut po naprawie.</p></details>`;
    }
  }
  if (bylo !== zle && location.hash === '#wallet') renderWallet();
}
setInterval(waCheck, 60e3); addEventListener('visibilitychange', waCheck); waCheck();

// ---------- ceny na żywo co 30 s ----------
async function liveTick() {
  if (document.visibilityState !== 'visible' || !st.loadedAt || document.querySelector('dialog[open]')) return;
  try {
    const syms = Object.keys(st.candles); st.flash = {};
    const r = await fetch(`${API}/ticker/price?symbols=${encodeURIComponent(JSON.stringify(syms.map(s => s + 'USDT')))}`);
    for (const { symbol, price } of await r.json()) {
      const d = st.candles[symbol.replace(/USDT$/, '')]; const last = d?.[d.length - 1]; if (!last) continue;
      const v = +price, sym = symbol.replace(/USDT$/, '');
      if (v !== last[4]) st.flash[sym] = v - last[4];
      if (last[0] + 864e5 <= Date.now()) { d.push([last[0] + 864e5, v, v, v, v, 0]); continue; } // nowy dzień
      last[4] = v; last[2] = Math.max(last[2], v); last[3] = Math.min(last[3], v);
    }
    analyzeAll(); notify(); route(true);
  } catch {}
}

// ---------- powiadomienia ----------
async function notify() {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const seen = LS.get('seen', {}); const msgs = [];
  for (const [s, r] of Object.entries(st.res)) {
    const key = s + ':' + r.S.t[r.i];
    if (r.state === 'KUP' && !seen[key]) { seen[key] = 1; msgs.push([`KUP ${s}`, `${nameOf(s)} wybił na nowy 50-dniowy szczyt przy rosnącym rynku. Cena ${pln(r.price)}.`]); }
  }
  for (const p of st.pos) {
    const r = posRes(p); if (!r) continue;
    const key = p.id + ':' + r.pos.state + ':' + r.S.t[r.i];
    if (r.pos.state !== 'TRZYMAJ' && !seen[key]) { seen[key] = 1; msgs.push([`${r.pos.state} ${p.sym}`, r.pos.reasons[0] || '']); }
  }
  LS.set('seen', seen);
  const reg = await navigator.serviceWorker?.getRegistration();
  for (const [t, b] of msgs) { try { reg ? reg.showNotification(t, { body: b, icon: 'icon-192.png', tag: t }) : new Notification(t, { body: b }); } catch {} }
}

// ======================= WIDOKI =======================
const LOGOS = new Set(["BTC", "ETH", "SOL", "XRP", "NEAR", "BNB", "DOGE", "SUI", "UNI", "PEPE", "TRX", "AVAX", "ADA", "LINK", "QNT", "LTC", "AAVE", "ARB", "STRK", "HBAR", "XLM", "FET", "BCH", "FIL", "DASH", "DOT", "APT", "ICP", "TIA", "RAY", "POL", "OP", "VTHO", "SEI", "ALGO", "SAND", "RENDER", "CAKE", "GTC", "JUP", "PYTH", "SHIB", "PENDLE", "CRV", "RLC", "LDO"]);
const logo = (s, lg) => `<span class="cl${lg ? ' lg' : ''}">${LOGOS.has(s) ? `<img src="img/coins/${esc(s)}.svg" alt="" loading="lazy">` : `<b>${esc(s.slice(0, 4))}</b>`}</span>`;
const ic = (id, cls = '') => `<svg class="${cls}"><use href="#i-${id}"/></svg>`;
const STATE_IC = { KUP: 'up', OBSERWUJ: 'alert', TRZYMAJ: 'up', BLISKO: 'alert', UWAGA: 'alert', SPRZEDAJ: 'down', CZEKAJ: 'pause', 'SŁABA': 'pause', 'RYNEK SPADA': 'pause', 'NIE KUPUJ': 'pause' };
const tag = s => `<span class="tag t-${s.split(' ')[0]}">${s}</span>`;
const zl = v => Math.round(v).toLocaleString('pl-PL') + ' zł';
function spark(d, n = 30) {
  if (!d || d.length < n) return '';
  const c = d.slice(-n).map(x => x[4]), lo = Math.min(...c), hi = Math.max(...c), W = 100, H = 30;
  const pts = c.map((v, i) => `${(i / (n - 1) * W).toFixed(1)},${(H - 2 - (v - lo) / (hi - lo || 1) * (H - 4)).toFixed(1)}`).join(' ');
  const col = c[n - 1] >= c[0] ? 'var(--buy)' : 'var(--sell)';
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><polyline points="${pts}" fill="none" stroke="${col}" stroke-width="1.8" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>`;
}
const flash = s => st.flash?.[s] ? (st.flash[s] > 0 ? ' flash-up' : ' flash-dn') : '';
const TITLES = { market: 'Rynek', coin: 'Szczegóły', btc: 'Odwrócenie rynku', wallet: 'Portfel', info: 'Jak to działa', bot: 'Moje pieniądze' };

// ---------- Rynek ----------
const ORDER = { KUP: 0, BLISKO: 1, OBSERWUJ: 2, CZEKAJ: 3, 'SŁABA': 4, 'RYNEK SPADA': 5 };
const ranga = s => (coinList().find(c => c[0] === s) || [])[2] ?? null;
const wielka = s => { const r = ranga(s); return r !== null && r <= E.NAJWIEKSZE; };
// strefa dołka: BTC tańszy niż średnia cena, po której kupili go wszyscy posiadacze (dane z serwera)
const strefa = () => { const d = st.dolek, c = st.candles.BTC?.at(-1)?.[4]; return d && c ? { srednia: d.srednia, cena: c, w: c < d.srednia && !(st.reg?.trend ?? st.reg?.now), roz: d.srednia / c - 1 } : null; };
// próg KUP = wyższa z dwóch linii: najwyższe zamknięcie z 50 dni i średnia z 200 dni. Bez wzrostu ceny sam opada.
function progKup(d) {
  const c = E.prepare(d).c.slice(), n = c.length; let e = E.prepare(d).e200[n - 1]; const licz = () => Math.max(e, ...c.slice(-50)), dzis = Math.max(e, ...c.slice(-51, -1));
  for (let k = 0; k < 30; k++) { c.push(c[n - 1]); e += (c[n - 1] - e) * 2 / 201; }
  return { dzis, zaMiesiac: licz() };
}
function dolekHtml() {
  const z = strefa(); if (!z || (st.reg?.trend ?? st.reg?.now)) return '';
  const n = x => `<b class="num nw">${pln(x)}</b>`, stopka = '<p class="sub">W 5 z 7 dawnych spadków takie raty dały lepszą cenę niż czekanie na KUP, w 2 taką samą. Po drodze cena spadała czasem jeszcze o ponad połowę, więc tylko pieniądze, których długo nie ruszysz.</p>';
  return z.w ? `<div class="verdict v-KUP dolek"><div class="vh"><div class="vi">${ic('down')}</div><div class="big">Kupuj ratami</div></div>
    <p>Trend jest jeszcze spadkowy, ale bitcoin jest w strefie dołka: kosztuje mniej, niż średnio zapłacili za niego wszyscy posiadacze (${n(z.srednia)}). Raz w tygodniu dostaniesz na WhatsAppie wiadomość o racie: <b>1/20 kwoty</b>, którą przeznaczasz na BTC. Napiszę też, kiedy raty sprzedać.</p>${stopka}</div>`
    : `<div class="card dolek"><h3>${z.roz > -0.1 ? 'Blisko strefy dołka' : 'Do strefy dołka daleko'}</h3><p>Zaczyna się poniżej ${n(z.srednia)}. Tyle średnio zapłacili za bitcoina wszyscy posiadacze. Gdy cena spadnie niżej, napiszę na WhatsAppie, żeby kupić pierwszą ratę.</p>${stopka}</div>`;
}
// panika całego rynku: jedyny moment, gdy kupno „na dwa dni” ma przewagę; po terminie sprzedaży karta znika
const wPanice = s => !!st.panika?.monety.some(([m]) => m === s); // moneta z listy paniki: jej karta zastępuje „nie kupuj”
function panikaHtml() {
  const p = st.panika; if (!p) return '';
  const zostalo = p.doo - Date.now(), swieze = Date.now() - p.t < 3 * 3600e3;
  return `<div class="verdict v-KUP dolek panika"><div class="vh"><div class="vi">${ic(swieze ? 'up' : 'clock')}</div><div class="big">${swieze ? 'Kup dziś, sprzedaj pojutrze' : 'Trzymaj do sprzedaży'}</div></div>
    <p>${swieze ? 'Leci cały rynek naraz, a po takich chwilach zwykle odbija. Kup po równo' : 'Na nowe kupno jest już za późno. Jeśli kupiłeś po sygnale paniki, trzymaj'}: <b>${p.monety.map(([s]) => esc(s)).join(', ')}</b>.</p>
    <p>Sprzedaż: <b class="nw">${new Date(p.doo).toLocaleString('pl-PL', { weekday: 'long', hour: '2-digit', minute: '2-digit' })}</b> (za ${czasPracy(zostalo)}). Napiszę na WhatsAppie.</p>
    <p class="sub">${swieze ? 'Kupuj na Revolut X, w zwykłym Revolucie prowizja zjada cały zysk. ' : ''}Od 2023 roku 26 takich chwil: średnio +2,9%, 19 razy na plusie, najgorzej −7%. Wcześniej zdarzało się i −15%.</p></div>`;
}
function regimeHtml() {
  const g = st.reg; if (!g) return '<div class="skel"></div>';
  const prog = Math.max(0, Math.min(1, g.price / g.e200));
  if (g.now) return `<div class="regime ok"><div class="rh"><div class="ri">${ic('up')}</div><div><h3>Rynek rośnie. Sygnały KUP są aktywne.</h3>
    <p>Bitcoin (${pln(g.price)}) jest nad rosnącą średnią 200-dniową. W takich warunkach strategia zarabiała.</p></div></div>
    <button class="btn ghost" data-v="btc">Szczegóły ${ic('chev')}</button></div>`;
  if (g.trend) return `<div class="regime bad"><div class="rh"><div class="ri">${ic('pause')}</div><div><h3>${st.panika ? 'Nic więcej nie kupuj.' : 'Wstrzymaj się z kupnem.'}</h3>
    <p>Bitcoin jest w trendzie wzrostowym, ale z rynku krypto odpływają dolary (stablecoiny ${pct(g.doplyw.zmiana)} w 30 dni).</p></div></div>
    <button class="btn ghost" data-v="btc">Szczegóły ${ic('chev')}</button></div>`;
  const below = g.price < g.e200;
  return `<div class="regime bad"><div class="rh"><div class="ri">${ic('bear')}</div><div><h3>Rynek w trendzie spadkowym. ${st.panika ? 'Nic więcej nie kupuj.' : 'Nie kupuj.'}</h3>
    <p>${below ? `Bitcoin jest ${pct(1 - g.price / g.e200, false)} poniżej średniej 200-dniowej.` : 'Bitcoin jest nad średnią 200-dniową, ale ona wciąż opada.'} Czekamy na odwrócenie trendu.${strefa()?.w ? ' Wyjątek: BTC jest w strefie dołka i można go kupować ratami.' : ''}</p></div></div>
    <button class="btn ghost" data-v="btc">Śledź odwrócenie ${ic('chev')}</button>
    <div class="mwrap"><div class="mlabel"><span>${(prog * 100).toFixed(0)}% drogi do średniej 200-dniowej</span><span class="num">${Math.round(g.e200).toLocaleString('pl-PL')} $</span></div><div class="meter"><i style="width:${(prog * 100).toFixed(1)}%"></i></div></div></div>`;
}
function marketRows() {
  return Object.entries(st.res).filter(([s]) => coinList().some(c => c[0] === s))
    .sort(([, a], [, b]) => (ORDER[a.state] - ORDER[b.state]) || (ORDER[a.state] < 4 ? a.dist - b.dist : b.score - a.score));
}
function renderMarket() {
  const all = marketRows(), rows = all.filter(([, r]) => st.filter === 'all' || r.state === st.filter);
  const cnt = k => all.filter(([, r]) => r.state === k).length;
  const held = new Set(st.pos.map(p => p.sym));
  const info = r => r.state === 'BLISKO' || r.state === 'CZEKAJ' ? 'do wybicia ' + pct(r.dist, false) : 'siła ' + r.score;
  const empty = `<div class="empty">${!st.loadedAt ? 'Pobieram wykresy…' : st.filter === 'KUP' ? 'Teraz nie ma żadnego sygnału KUP. To normalne: strategia kupuje rzadko i tylko w mocnym trendzie.' : 'Brak monet w tej grupie.'}</div>`;
  const mobile = rows.map(([s, r]) => `<button class="row-coin" data-sym="${esc(s)}">${logo(s)}
      <span><span class="nm">${esc(s)}${held.has(s) ? '<span class="held">masz</span>' : ''}</span>
      <span class="meta"><span class="px num${flash(s)}">${pln(r.price)}</span><span class="num ${cls(r.chg7)}">7d ${pct(r.chg7)}</span><span class="num m30 ${cls(r.chg30)}">30d ${pct(r.chg30)}</span></span></span>
      <span class="right">${tag(r.state)}<small class="num">${info(r)}</small></span></button>`).join('');
  const table = `<table class="tbl"><thead><tr><th>#</th><th class="l">Moneta</th><th>Cena</th><th>7 dni</th><th class="c-30">30 dni</th><th>30 dni wykres</th><th>Sygnał</th><th>Siła</th><th class="c-dist">Do wybicia</th></tr></thead><tbody>
    ${rows.map(([s, r], i) => `<tr class="r" data-sym="${esc(s)}"><td>${i + 1}</td>
      <td class="l"><div class="mc">${logo(s)}<div><b>${esc(s)}${held.has(s) ? '<span class="held">masz</span>' : ''}</b><small>${esc(nameOf(s))}</small></div></div></td>
      <td class="num${flash(s)}"><b>${pln(r.price)}</b></td><td class="num ${cls(r.chg7)}">${pct(r.chg7)}</td><td class="num c-30 ${cls(r.chg30)}">${pct(r.chg30)}</td>
      <td>${spark(st.candles[s])}</td><td>${tag(r.state)}</td><td class="num">${r.score}</td><td class="num mute c-dist">${r.dist > 0 && r.regOk ? pct(r.dist, false) : '–'}</td></tr>`).join('')}
    </tbody></table>`;
  const tot = all.length || 1, seg = [['KUP', cnt('KUP'), 'var(--buy)'], ['Blisko', cnt('BLISKO'), 'var(--warn)'], ['Obserwuj', cnt('OBSERWUJ'), 'var(--blue)'], ['Czekaj', cnt('CZEKAJ'), '#5b6270'], ['Słabe / spadek', cnt('SŁABA') + cnt('RYNEK SPADA'), '#2c3038']];
  let acc = 0; const C = 2 * Math.PI * 46;
  const donut = `<svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="46" fill="none" stroke="#1d2027" stroke-width="14"/>${seg.map(([, n, col]) => { const l = n / tot * C; const o = `<circle cx="60" cy="60" r="46" fill="none" stroke="${col}" stroke-width="14" stroke-dasharray="${l} ${C - l}" stroke-dashoffset="${-acc}" transform="rotate(-90 60 60)"/>`; acc += l; return o; }).join('')}
    <text x="60" y="56" text-anchor="middle" fill="var(--mute)" font-size="11" font-weight="600">KUP</text><text x="60" y="78" text-anchor="middle" fill="var(--ink)" font-size="24" font-weight="800">${cnt('KUP')}</text></svg>`;
  const btc = st.res.BTC;
  $('#v-market').innerHTML = `<div class="grid-m"><div>
      ${panikaHtml()}${regimeHtml()}
      <div class="filters">${[['all', `Wszystkie (${all.length})`], ['KUP', `Kup (${cnt('KUP')})`], ['BLISKO', `Blisko (${cnt('BLISKO')})`], ['OBSERWUJ', `Obserwuj (${cnt('OBSERWUJ')})`]].map(([f, l]) => `<button class="chip ${st.filter === f ? 'on' : ''}" data-f="${f}">${l}</button>`).join('')}</div>
      ${rows.length ? `<div class="list">${mobile}</div><div class="card tblwrap">${table}</div>` : empty}
      <p class="upd">${st.loadedAt ? `Dane: Binance · kurs USD/PLN ${st.rate.toFixed(3)} · odświeżono ${new Date(st.loadedAt).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })}` : ''}</p>
    </div>
    <aside class="aside">
      <div class="card"><h3>Przegląd rynku</h3><div class="donut">${donut}<div class="legend2">${seg.map(([l, n, col]) => `<span><i style="background:${col}"></i>${l}<b class="num" style="margin-left:auto">${n}</b></span>`).join('')}</div></div></div>
      ${btc ? `<button class="card" data-v="btc" style="text-align:left;width:100%;cursor:pointer"><h3>Bitcoin</h3><div class="mini">${logo('BTC')}<div><div class="px num">${pln(btc.price)}</div><span class="num ${cls(btc.chg7)}">7 dni ${pct(btc.chg7)}</span></div><span style="margin-left:auto;width:110px">${spark(st.candles.BTC, 60)}</span></div></button>` : ''}
      <div class="card"><h3>Twoje pozycje</h3><p class="sub" style="margin:0">${st.pos.length ? `${st.pos.length} z 6 · ` : 'Brak · '}<a href="#wallet">otwórz portfel</a></p></div>
    </aside></div>`;
}

// ---------- Moneta ----------
function verdictHtml(s, r, p) {
  const cs = st.stats?.coins?.[s], pool = st.stats?.pool;
  const hold = cs?.medDaysWin || pool?.medDaysWin || 30;
  if (p) {
    const x = r.pos, label = x.phase === 'noc' ? 'NOC' : x.state;
    const txt = x.phase === 'noc' ? 'Dzień zamknął się pod stopem. Nic nie rób w nocy – o 9:00 dostaniesz jasną decyzję: sprzedać czy trzymać.'
      : { SPRZEDAJ: 'Sprzedaj teraz.', UWAGA: 'Trzymaj, ale uważaj.', TRZYMAJ: 'Trend trwa. Trzymaj pozycję.' }[x.state];
    return `<div class="verdict v-${x.state}"><div class="vh"><div class="vi">${ic(x.phase === 'noc' ? 'moon' : STATE_IC[x.state])}</div><div class="big">${label === 'NOC' ? 'Decyzja o 9:00' : label}</div></div><p>${txt}</p>
      ${x.reasons.length ? `<ul>${x.reasons.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
      <div class="tiles">
        <div><b class="num ${cls(x.pl)}">${pct(x.pl)}</b><span>wynik po opłatach${p.amountPln ? ` (${zl(p.amountPln * x.pl)})` : ''}</span></div>
        <div><b class="num">${pln(x.stop)}</b><span>stop – sprzedaj, jeśli dzień zamknie się poniżej</span></div>
        <div><b class="num">${pln(x.peak)}</b><span>najwyżej od zakupu</span></div>
        <div><b class="num">${days(x.days)}</b><span>w pozycji (zyskowne zwykle ~${weeks(hold)})</span></div>
      </div>${x.notes?.length ? `<p class="vnote">Informacyjnie: ${x.notes.map(esc).join('; ')}.</p>` : ''}</div>`;
  }
  const P = {
    KUP: ['KUP', `${r.liveKup ? 'Cena właśnie przebiła najwyższy poziom z 50 dni' : 'Dzień zamknął się na najwyższym poziomie od 50 dni'}, a cały rynek rośnie. ${pool ? `W przeszłości ${pct(pool.win, false)} takich sygnałów kończyło się zyskiem, a zyski były średnio ${(pool.avgWin / -pool.avgLoss).toFixed(1)}× większe niż straty.` : ''}`],
    BLISKO: ['BLISKO', `KUP pojawi się, gdy cena przebije <b class="num">${pln(r.trigger)}</b> (brakuje ${pct(r.dist, false)}). Wtedy od razu dostaniesz wiadomość na WhatsAppie.`],
    OBSERWUJ: ['OBSERWUJ', `${r.wybicie ? 'Cena przebiła najwyższy poziom z 50 dni' : `Do wybicia brakuje ${pct(r.dist, false)}`}, ale ta moneta nie należy do ${E.NAJWIEKSZE} największych na świecie według obrotów. W teście od 2024 roku kupowanie takich mniejszych monet przynosiło straty, dlatego nie dostaniesz tu sygnału KUP.`],
    CZEKAJ: ['CZEKAJ', `Trend jest w porządku, ale brakuje wybicia. ${wielka(s) ? 'KUP' : 'OBSERWUJ'} pojawi się powyżej <b class="num">${pln(r.trigger)}</b> (brakuje ${pct(r.dist, false)}).`],
    'SŁABA': ['NIE KUPUJ', `Cena jest pod średnią 200-dniową (${pln(r.e200)}), więc trend tej monety jest spadkowy.`],
    'RYNEK SPADA': ['NIE KUPUJ', st.reg?.trend ? 'Z rynku krypto odpływają dolary (stablecoiny). W teście kupowanie w takich okresach dawało gorsze wyniki. Poczekaj na zielony baner na ekranie Rynek.' : 'Bitcoin jest w trendzie spadkowym, a wtedy prawie wszystkie kryptowaluty spadają razem z nim. Poczekaj na zielony baner na ekranie Rynek.'],
  }[r.state];
  const vcls = r.state === 'KUP' ? 'KUP' : ['BLISKO', 'OBSERWUJ'].includes(r.state) ? r.state : 'x';
  const sizing = st.set.capital ? (() => { const stopD = 1 - r.stopIfBuy / r.closePrice, amt = Math.min(st.set.capital * 0.02 / stopD, st.set.capital / 4);
    return `<div class="wide"><b class="num gold">${zl(amt)}</b><span>ile kupić – na stopie stracisz najwyżej ${zl(amt * stopD)} (2% kapitału)</span></div>`; })()
    : `<div class="wide"><b>Ile kupić?</b><span>wpisz swój kapitał w „Jak to działa” → Ustawienia</span></div>`;
  return `<div class="verdict v-${vcls}"><div class="vh"><div class="vi">${ic(STATE_IC[P[0]] || 'pause')}</div><div class="big">${P[0]}</div></div><p>${P[1]}</p>
    ${r.why.length ? `<ul>${r.why.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
    ${r.state === 'KUP' || r.state === 'BLISKO' ? `<div class="tiles">
      <div><b class="num">${pln(r.stopIfBuy)}</b><span>stop startowy (${pct(r.stopIfBuy / r.closePrice - 1)})</span></div>
      <div><b class="num">~${weeks(hold)}</b><span>typowy czas zyskownej transakcji</span></div>
      <div><b class="num up">${pct(cs?.avgWin ?? pool?.avgWin ?? .5)}</b><span>średni zysk udanych</span></div>
      <div><b class="num dn">${pct(cs?.avgLoss ?? pool?.avgLoss ?? -.14)}</b><span>średnia strata nieudanych</span></div>
      ${sizing}</div>` : ''}</div>`;
}
function renderCoin(s) {
  if (st.candles[s] && st.candles[s].length < 900 && !st.fullBusy?.[s]) { (st.fullBusy ??= {})[s] = 1; refreshCandles(s, true).then(() => { analyzeAll(); if (location.hash === '#coin-' + s) renderCoin(s); }).catch(() => {}); }
  const r = st.res[s] || (st.candles[s] && E.analyze(st.candles[s], st.reg, null, { ...opt(), wielka: wielka(s) }));
  const v = $('#v-coin');
  if (!r) { v.innerHTML = `<button class="back" data-back>${ic('back')}Wróć</button><div class="skel"></div>`; return; }
  const p = st.pos.find(x => x.sym === s), pr = p ? posRes(p) : r, cs = st.stats?.coins?.[s];
  v.innerHTML = `<button class="back" data-back>${ic('back')}Wróć</button>
    <div class="hero">${logo(s, 1)}<div><h1>${esc(nameOf(s))}<small>${esc(s)}</small></h1><span class="sub">Siła trendu ${r.score}/100</span></div>
      <div class="hp"><div class="price num${flash(s)}">${pln(r.price)}</div><span class="num ${cls(r.chg7)}">${pct(r.chg7)} (7 dni)</span></div></div>
    <div class="grid-c"><div class="col">
      ${!p && wPanice(s) && r.state !== 'KUP' ? panikaHtml() : s === 'BTC' && !p && strefa()?.w ? '' : verdictHtml(s, pr, p)}
      ${s === 'BTC' && !p ? dolekHtml() : ''}
      ${p ? `<button class="btn ${pr.pos.state === 'SPRZEDAJ' ? 'gold' : 'ghost'} wide" data-sell="${esc(p.id)}">Sprzedałem ${esc(s)}</button>` : (s === 'BTC' && strefa()?.w) || (wPanice(s) && r.state !== 'KUP') ? '' : `<button class="btn ${r.state === 'KUP' ? 'gold' : 'ghost'} wide" data-buy="${esc(s)}">Kupiłem ${esc(s)}</button>`}
      <div class="card chartcard"><div class="ch"><div class="chips">${[90, 180, 365, 900].map(n => `<button class="chip ${st.range === n ? 'on' : ''}" data-range="${n}">${n < 365 ? n + ' dni' : n === 365 ? '1 rok' : 'Wszystko'}</button>`).join('')}</div></div>
        <div class="fig" id="fig"><canvas id="chart"></canvas><div class="tip" id="tip"></div></div>
        <div class="legend"><span><i style="background:var(--blue)"></i>średnia 50 dni</span><span><i style="background:var(--warn)"></i>średnia 200 dni</span><span style="color:var(--buy)"><i class="d"></i>próg KUP</span>${s === 'BTC' && st.dolek ? '<span><i style="background:#c084fc"></i>średnia cena zakupu wszystkich</span>' : ''}${p ? '<span style="color:var(--sell)"><i class="d"></i>stop</span>' : ''}<span>▲ ▼ dawne kupna i sprzedaże</span></div>${(k => k && k.zaMiesiac < k.dzis * .995 ? `<p class="sub" style="margin:10px 0 0">Próg KUP to dziś <b class="num nw">${pln(k.dzis)}</b> i spada z czasem. Gdyby cena stała w miejscu, za miesiąc byłoby to ok. <b class="num nw">${pln(k.zaMiesiac)}</b>.</p>` : '')(r.state !== 'KUP' && wielka(s) && progKup(st.candles[s]))}</div>
    </div><div class="col">
      ${cs ? `<div class="card"><h3>Wehikuł czasu – strategia na ${esc(s)} od ${new Date(cs.since).getFullYear()}</h3>
        <p class="sub" style="margin:-4px 0 10px">Każdy dawny KUP i SPRZEDAJ, z opłatą ${String(st.set.feePct).replace('.', ',')}% (${st.set.platform === 'x' ? 'Revolut X' : 'zwykły Revolut'}).</p>
        <div class="stats"><div><b class="num">${cs.n}</b><span>transakcji</span></div><div><b class="num">${pct(cs.win, false)}</b><span>zyskownych</span></div><div><b class="num ${cls(cs.avg)}">${pct(cs.avg)}</b><span>średnio na transakcję</span></div>
          <div><b class="num ${cls(cs.total)}">${pct(cs.total)}</b><span>strategia łącznie</span></div><div><b class="num ${cls(cs.bh)}">${pct(cs.bh)}</b><span>kup i trzymaj</span></div><div><b class="num dn">${pct(cs.maxDD)}</b><span>najgorszy spadek</span></div></div></div>
      <div class="card"><h3>Ostatnie transakcje strategii</h3><table class="trades"><thead><tr><th>Kupno</th><th>Sprzedaż</th><th>Dni</th><th>Wynik</th></tr></thead><tbody>
        ${cs.trades.slice().reverse().map(t => `<tr><td>${dateStr(t.in)}</td><td>${t.open ? 'otwarta' : dateStr(t.out)}</td><td class="num">${t.days}</td><td class="num ${cls(t.ret)}">${pct(t.ret)}</td></tr>`).join('')}</tbody></table></div>` : ''}
    </div></div>`;
  drawChart(s, p ? pr : null, p);
}

// ---------- wykres świecowy z dotykiem ----------
let ro;
function drawChart(s, pr, p) {
  const cv = $('#chart'), fig = $('#fig'), tip = $('#tip'); if (!cv) return;
  let geo = null, hover = null;
  const draw = () => {
    const d = st.candles[s]; if (!d) return;
    const S = E.prepare(d), n = d.length, N = Math.min(st.range, n), from = n - N;
    const W = cv.clientWidth, H = cv.clientHeight, dpr = devicePixelRatio || 1;
    cv.width = W * dpr; cv.height = H * dpr; const g = cv.getContext('2d'); g.scale(dpr, dpr);
    const hi50 = i => Math.max(...S.c.slice(Math.max(0, i - 49), i));
    let lo = Infinity, hi = -Infinity;
    for (let i = from; i < n; i++) { lo = Math.min(lo, S.l[i]); hi = Math.max(hi, S.h[i]); }
    if (p && pr?.pos) { lo = Math.min(lo, pr.pos.stop); }
    const pad = { l: 6, r: W < 500 ? 58 : 76, t: 12, b: 24 };
    const x = i => pad.l + (i - from + .5) * (W - pad.l - pad.r) / N;
    const logS = hi / lo > 3, tf = v => logS ? Math.log(v) : v;
    const y = v => pad.t + (tf(hi) - tf(v)) / (tf(hi) - tf(lo)) * (H - pad.t - pad.b);
    geo = { S, from, n, N, x, y, pad, W, H };
    g.font = '500 11px Inter, sans-serif'; g.lineWidth = 1;
    for (let k = 0; k <= 4; k++) { const v = logS ? Math.exp(tf(lo) + (tf(hi) - tf(lo)) * k / 4) : lo + (hi - lo) * k / 4; const yy = Math.round(y(v)) + .5;
      g.strokeStyle = 'rgba(255,255,255,.06)'; g.beginPath(); g.moveTo(pad.l, yy); g.lineTo(W - pad.r, yy); g.stroke(); g.fillStyle = '#8a919c'; g.fillText(pln(v).replace(' zł', ''), W - pad.r + 8, yy + 4); }
    const months = new Set(); g.fillStyle = '#8a919c';
    for (let i = from; i < n; i++) { const dt = new Date(S.t[i]); const k = dt.getUTCFullYear() * 12 + dt.getUTCMonth();
      if (!months.has(k)) { months.add(k); if (months.size > 1 && (N < 400 || dt.getUTCMonth() % 3 === 0)) g.fillText(dt.toLocaleDateString('pl-PL', { month: 'short' }) + (dt.getUTCMonth() === 0 ? ' ' + String(dt.getUTCFullYear()).slice(2) : ''), x(i) - 8, H - 6); } }
    const bw = Math.max(1, (W - pad.l - pad.r) / N * .62);
    for (let i = from; i < n; i++) {
      const up = S.c[i] >= S.o[i]; g.strokeStyle = g.fillStyle = up ? '#22d47b' : '#ff4d5e';
      g.beginPath(); g.moveTo(x(i), y(S.h[i])); g.lineTo(x(i), y(S.l[i])); g.stroke();
      const a = y(Math.max(S.o[i], S.c[i])), b = y(Math.min(S.o[i], S.c[i])); g.fillRect(x(i) - bw / 2, a, bw, Math.max(1, b - a));
    }
    const line = (f, col, w = 1.8, dash = []) => { g.strokeStyle = col; g.lineWidth = w; g.setLineDash(dash); g.beginPath(); let on = false;
      for (let i = from; i < n; i++) { const v = f(i); if (!isFinite(v)) continue; on ? g.lineTo(x(i), y(v)) : g.moveTo(x(i), y(v)); on = true; } g.stroke(); g.setLineDash([]); };
    line(i => S.e50[i], '#5aa2ff'); line(i => S.e200[i], '#f5b83d'); line(i => i > 50 ? Math.max(hi50(i), S.e200[i]) : NaN, 'rgba(34,212,123,.75)', 1.5, [5, 4]);
    if (s === 'BTC' && st.dolek) line(i => st.dolek.mapa.get(S.t[i]) ?? (i === n - 1 ? st.dolek.srednia : NaN), '#c084fc', 1.8);
    const label = (v, col, txt) => { const yy = y(v); g.fillStyle = col; const w = g.measureText(txt).width + 10; g.fillRect(W - pad.r + 2, yy - 9, Math.min(w, pad.r - 2), 18); g.fillStyle = '#07080a'; g.font = '700 10.5px Inter'; g.fillText(txt, W - pad.r + 6, yy + 4); g.font = '500 11px Inter, sans-serif'; };
    if (p && pr?.pos) { const yy = y(pr.pos.stop); g.strokeStyle = '#ff4d5e'; g.lineWidth = 1.5; g.setLineDash([6, 4]); g.beginPath(); g.moveTo(pad.l, yy); g.lineTo(W - pad.r, yy); g.stroke(); g.setLineDash([]);
      label(pr.pos.stop, '#ff4d5e', 'STOP');
      const bi = S.t.findIndex(t => t + 864e5 > p.date); if (bi >= from) { g.fillStyle = '#f3f4f6'; g.beginPath(); g.arc(x(bi), y(p.priceUsd), 5, 0, 7); g.fill(); } }
    const cs = st.stats?.coins?.[s];
    cs?.trades.forEach(t => { const bi = S.t.indexOf(t.in); if (bi >= from) { g.fillStyle = '#22d47b'; g.beginPath(); g.moveTo(x(bi), y(S.l[bi]) + 6); g.lineTo(x(bi) - 5, y(S.l[bi]) + 14); g.lineTo(x(bi) + 5, y(S.l[bi]) + 14); g.fill(); }
      const so = t.out && S.t.indexOf(t.out); if (so >= from) { g.fillStyle = '#ff4d5e'; g.beginPath(); g.moveTo(x(so), y(S.h[so]) - 6); g.lineTo(x(so) - 5, y(S.h[so]) - 14); g.lineTo(x(so) + 5, y(S.h[so]) - 14); g.fill(); } });
    // ostatnia cena
    const lp = S.c[n - 1]; g.strokeStyle = 'rgba(232,191,92,.6)'; g.lineWidth = 1; g.setLineDash([2, 3]); g.beginPath(); g.moveTo(pad.l, y(lp)); g.lineTo(W - pad.r, y(lp)); g.stroke(); g.setLineDash([]);
    label(lp, '#e8bf5c', pln(lp).replace(' zł', ''));
    if (hover != null && hover >= from && hover < n) { const xx = x(hover); g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1; g.beginPath(); g.moveTo(xx, pad.t); g.lineTo(xx, H - pad.b); g.stroke();
      tip.style.opacity = 1; tip.style.left = Math.max(60, Math.min(W - 60, xx)) + 'px'; tip.style.top = Math.max(50, y(S.h[hover])) + 'px';
      tip.innerHTML = `<b class="num">${pln(S.c[hover])}</b>${new Date(S.t[hover]).toLocaleDateString('pl-PL', { day: 'numeric', month: 'short', year: 'numeric' })} · <span class="${cls(S.c[hover] - S.o[hover])}">${pct(S.c[hover] / S.o[hover] - 1)}</span>`; }
    else tip.style.opacity = 0;
  };
  const move = e => { if (!geo) return; const r = cv.getBoundingClientRect(); const px = e.clientX - r.left;
    hover = Math.round(geo.from + (px - geo.pad.l) / ((geo.W - geo.pad.l - geo.pad.r) / geo.N) - .5); draw(); };
  fig.onpointermove = move; fig.onpointerdown = move; fig.onpointerleave = () => { hover = null; draw(); };
  ro?.disconnect(); ro = new ResizeObserver(draw); ro.observe(cv);
}

// ---------- Odwrócenie rynku ----------
let roB;
function btcModel() {
  const d = st.candles.BTC; if (!d) return null;
  const S = E.prepare(d), n = d.length, i = n - 1, price = d[i][4];
  const e200 = S.e200[i], rising = e200 > S.e200[i - 20];
  const pace = (S.c[i] / S.c[i - 28]) ** (7 / 28) - 1;
  const sim = g => { const e = S.e200.slice(0, n), c = S.c.slice(0, n); const path = [];
    for (let k = 1; k <= 730; k++) { const p = c[c.length - 1] * (1 + g) ** (1 / 7); const ne = e[e.length - 1] + (p - e[e.length - 1]) * 2 / 201;
      c.push(p); e.push(ne); path.push([d[i][0] + k * 864e5, p, ne]);
      if (p > ne && ne > e[e.length - 21]) return { days: k, price: p, path }; }
    return { days: null, path }; };
  const scen = [[0.02, '2% / tydzień'], [0.01, '1% / tydzień'], [0.005, '0,5% / tydzień']].map(([g, l]) => ({ g, l, ...sim(g) }));
  const paceSim = pace > 0.001 ? sim(pace) : null;
  const on = S.t.map((t, k) => k > 220 && S.c[k] > S.e200[k] && S.e200[k] > S.e200[k - 20]);
  let since = null; for (let k = i; k > 220; k--) { if (on[k]) break; since = k; }
  return { S, n, i, price, e200, rising, pace, scen, paceSim, on, since, gap: e200 / price - 1, slope: (e200 / S.e200[i - 7] - 1) };
}
function renderBtc() {
  const v = $('#v-btc'); const M = btcModel();
  if (!M) { v.innerHTML = '<div class="skel"></div>'; return; }
  const ok1 = M.price > M.e200, ok2 = M.rising, dop = st.reg?.doplyw, ok3 = !dop || dop.ok, now = ok1 && ok2 && ok3, sinceDays = M.since ? M.i - M.since : 0;
  const dfmt = t => new Date(t).toLocaleDateString('pl-PL', { day: 'numeric', month: 'short', year: 'numeric' });
  const prog = Math.min(1, M.price / M.e200);
  v.innerHTML = `<button class="back" data-back>${ic('back')}Wróć</button>
    <div class="hero">${logo('BTC', 1)}<div><h1>Bitcoin<small>BTC</small></h1><span class="sub">Na żywo · odświeżanie co 30 s</span></div>
      <div class="hp"><div class="price num${flash('BTC')}">${pln(M.price)}</div><span class="num mute">${Math.round(M.price).toLocaleString('pl-PL')} $</span></div></div>
    <div class="grid-c"><div class="col">
      <div class="verdict v-${now ? 'KUP' : 'x'}"><div class="vh"><div class="vi">${ic(now ? 'up' : 'clock')}</div><div class="big">${now ? 'Rynek rośnie' : 'Jeszcze nie'}</div></div>
        <p>${now ? 'Wszystkie warunki są spełnione – sygnały KUP są aktywne.' : `${sinceDays ? `Trend spadkowy trwa od ${sinceDays} dni. ` : ''}Sygnały KUP wrócą, gdy ${dop ? 'wszystkie' : 'oba'} warunki będą spełnione:`}</p>
        <ul class="checks"><li class="${ok1 ? 'yes' : 'no'}"><span class="ci">${ic(ok1 ? 'check' : 'x')}</span><span>Bitcoin nad średnią 200-dniową (${Math.round(M.e200).toLocaleString('pl-PL')} $)${ok1 ? '' : ` – brakuje <b class="num">${pct(M.gap, false)}</b>`}</span></li>
          <li class="${ok2 ? 'yes' : 'no'}"><span class="ci">${ic(ok2 ? 'check' : 'x')}</span><span>Średnia 200-dniowa rośnie${ok2 ? '' : ` – teraz spada o ${pct(-M.slope, false)} tygodniowo`}</span></li>
          ${dop ? `<li class="${ok3 ? 'yes' : 'no'}"><span class="ci">${ic(ok3 ? 'check' : 'x')}</span><span>Na rynek dopływają dolary (stablecoiny z 30 dni: <b class="num">${pct(dop.zmiana)}</b>)</span></li>` : ''}</ul>
        <div style="margin-top:14px"><div class="mlabel"><span>${(prog * 100).toFixed(0)}% drogi do średniej</span></div><div class="meter ${now ? 'ok' : ''}" style="height:12px;margin-top:6px"><i style="width:${(prog * 100).toFixed(1)}%"></i></div></div></div>
      ${now ? '' : `<div class="card"><h3>Kiedy może wrócić KUP?</h3><p class="sub" style="margin:-4px 0 6px">To nie prognoza, tylko rachunek: jeśli Bitcoin będzie rósł w stałym tempie${dop ? ' i wrócą dolary' : ''}:</p>
        <table class="trades"><thead><tr><th>Tempo wzrostu</th><th>Za ile</th><th>Kiedy</th><th>Cena BTC</th></tr></thead><tbody>
        ${M.scen.map(x => `<tr><td>${x.l}</td><td class="num">${x.days ? weeks(x.days) : '> 2 lata'}</td><td>${x.days ? dfmt(x.path[x.days - 1][0]) : '–'}</td><td class="num">${x.days ? Math.round(x.price / 1000) + ' tys. $' : '–'}</td></tr>`).join('')}</tbody></table>
        <p class="sub" style="margin:10px 0 0">Tempo z ostatnich 4 tygodni: <b class="num ${cls(M.pace)}">${pct(M.pace)}</b> tygodniowo${M.paceSim?.days ? ` – gdyby się utrzymało, KUP wróciłby ok. ${dfmt(M.paceSim.path[M.paceSim.days - 1][0])}` : ' – w tym tempie KUP nie wróci'}. Zwykłe korekty trwały 1–3 miesiące, bessy (2018, 2022, 2025–26) 10–14 miesięcy.</p></div>`}
    </div><div class="col">
      <div class="card chartcard"><h3>Ostatni rok${now ? '' : ' + scenariusze'}</h3><div class="fig"><canvas id="btcChart"></canvas></div>
        <div class="legend"><span><i style="background:var(--ink)"></i>Bitcoin</span><span><i style="background:var(--warn)"></i>średnia 200 dni</span>${now ? '' : '<span style="color:var(--buy)"><i class="d"></i>scenariusze</span>'}<span><i style="background:rgba(34,212,123,.35);height:8px"></i>okresy wzrostów</span></div></div>
    </div></div>`;
  const cv = $('#btcChart');
  const draw = () => {
    const W = cv.clientWidth, H = cv.clientHeight, dpr = devicePixelRatio || 1; cv.width = W * dpr; cv.height = H * dpr;
    const g = cv.getContext('2d'); g.scale(dpr, dpr);
    const back = 365, from = M.n - back, S = M.S;
    const fut = now ? [] : M.scen.map(x => x.path.slice(0, (x.days || 240) + 10));
    const N = back + (now ? 0 : Math.max(...fut.map(p => p.length)));
    let lo = Infinity, hi = -Infinity;
    for (let k = from; k < M.n; k++) { lo = Math.min(lo, S.c[k], S.e200[k]); hi = Math.max(hi, S.c[k], S.e200[k]); }
    fut.forEach(p => p.forEach(([, a, b]) => { hi = Math.max(hi, a, b); lo = Math.min(lo, a, b); })); lo *= .95; hi *= 1.03;
    const pad = { l: 6, r: 56, t: 10, b: 22 };
    const x = k => pad.l + k * (W - pad.l - pad.r) / N, y = v => pad.t + (Math.log(hi) - Math.log(v)) / (Math.log(hi) - Math.log(lo)) * (H - pad.t - pad.b);
    g.font = '500 11px Inter, sans-serif';
    for (let q = 0; q <= 4; q++) { const v2 = Math.exp(Math.log(lo) + (Math.log(hi) - Math.log(lo)) * q / 4); g.strokeStyle = 'rgba(255,255,255,.06)'; g.beginPath(); g.moveTo(pad.l, y(v2)); g.lineTo(W - pad.r, y(v2)); g.stroke(); g.fillStyle = '#8a919c'; g.fillText(Math.round(v2 / 1000) + 'k $', W - pad.r + 6, y(v2) + 4); }
    for (let k = from; k < M.n; k++) if (M.on[k]) { g.fillStyle = 'rgba(34,212,123,.08)'; g.fillRect(x(k - from), pad.t, x(1) - x(0) + .5, H - pad.t - pad.b); }
    const xNow = x(back - 1); g.strokeStyle = 'rgba(255,255,255,.25)'; g.setLineDash([2, 3]); g.beginPath(); g.moveTo(xNow, pad.t); g.lineTo(xNow, H - pad.b); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#8a919c'; g.fillText('dziś', xNow - 26, H - 6);
    const line = (pts, col, w = 2, dash = []) => { g.strokeStyle = col; g.lineWidth = w; g.setLineDash(dash); g.beginPath(); pts.forEach(([k, v2], j) => j ? g.lineTo(x(k), y(v2)) : g.moveTo(x(k), y(v2))); g.stroke(); g.setLineDash([]); };
    const hist = [], em = []; for (let k = from; k < M.n; k++) { hist.push([k - from, S.c[k]]); em.push([k - from, S.e200[k]]); }
    line(em, '#f5b83d', 2); line(hist, '#f3f4f6', 1.8);
    fut.forEach((p, j) => { const al = [.95, .65, .4][j];
      line(p.map(([, a], k) => [back + k, a]), `rgba(34,212,123,${al})`, 1.6, [5, 4]); line(p.map(([, , b], k) => [back + k, b]), `rgba(245,184,61,${al * .7})`, 1.2, [2, 4]);
      const sc = M.scen[j]; if (sc.days) { const k = back + sc.days - 1; g.fillStyle = `rgba(34,212,123,${al})`; g.beginPath(); g.arc(x(k), y(sc.price), 4.5, 0, 7); g.fill(); } });
    g.fillStyle = '#e8bf5c'; g.beginPath(); g.arc(xNow, y(M.price), 5, 0, 7); g.fill();
  };
  roB?.disconnect(); roB = new ResizeObserver(draw); roB.observe(cv);
}

// ---------- Portfel ----------
function renderWallet() {
  const sells = [];
  const srv = !st.pos.length || st.srv === true && waZle() ? '' : st.srv === true
    ? `<div class="srv ok"><span class="si">${ic('check')}</span><div><b>Pilnowanie włączone</b><div class="sub">Sprawdzam pozycje co minutę i piszę na WhatsAppie, także gdy aplikacja jest zamknięta.</div></div></div>`
    : st.srv === false ? `<div class="srv bad"><b>Serwer Sygnału nie odpowiada</b><div class="sub">Pozycje są pilnowane tylko przy otwartej aplikacji. Jeśli serwera jeszcze nie ma, wpisz na VPS:</div><div class="cmd">curl -fsSL https://raw.githubusercontent.com/lewym90/sygnal/main/serwer/install.sh | sudo bash</div><div class="btnrow"><button class="btn ghost" id="copyCmd">Kopiuj komendę</button><button class="btn ghost" id="resync">Sprawdź ponownie</button></div></div>` : '';
  const cards = st.pos.map(p => {
    const r = posRes(p);
    if (!r) return `<div class="pos"><div class="hd">${logo(p.sym)}<b>${esc(p.sym)}</b></div><div class="skel" style="height:40px"></div></div>`;
    const x = r.pos; if (x.state === 'SPRZEDAJ') sells.push(p.sym);
    const lbl = x.phase === 'noc' ? 'UWAGA' : x.state;
    return `<div class="pos s-${x.state}"><div class="hd">${logo(p.sym)}<div><b>${esc(nameOf(p.sym))}</b><div class="sub">${esc(p.sym)}</div></div>${tag(lbl)}</div>
      <div class="pl num ${cls(x.pl)}">${pct(x.pl)}${p.amountPln ? `<small>${x.pl >= 0 ? '+' : ''}${zl(p.amountPln * x.pl)}</small>` : ''}</div>
      <div class="det"><div>Kupione<b class="num">${pln(p.priceUsd)}</b></div><div>Teraz<b class="num${flash(p.sym)}">${pln(r.price)}</b></div><div>Stop<b class="num">${pln(x.stop)}</b></div></div>
      <ul>${(x.reasons.length ? x.reasons : ['Trend trwa, stop podąża za ceną.']).map(t => `<li>${esc(t)}</li>`).join('')}</ul>
      <div class="btnrow"><button class="btn ghost" data-sym="${esc(p.sym)}">Szczegóły</button><button class="btn ${x.state === 'SPRZEDAJ' ? 'gold' : 'ghost'}" data-sell="${esc(p.id)}">Sprzedałem</button></div></div>`;
  }).join('');
  document.querySelectorAll('.badge').forEach(b => { b.hidden = !sells.length; b.textContent = sells.length; });
  const tot = st.hist.reduce((a, h) => a + (h.amountPln ? h.amountPln * h.ret : 0), 0);
  $('#v-wallet').innerHTML = `${srv}
    <h2 class="sec">Otwarte pozycje${st.pos.length ? ` (${st.pos.length}/6)` : ''}</h2>
    ${st.pos.length ? `<div class="posgrid">${cards}</div>` : '<div class="empty">Nie masz zapisanych pozycji.<br>Gdy coś kupisz, otwórz monetę i naciśnij „Kupiłem” – od tej chwili pilnuję momentu sprzedaży.</div>'}
    <h2 class="sec">Historia sprzedanych</h2>
    ${st.hist.length ? `<div class="card"><table class="trades"><thead><tr><th>Moneta</th><th>Kupione</th><th>Sprzedane</th><th>Wynik</th></tr></thead><tbody>${st.hist.slice().reverse().map(h => `<tr><td>${esc(h.sym)}</td><td>${dateStr(h.date)}</td><td>${dateStr(h.sold)}</td><td class="num ${cls(h.ret)}">${pct(h.ret)}${h.amountPln ? ` · ${zl(h.amountPln * h.ret)}` : ''}</td></tr>`).join('')}</tbody></table>${tot ? `<div class="total"><span>Suma</span><span class="num ${cls(tot)}">${tot > 0 ? '+' : ''}${zl(tot)}</span></div>` : ''}</div>` : '<div class="empty">Jeszcze nic nie sprzedałeś.</div>'}`;
}
// ---------- Boty na próbę ----------
const zl2 = x => { const v = Math.abs(x) < 0.005 ? 0 : x; return (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toLocaleString('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' }) + '\u00a0zł'; };
const pct2 = x => { const v = Math.abs(x) < 0.00005 ? 0 : x; return (v > 0 ? '+' : v < 0 ? '−' : '') + (Math.abs(v) * 100).toLocaleString('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%'; };
const masz = x => zl2(x).replace('+', ''), wplata = q => q.toLocaleString('pl-PL', { useGrouping: 'always' }) + '\u00a0zł', bezZl = x => x.replace('\u00a0zł', ''), zn2 = x => cls(Math.round(x * 100));
const tytulBota = () => st.bot?.warianty?.find(x => x.id === location.hash.slice(5))?.nazwa || TITLES.bot;
const toBot = () => /^#bot(-|$)/.test(location.hash);
async function loadBot() {
  if (st.botBusy) return; st.botBusy = true;
  try { const r = await fetch(SERWER + '/bot', { signal: AbortSignal.timeout(15000) }); st.bot = r.status === 404 ? { brak: true } : r.ok ? await r.json() : { off: true }; } catch { st.bot = { off: true }; }
  st.botBusy = false; if (toBot()) renderBot();
}
// co bot trzyma w tej chwili: kupione monety albo gra na wzrost/spadek, z ceną wejścia, a przy BTC i ETH także kurs monety
const cenaM = (c, w) => c.toLocaleString('pl-PL', { maximumSignificantDigits: 5, useGrouping: 'always' }) + '\u00a0' + (w === 'EUR' ? '€' : '$');
function kurs15(s) {
  const k = (st.k15 ??= {})[s]; if (k && (k.trwa || Date.now() - k.t < 5 * 60e3)) return k.d;
  st.k15[s] = { t: 0, d: k?.d, trwa: true };
  fetch(`${API}/klines?symbol=${s}USDT&interval=15m&limit=672`).then(r => r.ok ? r.json() : Promise.reject()).then(x => { st.k15[s] = { t: Date.now(), d: x.map(y => [y[0], +y[4]]) }; if (location.hash.startsWith('#bot-')) renderBot(); }).catch(() => { st.k15[s] = { t: Date.now() - 4 * 60e3, d: k?.d }; });
  return k?.d;
}
function kursWykres(s, we, od, teraz, cena) {
  const d0 = kurs15(s); if (!d0) return ''; const T0 = Math.max(Math.min(od - 6 * GODZ, teraz - DOBA), d0[0][0]), d = [...d0.filter(x => x[0] >= T0 && x[0] < teraz), [teraz, cena]]; if (d.length < 5) return '';
  const ys = [we, ...d.map(x => x[1])], lo = Math.min(...ys), r = Math.max(...ys) - lo || 1, X = t => Math.max(0, Math.min(1, (t - T0) / (teraz - T0))) * 100, Y = c => 92 - (c - lo) / r * 84;
  return `<div class="kursw"><svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="Kurs ${esc(s)} i cena wejścia bota"><line x1="0" x2="100" y1="${Y(we)}" y2="${Y(we)}" stroke="rgba(255,255,255,.35)" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/><polyline points="${d.map(([t, c]) => X(t).toFixed(2) + ',' + Y(c).toFixed(2)).join(' ')}" fill="none" stroke="var(--blue)" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>${od >= T0 ? `<i style="left:${X(od)}%;top:${Y(we)}%"></i>` : ''}</div><div class="podwykr"><span>kurs ${esc(s)}</span><span>${od >= T0 ? 'kropka: tu bot wszedł' : 'przerywana linia: cena wejścia'}</span><span>teraz</span></div>`;
}
function trzymaHtml(v, teraz) {
  if (!v.gra) return ''; const r = rodz(v), wyk = ['trend', 'duet', 'kraken', 'btc'].includes(r), reszta = v.graIle - v.gra.length;
  const co = { K: 'kupione', W: 'gra na wzrost', D: 'gra na spadek' };
  return `<div class="card trzyma"><h3>Co trzyma teraz</h3>${v.gra.length ? v.gra.map(([m, t, we, c, kw, z, od, w]) => `<div class="tw"><div class="tg"><span><b>${esc(m)}</b> <em class="${t === 'D' ? 'dn' : 'up'}">${co[t]}</em></span><b class="num ${zn2(z)}">${zl2(z)}</b></div>
      <p>${t === 'K' ? 'Kupił' : 'Wszedł'} ${od > 1e12 ? kiedyPL(od) + ' ' : ''}po ${cenaM(we, w)}, teraz ${cenaM(c, w)} <span class="nw">(${pct2(c / we - 1)})</span>. Gra za ${masz(kw)}.</p>${wyk && ['BTC', 'ETH'].includes(m) && t !== 'K' || r === 'btc' ? kursWykres(m, we, od, teraz, c) : ''}</div>`).join('')
      + (reszta > 0 ? `<p class="sub">I jeszcze ${odm(reszta, 'moneta', 'monety', 'monet')}.</p>` : '') + (v.gra.some(x => x[1] === 'D') ? '<p class="sub">Gra na spadek zarabia, gdy cena spada, a traci, gdy rośnie.</p>' : '')
    : `<p>Nic. ${r === 'trend' ? 'Kierunek BTC i ETH jest niejasny, więc czeka.' : 'Czeka na okazję.'}</p>`}</div>`;
}
function botLine(p, base) {
  if (p.length < 3) return '<p class="sub" style="margin:0">Wykres pojawi się po kilkunastu minutach pracy.</p>';
  const ys = p.map(x => x[1]), lo = Math.min(base, ...ys), hi = Math.max(base, ...ys), r = Math.max(hi - lo, base * 0.002), t0 = p[0][0], T = p.at(-1)[0] - t0 || 1;
  const y = v => 86 - (v - lo) / r * 80, pts = p.map(([t, v]) => `${((t - t0) / T * 300).toFixed(1)},${y(v).toFixed(1)}`).join(' '), c = ys.at(-1) >= base ? 'var(--buy)' : 'var(--sell)';
  return `<svg class="botline" viewBox="0 0 300 92" preserveAspectRatio="none" role="img" aria-label="Stan konta w czasie"><line x1="0" x2="300" y1="${y(base)}" y2="${y(base)}" stroke="rgba(255,255,255,.35)" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/><polyline points="${pts}" fill="none" stroke="${c}" stroke-width="2.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>
    <div class="podwykr"><span>${dzienM(t0)}</span><span>przerywana linia: wpłata</span><span>teraz</span></div>`;
}
const odm = (n, a, b, c) => `${n.toLocaleString('pl-PL')} ${n === 1 ? a : n % 10 > 1 && n % 10 < 5 && (n % 100 < 12 || n % 100 > 14) ? b : c}`;
const GODZ = 3600e3, DOBA = 24 * GODZ;
// 35 minut · 3 godziny · 2 dni i 4 godziny
function czasPracy(ms) {
  const m = Math.max(0, Math.floor(ms / 60e3)), g = Math.floor(m / 60), d = Math.floor(g / 24), go = x => odm(x, 'godzina', 'godziny', 'godzin');
  return !g ? odm(m, 'minuta', 'minuty', 'minut') : !d ? go(g) : odm(d, 'dzień', 'dni', 'dni') + (g % 24 ? ' i ' + go(g % 24) : '');
}
const dzienM = t => new Date(t).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long' }).replace(' ', '\u00a0'), godzM = t => new Date(t).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' }), kiedyPL = t => dzienM(t) + ', ' + godzM(t);
// wynik w kolejnych godzinach (pierwsze 2 doby) albo dniach, z punktów wykresu
function slupki(v, od, teraz) {
  const p = [[od, v.kapital], ...v.punkty.filter(x => x[0] > od), [teraz, v.wartosc]], dni = teraz - od >= 2 * DOBA;
  const w = t => { const i = p.findIndex(x => x[0] >= t); if (i < 1) return p[i < 0 ? p.length - 1 : 0][1]; const [a, x] = p[i - 1], [b, y] = p[i]; return b === a ? y : x + (y - x) * (t - a) / (b - a); };
  const pocz = t => { const d = new Date(t); d.setMinutes(0, 0, 0); if (dni) d.setHours(0); return d; }, out = [];
  // po dłuższym czasie serwer trzyma tylko ostatnie dni: zaczynamy tam, gdzie dane są ciągłe
  const druga = v.punkty.find(x => x[0] > od)?.[0], skok = druga && druga - od > DOBA ? druga + DOBA : od;
  for (let d = pocz(skok); +d < teraz;) { const n = new Date(d); dni ? n.setDate(n.getDate() + 1) : n.setTime(+n + GODZ);
    out.push({ t: +d, r: w(Math.min(+n, teraz)) - w(Math.max(+d, od)), trwa: +n > teraz }); d = n; }
  return { dni, lista: out };
}
const OPISY = { e10: 'mały zysk, ale często', e20: 'większy zysk, ale rzadziej', u10: 'mały zysk, ale często', u20: 'większy zysk, ale rzadziej', e10d: 'tylko 19 dużych monet', u10d: 'tylko 19 dużych monet', e10s: 'gorsze warunki niż „częściej”', e20s: 'gorsze warunki niż „ostrożniej”',
  l5: 'czeka na bardzo duży spadek', l4: 'czeka na duży spadek', s2: 'łapie dwa nagłe spadki naraz', s1: 'wszystko na jeden spadek', tr: 'gra na wzrost albo na spadek', dp: 'szybki łowca i trend', dc: 'szybki łowca i trend', kp: 'jak Duet, na giełdzie Kraken', kc: 'jak Duet, na giełdzie Kraken', bd: 'kupuje ratami, gdy jest tanio', bs: 'czeka na odwrócenie trendu', ko: 'gra przeciw nagłym skokom ceny', kg: 'gra tylko przy największych skokach', pa: 'kupuje, gdy leci cały rynek', px: 'odskoki ceny na Krakenie', pz: 'odskoki ceny na Krakenie', hz: 'skupuje tanio i sprzedaje drożej', h4: 'po 4 godzinach sprzedaje resztę' };
const rodz = x => x.rodzaj || (x.lowca ? 'lowca' : 'posrednik');
const KWOTA_KR = q => q < 1000 ? q + ' zł' : q / 1000 + ' tys.';
// warunki próby: zysk, zysk także bez najlepszej monety i co najmniej 60% dni na plusie
const zalicza = x => x.zysk > 0.005 && (x.rodzaj === 'btc' || x.bezNajlepszej > 0.005) && x.dniRazem > 0 && x.dniPlus >= x.dniRazem * 0.6;

function renderBot() {
  const el = $('#v-bot'), b = st.bot, ID = location.hash.slice(5);
  if (!b) { el.innerHTML = '<div class="skel"></div>'; return; }
  if (b.off) { el.innerHTML = '<div class="empty">Serwer Sygnału nie odpowiada. Spróbuj odświeżyć za chwilę.</div>'; return; }
  if (b.startuje) { el.innerHTML = `<div class="card"><h3>Boty startują</h3><p style="margin:0">${b.blad ? 'Nie mogą pobrać danych i próbują dalej. Powód: ' + esc(b.blad) : 'Pierwsze dane pojawią się w ciągu minuty.'}</p></div>`; return; }
  if (b.brak || !b.warianty) { el.innerHTML = '<div class="card"><h3>Boty jeszcze nie działają</h3><p style="margin:0 0 10px">Zaktualizuj serwer, a same wystartują:</p><div class="cmd">sudo sygnal-aktualizuj</div></div>'; return; }
  const kwoty = b.kwoty || [b.kapital]; if (!kwoty.includes(st.botK)) st.botK = kwoty[0];
  const wez = (id, q) => b.warianty.find(x => x.id === (q === b.kapital ? id : id + '@' + q)), bazy = b.warianty.filter(x => !x.id.includes('@'));
  const teraz = b.czas || Date.now(), praca = x => teraz - x.start - (x.przerwa || 0), martwe = b.warianty.find(x => x.rodzaj === 'kraken') && b.kraken && Date.now() - b.kraken.czas > 10 * 60e3;
  const stare = Date.now() - b.czas > 5 * 60e3, uwaga = [stare && `Kwoty są z ${kiedyPL(b.czas)}. Nowsze jeszcze nie dotarły, aplikacja sprawdza co pół minuty.`, !stare && martwe && (b.kraken.czas ? `Boty na Krakenie nie mają świeżych danych od ${kiedyPL(b.kraken.czas)}. Reszta działa.` : 'Boty na Krakenie czekają na pierwsze dane. Reszta działa.')].filter(Boolean).map(x => `<div class="card uwaga"><p>${x}</p></div>`).join('');
  const jeden = ID && wez(ID, b.kapital);
  $('#pageTitle').textContent = tytulBota();
  el.innerHTML = (jeden ? '<button class="btn ghost wroc" data-boty>‹ Wszystkie boty</button>' : '') + `<h2 class="mtyt">${esc(tytulBota())}</h2>` + uwaga + (jeden ? botSzczegoly(b, q => wez(ID, q), kwoty, teraz, praca) : botLista(b, wez, bazy, kwoty, teraz, praca, stare));
}
function botLista(b, wez, bazy, kwoty, teraz, praca, stare) {
  const q = st.botK, l = bazy.map(x => wez(x.id, q)).sort((a, c) => c.wartosc - a.wartosc), naj = l[0];
  const gral = x => x.kupna + x.sprzedaze + x.awaryjne > 0, cisza = l.filter(x => !gral(x)), id = x => x.id.split('@')[0];
  const opis = x => (OPISY[id(x)] || '') + (Math.abs(x.start - bazy[0].start) < GODZ ? '' : `, od ${dzienM(x.start)}`); // bot dołożony później ma własny start
  const wBiegu = praca(bazy[0]), tyg = b.tydzien || 1, nast = b.podsumowanie || bazy[0].start + (bazy[0].przerwa || 0) + 7 * DOBA, dobre = bazy.filter(zalicza), szczyt = Object.fromEntries(kwoty.map(k => [k, Math.max(...bazy.map(x => wez(x.id, k).wartosc))]));
  return `<p class="bdata">${stare ? '' : `Stan z ${kiedyPL(teraz)}. `}Pieniądze są na niby, ceny prawdziwe.</p>
  <div class="tylko-tel"><div class="ile">Ile wpłacasz do jednego bota?</div>
    <div class="chips kwoty">${kwoty.map(k => `<button class="chip ${k === q ? 'on' : ''}" data-kwota="${k}" aria-pressed="${k === q}">${KWOTA_KR(k)}</button>`).join('')}</div>
    ${naj.zysk >= 0.005 ? `<button class="card hero" data-bot="${esc(id(naj))}"><span class="t1">Najwięcej ma teraz <b>${esc(naj.nazwa)}</b></span><b class="duza num">${masz(naj.wartosc)}</b><span class="t2">tyle miałbyś teraz na koncie</span>
      <span class="trzy"><span><small>Wpłacone</small><b class="num">${wplata(q)}</b></span><span><small>Zysk</small><b class="num up">${zl2(naj.zysk)}</b></span><span><small>W czasie</small><b>${czasPracy(praca(naj)).replace(' i ', ', ').replace(/godzin[ay]?$/, 'godz.')}</b></span></span></button>`
      : `<div class="card hero">${wBiegu < 2 * GODZ ? `<b class="srednia">Boty właśnie ruszyły</b><span class="t2">Na razie żaden nie zarobił. Zajrzyj za kilka godzin.</span>` : `<b class="srednia">Żaden bot nie jest teraz na plusie</b><span class="t2">Najwięcej ma ${esc(naj.nazwa)}: ${masz(naj.wartosc)}</span>`}</div>`}
    <div class="naglow"><h2>Wszystkie boty</h2><span>masz teraz</span></div>
    <p class="bnota">Każdy bot ma osobne ${wplata(q)}. To różne próby, więc ich wyników nie dodawaj do siebie. Dotknij bota, żeby zobaczyć szczegóły.</p>
    <div class="blista">${l.filter(gral).map(x => `<button data-bot="${esc(id(x))}"><span><b>${esc(x.nazwa)}</b><small>${opis(x)}</small></span><span class="pr"><b class="num">${masz(x.wartosc)}</b><small class="num ${zn2(x.zysk)}">${zl2(x.zysk)} (${pct2(x.pct)})</small></span>${ic('chev', 'dalej')}</button>`).join('')}
      ${cisza.length ? `<div class="cisza"><p>Jeszcze nic nie kupili, więc nadal mają ${wplata(q)}:</p>${cisza.map(x => `<button class="chip" data-bot="${esc(id(x))}">${esc(x.nazwa)}</button>`).join('')}</div>` : ''}</div></div>
  <div class="tylko-lap"><p class="bnota">Tyle miałbyś teraz na koncie, a pod spodem jest zysk albo strata. Na złoto najlepszy wynik dla każdej wpłaty. Kliknij bota, żeby zobaczyć szczegóły.</p>
    <table class="btab"><thead><tr><th scope="col">Bot</th>${kwoty.map(k => `<th scope="col">Wpłata ${wplata(k)}</th>`).join('')}</tr></thead><tbody>${[...bazy].sort((a, c) => c.zysk - a.zysk).map(x => `<tr data-botw="${esc(x.id)}"><th scope="row"><button data-bot="${esc(x.id)}">${esc(x.nazwa)}</button><small>${opis(x)}</small></th>${kwoty.map(k => { const y = wez(x.id, k); return `<td class="num${y.zysk >= 0.005 && y.wartosc === szczyt[k] ? ' naj' : ''}">${bezZl(masz(y.wartosc))}<small class="${zn2(y.zysk)}">${Math.abs(y.zysk) < 0.005 ? 'bez zmian' : bezZl(zl2(y.zysk))}</small></td>`; }).join('')}</tr>`).join('')}</tbody></table></div>
  <div class="card pewny"><h3>Czy to już pewny zysk?</h3><p>${tyg < 2 ? `Jeszcze nie. Pierwsze podsumowanie będzie ${kiedyPL(nast)}.`
    : `Po ${tyg - 1 === 1 ? 'pierwszym tygodniu' : odm(tyg - 1, 'tygodniu', 'tygodniach', 'tygodniach')} ${dobre.length ? `warunki spełnia: ${dobre.map(x => esc(x.nazwa)).join('; ')}.` : 'nie spełnia warunków żaden bot.'} Następne podsumowanie: ${kiedyPL(nast)}.`} Boty grają dalej bez końca, a podsumowanie przychodzi co tydzień na WhatsApp.</p></div>`;
}
const JAK = {
  posrednik: () => 'Wystawia kupno trochę taniej i sprzedaż trochę drożej, a zarabia na różnicy. „Częściej” zadowala się mniejszą różnicą, „ostrożniej” czeka na większą. „Duże monety” to ta sama gra, ale tylko na 19 największych.',
  surowy: () => 'Gra tak samo jak zwykły pośrednik, ale zakładam gorsze warunki: reaguje po 3 sekundach zamiast po jednej i łapie najwyżej 10% cudzych transakcji zamiast 30%. Jeśli i on zarabia, wynik jest bardziej wiarygodny.',
  lowca: v => `Czeka z kupnem głęboko pod ceną. Gdy moneta nagle runie, kupuje tanio i sprzedaje przy odbiciu, a bez odbicia wychodzi po ok. 6 godzinach, czasem ze stratą. ${v.czeka ? `Teraz pilnuje ${odm(v.czeka, 'monety', 'monet', 'monet')}. ` : ''}Bywają dni bez żadnej okazji.`,
  szybki: v => `Co 5 minut sprawdza ${v.czeka || 19} dużych monet. Gdy któraś nagle mocno spadnie, kupuje i sprzedaje przy odbiciu, najpóźniej po ok. godzinie. „2 naraz” dzieli pieniądze na dwie okazje, „całość” stawia wszystko na jedną.`,
  trend: () => 'Raz dziennie sprawdza, czy BTC i ETH rosną, czy spadają, i gra w tę stronę. Na spadek gra tylko wtedy, gdy cena jest niżej niż dwa tygodnie temu.',
  duet: v => `Dwa boty na jednym koncie: szybki łowca i trend. „Po połowie” daje każdemu pół pieniędzy, „na całość” daje każdemu wszystko, więc i zysk, i strata mogą być większe.`,
  btc: v => v.raty?.w ? `Kupuje bitcoina w 20 ratach, najwyżej jedną na tydzień i tylko wtedy, gdy kosztuje mniej, niż średnio zapłacili za niego wszyscy. Kupionych rat: ${v.raty.n}. Gdy trend się odwróci, dokłada resztę, a sprzedaje, gdy trend znów się złamie.` : 'Czeka, aż bitcoin odwróci trend w górę, i wtedy kupuje za wszystko. Sprzedaje, gdy trend się złamie. To porównanie dla bota „BTC w dołku”.',
  panika: v => `Czeka, aż w jedną dobę co czwarta z 40 największych monet spadnie o ponad 15%. Wtedy kupuje po równo 10 największych i sprzedaje je po 48 godzinach. Zdarza się to średnio 6–7 razy w roku, więc przez większość czasu nic nie robi.`,
  pajak: v => `Pilnuje ${v.czeka ? odm(v.czeka, 'monety', 'monet', 'monet') : 'wszystkich płynnych monet'} na giełdzie Kraken. Gdy ktoś jednym dużym zleceniem zepchnie cenę o ponad 5%, a na Binance kurs stoi, bot kupuje tanio i sprzedaje, gdy cena wróci. Gdy cena wystrzeli w górę, gra odwrotnie. Trwa to zwykle kilka minut, najwyżej godzinę. Gdy leci cały rynek, nie gra. „Po połowie” stawia na jedną okazję pół pieniędzy, „na całość” wszystko. Okazje trafiają się co kilka dni.`,
  handel: v => `Na Revolut X dużo osób się spieszy: sprzedaje mniejsze monety taniej, niż są warte na Binance, a kupuje drożej. Bot stoi po drugiej stronie: od jednych skupuje, a drugim sprzedaje, przez całą dobę. ${v.czeka ? `Teraz pilnuje ${odm(v.czeka, 'monety', 'monet', 'monet')}. ` : ''}Im mocniej moneta skacze, tym mniej na nią stawia. ${v.id.startsWith('h4') ? 'Czego nie sprzeda w 4 godziny, oddaje od ręki, czasem ze stratą. Omija monety, które w 6 godzin spadły o ponad 5%.' : 'Kupione monety trzyma, aż ktoś zapłaci jego cenę.'}`,
  oderw: v => `Pilnuje ${v.czeka ? odm(v.czeka, 'monety', 'monet', 'monet') : 'wszystkich płynnych monet'} na giełdzie Kraken. Gdy cena którejś nagle odskoczy w kilka minut dużo dalej niż zwykle, gra na jej powrót: po spadku na wzrost, po wystrzale na spadek. Wychodzi po odbiciu, najpóźniej po godzinie. Najwyżej 5 monet naraz.`,
  kraken: v => `Gra tak jak Duet, ale liczy prawdziwe ceny i opłaty giełdy Kraken, na której dałoby się to robić naprawdę. „Po połowie” daje łowcy i trendowi po pół pieniędzy, „na całość” każdemu wszystko.`,
};
function botSzczegoly(b, wez, kwoty, teraz, praca) {
  const v = wez(st.botK), ms = praca(v), dni = ms / DOBA, r = rodz(v), naDobe = v.zysk / dni, tyg = b.tydzien || 1, nast = b.podsumowanie || v.start + (v.przerwa || 0) + 7 * DOBA;
  const wTyg = Math.min(1, Math.max(0, 1 - (nast - teraz) / (7 * DOBA))), sl = slupki(v, v.start, teraz), wid = sl.lista.slice(sl.dni ? -7 : -12), mx = Math.max(...wid.map(x => Math.abs(x.r)), 0.01), ruch = wid.some(x => Math.abs(x.r) > 0.004);
  const jedna = r !== 'trend' && r !== 'btc' && v.zysk > v.kapital * 0.002 && v.najlepsza && v.najlepsza[1] >= v.zysk / 2, kr = x => { const y = Math.abs(x) < 0.05 ? 0 : x, d = Math.abs(y) >= 10 ? 0 : 1; return (y > 0 ? '+' : y < 0 ? '−' : '') + Math.abs(y).toLocaleString('pl-PL', { maximumFractionDigits: d, useGrouping: 'always' }); };
  const srednio = (nazwa, x, po, kiedy) => `<tr><td>${nazwa}</td>${dni >= po ? `<td class="num ${zn2(x)}"><b>${zl2(x)}</b></td>` : `<td class="mute">${kiedy}</td>`}</tr>`;
  const gral = v.kupna + v.sprzedaze + v.awaryjne > 0;
  return `<p class="bdata">Gra ${czasPracy(ms)}, od ${dzienM(v.start)}${v.przerwa > GODZ ? `. Serwer stał ${czasPracy(v.przerwa)}, tego nie liczę` : ''}.</p>
  <div class="grid-c"><div class="col">
    <div class="card hero"><span class="t1">Masz teraz</span><b class="duza num">${masz(v.wartosc)}</b><b class="zys num ${zn2(v.zysk)}">${zl2(v.zysk)} (${pct2(v.pct)})</b><span class="t2">wpłacone ${wplata(st.botK)}${v.pauza ? '. Dziś stracił 5% i do jutra nic nie kupuje' : ''}</span>${gral ? '<span class="wykt">Twoje pieniądze w czasie</span>' + botLine([[v.start, v.kapital], ...v.punkty.filter(x => x[0] > v.start), [teraz, v.wartosc]], v.kapital) : '<p class="sub" style="margin:10px 0 0">Ten bot jeszcze nic nie kupił. Czeka na okazję.</p>'}</div>
    ${gral ? trzymaHtml(v, teraz) : ''}
    <div class="card"><h3>Gdybyś wpłacił inną kwotę</h3><table class="trades inne"><thead><tr><th>Wpłacone</th><th>Masz teraz</th><th>Zysk lub strata</th></tr></thead><tbody>${kwoty.map(k => { const x = wez(k); return `<tr class="${k === st.botK ? 'on' : ''}"><td><button data-kwota="${k}" aria-pressed="${k === st.botK}">${wplata(k)}</button></td><td class="num"><b>${masz(x.wartosc)}</b></td><td class="num ${zn2(x.zysk)}">${zl2(x.zysk)}</td></tr>`; }).join('')}</tbody></table></div>
    ${jedna ? `<div class="card uwaga"><h3>Uwaga: ${v.najlepsza[1] >= v.zysk * 0.95 ? 'cały zysk' : 'większość zysku'} z jednej monety</h3><p>${esc(v.najlepsza[0].split('/')[0])} dał ${zl2(v.najlepsza[1])}, a cały wynik to ${zl2(v.zysk)}. Bez niego miałbyś ${masz(v.kapital + v.bezNajlepszej)}.</p></div>` : ''}
    <div class="card tx"><h3>Ostatnie transakcje</h3>${v.ostatnie.length ? `<table class="trades"><thead><tr><th>Kiedy</th><th>Moneta</th><th>Co</th><th>Kwota</th><th>Zysk</th></tr></thead><tbody>${v.ostatnie.slice(0, 8).map(([t, m, r, , kw, z]) => `<tr><td>${dzienM(t) !== dzienM(teraz) ? new Date(t).toLocaleDateString('pl-PL', { day: 'numeric', month: 'numeric' }) + ' ' : ''}${godzM(t)}</td><td>${esc(m.split('/')[0])}</td><td>${{ K: 'kupno', S: 'sprzedaż', A: 'sprzedaż', W: 'na wzrost', D: 'na spadek', Z: 'koniec' }[r]}</td><td class="num">${bezZl(masz(kw))}</td><td class="num ${'KWD'.includes(r) ? '' : zn2(z)}">${'KWD'.includes(r) ? '–' : bezZl(zl2(z))}</td></tr>`).join('')}</tbody></table>` : '<p class="sub" style="margin:0">Jeszcze żadnej.</p>'}</div>
  </div><div class="col">
    <div class="card"><h3>Średni wynik</h3><table class="trades srednie"><tbody>${srednio(`Na dobę${dni >= 1 && dni < 7 ? `<small>na razie, z ${odm(Math.floor(dni), 'dnia', 'dni', 'dni')}</small>` : ''}`, naDobe, 1, 'po pierwszej dobie')}${srednio('Na tydzień', naDobe * 7, 7, 'po 7 dniach pracy')}<tr><td>Największy spadek</td><td class="num">${pct2(v.dolek)}</td></tr></tbody></table>
      ${ruch ? `<h4>${sl.dni ? 'Dzień po dniu' : 'Godzina po godzinie'} (zł)</h4><div class="yrbars godz">${wid.map(x => { const w = Math.abs(x.r) / mx * 40, g = x.r >= 0; return `<div class="yb${x.trwa ? ' trwa' : ''}"><div class="col" style="height:${w}%;${g ? 'bottom:50%' : 'top:50%'};background:${Math.abs(x.r) < 0.05 ? 'var(--mute)' : g ? 'var(--buy)' : 'var(--sell)'}"></div><span class="val num ${cls(Math.round(x.r * 10))}" style="${g ? `bottom:calc(50% + ${w}% + 2px)` : `top:calc(50% + ${w}% + 2px)`}">${kr(x.r)}</span><span class="lbl">${x.trwa ? (sl.dni ? 'dziś' : 'teraz') : sl.dni ? new Date(x.t).toLocaleDateString('pl-PL', { day: 'numeric', month: 'numeric' }) : new Date(x.t).getHours()}</span></div>`; }).join('')}</div>` : ''}</div>
    <div class="card"><div class="mlabel"><h3 style="margin:0">Tydzień ${tyg}</h3><span class="num">dzień ${Math.min(7, Math.floor(wTyg * 7) + 1)} z 7</span></div><div class="meter zl"><i style="width:${(wTyg * 100).toFixed(1)}%"></i></div>
      <p class="sub" style="margin:10px 0 0">Podsumowanie: ${kiedyPL(nast)}. Potem gra dalej na tym samym koncie.</p>
      ${v.tyg?.length ? `<table class="trades srednie"><tbody>${v.tyg.map((x, i) => [i + 1, x]).slice(-6).reverse().map(([n, x]) => `<tr><td>Tydzień ${n}</td><td class="num ${zn2(x)}">${zl2(x)}</td></tr>`).join('')}</tbody></table>` : ''}
      <h4>Kiedy wynik będzie dobry</h4><ul class="war">${[[v.zysk > 0.005, 'jest zysk'], ...(r === 'btc' ? [] : [[v.bezNajlepszej > 0.005, 'jest zysk także bez najlepszej monety']]), [v.dniRazem > 0 && v.dniPlus >= v.dniRazem * 0.6, `co najmniej 60% dni gry na plusie${v.dniRazem ? ` (teraz\u00a0${v.dniPlus}\u00a0z\u00a0${v.dniRazem})` : ''}`]].map(([t, x]) => `<li class="${t ? 'tak' : ''}">${ic(t ? 'check' : 'clock')}<span>${x}${t ? '' : ' <em>jeszcze nie</em>'}</span></li>`).join('')}</ul></div>
    <div class="card"><h3>Jak gra ten bot</h3><p style="margin:0">${JAK[r](v)}</p></div>
  </div></div>`;
}

function sideFoot() {
  const el = $('#sideFoot'); if (!el) return;
  el.innerHTML = `<div><span class="dot" style="background:${st.srv ? 'var(--buy)' : st.srv === false ? 'var(--warn)' : 'var(--mute)'}"></span>Serwer: ${st.srv ? 'online' : st.srv === false ? 'nie odpowiada' : 'sprawdzam…'}</div>
    <div style="margin-top:4px">${st.loadedAt ? 'Odświeżono ' + new Date(st.loadedAt).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' }) : 'Ładuję dane…'}</div>`;
}

// ---------- Jak to działa ----------
function renderInfo() {
  const s = st.stats, P = s?.pool, O = s?.oos;
  const yrs = s ? Object.entries(s.years) : [];
  if (yrs.length) { const y0 = +yrs[0][0], y1 = +yrs[yrs.length - 1][0]; for (let y = y0; y <= y1; y++) if (!s.years[y]) yrs.push([String(y), { n: 0, avg: 0 }]); yrs.sort((a, b) => a[0] - b[0]); }
  const maxAbs = Math.max(...yrs.map(([, v]) => Math.abs(v.avg)), .01);
  const rule = (c, i, t, d) => `<div class="rule ${c}"><div class="ri">${ic(i)}</div><div><b>${t}</b><span>${d}</span></div></div>`;
  $('#v-info').innerHTML = `<div class="info"><div class="grid-c"><div class="col">
    <div class="card"><h3>Zasady kupna i sprzedaży</h3><div class="rules">
      ${rule('r-buy', 'up', 'KUP', 'Bitcoin nad rosnącą średnią 200-dniową, na rynek dopływają dolary (stablecoinów jest więcej niż 30 dni temu), a moneta z 20 największych (także sam BTC) jest nad swoją średnią 200-dniową i przebija najwyższy poziom z 50 dni. Wiadomość przychodzi od razu.')}
      ${rule('r-buy', 'down', 'BTC: kupuj ratami', 'Tylko dla bitcoina w trendzie spadkowym: gdy kosztuje mniej, niż średnio zapłacili za niego wszyscy posiadacze. Najwyżej jedna rata na tydzień, 1/20 kwoty.')}
      ${rule('r-buy', 'clock', 'Panika: kup dziś, sprzedaj pojutrze', 'Gdy w jedną dobę co czwarta z 40 największych monet spadnie o ponad 15%. Kupujesz 10 największych po równo na Revolut X i sprzedajesz po 48 godzinach. Napiszę w obu momentach.')}
      ${rule('r-warn', 'alert', 'OBSERWUJ', 'Mniejsza moneta wybija albo jest tego blisko. Tylko do obserwacji: w teście od 2024 takie zakupy traciły.')}
      ${rule('r-buy', 'check', 'TRZYMAJ', 'Trend trwa. Stop idzie w górę za ceną: najwyższy szczyt od zakupu minus 4× dzienna zmienność (ATR). Stop startowy: zakup minus 2,5× ATR.')}
      ${rule('r-warn', 'alert', 'UWAGA', 'Cena jest mniej niż 3% nad stopem albo chwilowo pod nim. Liczy się zamknięcie dnia (01:00) – nie sprzedawaj w panice w ciągu dnia.')}
      ${rule('r-sell', 'down', 'SPRZEDAJ', 'Dzień zamknął się pod stopem, a o 9:00 cena nadal jest pod stopem. W nocy dostajesz tylko „nic nie rób, decyzja o 9:00”. Także: po 20 dniach bez zysku.')}
      ${rule('r-wait', 'pause', 'CZEKAJ / NIE KUPUJ', 'Brak wybicia albo rynek w trendzie spadkowym. Najwyżej 6 pozycji naraz – gdy KUP przychodzi dla wielu monet, bierz pierwsze, które przyjdą (test: kolejność wyboru nie zmieniała wyniku).')}
    </div></div>
    <div class="card"><h3>Dlaczego tak, a nie Fibonacci i świeczki</h3><p style="margin:0">Na historii testowałem formacje (szczyty i dołki, Fibonacci 38–62%, przecięcia średnich, MACD, RSI, wolumen), łapanie dołków i wybicia. Po opłatach formacje i łapanie dołków traciły, a wybicia z filtrem rynku zarabiały. Formacje zostały jako opis i „siła trendu”.</p></div>
    <div class="card"><h3>Jak grać, żeby wyszło jak w testach</h3><ul>
      <li><b>Kupuj na Revolut X</b> – opłata 0–0,09% zamiast 1,49% + spread. W uczciwym teście portfela od 2023: ok. 27% rocznie zamiast 16%.</li>
      <li><b>Najwyżej 6 pozycji</b>, każda tak duża, żeby strata na stopie wynosiła ok. 2% kapitału. Aplikacja liczy kwotę sama.</li>
      <li><b>Trzymaj się sygnałów.</b> Na 3 transakcje zwykle 2 to małe straty, a 1 duży zysk, który pokrywa resztę z nawiązką.</li></ul></div>
  </div><div class="col">
    ${P ? `<div class="card"><h3>Wyniki testów strategii</h3><p class="sub" style="margin:-4px 0 10px">20 największych monet z danego okresu (też tych, które upadły), ${P.n} transakcji, opłata ${String(s.settings?.feePct ?? st.set.feePct).replace('.', ',')}%</p>
      <div class="stats"><div><b class="num">${pct(P.win, false)}</b><span>zyskownych</span></div><div><b class="num up">${pct(P.avgWin)}</b><span>średni zysk (~${days(P.medDaysWin)})</span></div><div><b class="num dn">${pct(P.avgLoss)}</b><span>średnia strata (~${days(P.medDaysLoss)})</span></div></div>
      <div class="stats" style="grid-template-columns:1fr 1fr;margin-top:8px"><div><b class="num up">${pct(P.avg)}</b><span>średnio na transakcję</span></div><div><b class="num ${cls(O.avg)}">${pct(O.avg)}</b><span>od 2023 (${O.n} transakcji)</span></div></div>
      <h3 style="margin-top:16px">Średni wynik transakcji rok po roku</h3>
      <div class="yrbars">${yrs.map(([y, v]) => { const h = Math.abs(v.avg) / maxAbs * 46; return `<div class="yb"><div class="col" style="height:${h}%;${v.avg >= 0 ? 'bottom:50%' : 'top:50%'};background:${v.n ? (v.avg >= 0 ? 'var(--buy)' : 'var(--sell)') : 'transparent'}"></div><span class="val num ${cls(v.avg)}" style="${v.avg >= 0 ? `bottom:calc(50% + ${h}% + 2px)` : `top:calc(50% + ${h}% + 2px)`}">${v.n ? pct(v.avg) : 'z boku'}</span><span class="lbl">${y.slice(2)}</span></div>`; }).join('')}</div>
      ${s.portfel ? `<p class="sub" style="margin:28px 0 0"><b>Test portfela</b> (6 pozycji naraz): od 2019 <b>${s.portfel.od2019[0].toFixed(0)}% rocznie</b>, od 2023 <b>${s.portfel.od2023[0].toFixed(0)}% rocznie</b>, najgorszy spadek po drodze ${s.portfel.od2019[1].toFixed(0)}%. Dla porównania kupowanie wybić na wszystkich ${Object.keys(s.coins).length} śledzonych monetach dawało od 2023 roku ${s.portfel.stare63od2023[0].toFixed(0)}% rocznie.</p>` : ''}
      <p class="sub" style="margin:10px 0 0">W 2022 (bessa) nie było ani jednego KUP. W 2025–2026 rynek szedł bokiem i w dół, a strategia traciła po trochu. Reguły dobierałem na tych samych latach, więc prawdziwy wynik może być gorszy.</p></div>` : ''}
    <div class="card"><h3>Ustawienia</h3><div class="form">
      <label>Gdzie kupujesz<select id="plat"><option value="revolut" ${st.set.platform !== 'x' ? 'selected' : ''}>Revolut – zakładka Krypto (1,49% + spread)</option><option value="x" ${st.set.platform === 'x' ? 'selected' : ''}>Revolut X (0–0,09%)</option></select></label>
      <div class="two"><label>Opłata, % przy transakcji<input id="fee" type="number" step="0.01" value="${esc(st.set.feePct)}"></label><label>Ile masz na krypto (zł)<input id="cap" type="number" inputmode="decimal" value="${esc(st.set.capital || '')}"></label></div>
      <button class="btn gold" id="saveFee">Zapisz</button>
      <div class="two" style="align-items:end"><label>Dodaj monetę (symbol z Binance, np. TAO)<input id="addSym" autocapitalize="characters"></label><button class="btn ghost" id="addBtn">Dodaj</button></div>
      ${st.extra.length ? `<div class="chips">${st.extra.map(x => `<button class="chip" data-del="${esc(x)}">${esc(x)} ✕</button>`).join('')}</div>` : ''}
    </div></div>
    <div class="card" id="bg"><h3>Pilnowanie w tle (WhatsApp)</h3><p class="sub" style="margin:-4px 0 0">Serwer na Twoim VPS sprawdza pozycje co minutę, rynek co 5 minut i pisze do grupy „Sygnał”. Stan: <b class="${waZle() ? 'dn' : st.srv ? 'up' : ''}">${waZle() ? 'WhatsApp rozłączony' : st.srv === true ? 'działa' : st.srv === false ? 'nie odpowiada' : 'sprawdzam…'}</b></p>
      <div class="cmd">curl -fsSL https://raw.githubusercontent.com/lewym90/sygnal/main/serwer/install.sh | sudo bash</div>
      <div class="btnrow"><button class="btn ghost" id="copyCmd">Kopiuj komendę instalacji</button><button class="btn ghost" id="notifBtn">${'Notification' in window && Notification.permission === 'granted' ? 'Powiadomienia w aplikacji ✓' : 'Powiadomienia w aplikacji'}</button></div>
      <p class="sub" style="margin:10px 0 0">Aktualizacja serwera: <span class="num">sudo sygnal-aktualizuj</span></p></div>
    <p class="sub">To narzędzie pokazuje wyniki reguł na historii. Przeszłość nie gwarantuje przyszłości, a krypto potrafi spaść o połowę w kilka tygodni.</p>
  </div></div></div>`;
}

// ---------- nawigacja ----------
function route(soft) {
  const h = location.hash.slice(1);
  const v = h.startsWith('coin-') ? 'coin' : h.startsWith('bot-') ? 'bot' : ['wallet', 'info', 'btc', 'bot'].includes(h) ? h : 'market';
  if (soft && v === 'info') { sideFoot(); return; }
  document.querySelectorAll('.view').forEach(el => el.hidden = el.id !== 'v-' + v);
  const tabV = v === 'coin' ? 'market' : v;
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === (v === 'btc' ? 'market' : tabV)));
  document.querySelectorAll('.sidenav button').forEach(b => b.classList.toggle('on', b.dataset.v === tabV));
  $('#pageTitle').textContent = v === 'coin' ? nameOf(h.slice(5)) : v === 'bot' ? tytulBota() : TITLES[v];
  if (v === 'market') renderMarket();
  if (v === 'coin') renderCoin(h.slice(5));
  if (v === 'wallet' || st.loadedAt) renderWallet();
  if (v === 'info') renderInfo();
  if (v === 'btc') renderBtc();
  if (v === 'bot') { if (!soft || !st.bot) { renderBot(); loadBot(); } }
  if (v !== 'coin') ro?.disconnect();
  if (v !== 'btc') roB?.disconnect();
  sideFoot(); st.flash = null;
}

setInterval(() => { if (toBot() && !document.hidden) loadBot(); }, 30e3);
addEventListener('hashchange', () => { route(); scrollTo(0, 0); });

document.addEventListener('click', async e => {
  const tr = e.target.closest('tr[data-sym]'); if (tr) { location.hash = 'coin-' + tr.dataset.sym; return; }
  const bw = e.target.closest('tr[data-botw]'); if (bw) { location.hash = 'bot-' + bw.dataset.botw; return; }
  const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.v) { const nh = t.dataset.v === 'market' ? '' : t.dataset.v; if (location.hash.slice(1) === nh) route(); else location.hash = nh; }
  else if (t.dataset.sym) location.hash = 'coin-' + t.dataset.sym;
  else if (t.hasAttribute('data-back')) history.length > 1 ? history.back() : (location.hash = '');
  else if (t.dataset.f) { st.filter = t.dataset.f; renderMarket(); }
  else if (t.dataset.kwota) { st.botK = +t.dataset.kwota; renderBot(); }
  else if (t.dataset.bot) { location.hash = 'bot-' + t.dataset.bot; }
  else if (t.hasAttribute('data-boty')) { location.hash = 'bot'; }
  else if (t.dataset.range) { st.range = +t.dataset.range; route(); }
  else if (t.dataset.buy) openBuy(t.dataset.buy);
  else if (t.dataset.sell) openSell(t.dataset.sell);
  else if (t.hasAttribute('data-close')) t.closest('dialog').close();
  else if (t.id === 'refresh') { load(); if (toBot()) loadBot(); }
  else if (t.id === 'copyCmd') { try { await navigator.clipboard.writeText('curl -fsSL https://raw.githubusercontent.com/lewym90/sygnal/main/serwer/install.sh | sudo bash'); t.textContent = 'Skopiowano ✓'; } catch { t.textContent = 'Zaznacz komendę i skopiuj ręcznie'; } }
  else if (t.id === 'resync') { t.textContent = 'Sprawdzam…'; await serverHello(); if (st.srv) await syncPositions(); renderWallet(); }
  else if (t.id === 'saveFee') { st.set.feePct = +$('#fee').value || 1.75; st.set.capital = +$('#cap').value || 0; LS.set('settings', st.set); syncPositions(); load(); }
  else if (t.id === 'addBtn') { const s = $('#addSym').value.trim().toUpperCase().replace(/USDT$/, ''); if (!s) return;
    try { st.candles[s] = await klines(s); st.extra = [...new Set([...st.extra, s])]; LS.set('extra', st.extra); analyzeAll(); renderInfo(); } catch { $('#addSym').value = ''; $('#addSym').placeholder = 'Nie ma pary ' + s + '/USDT'; } }
  else if (t.dataset.del) { st.extra = st.extra.filter(x => x !== t.dataset.del); LS.set('extra', st.extra); delete st.res[t.dataset.del]; renderInfo(); }
  else if (t.id === 'notifBtn') { if (!('Notification' in window)) { t.textContent = 'Ta przeglądarka nie obsługuje powiadomień. Dodaj aplikację do ekranu początkowego.'; return; }
    const p = await Notification.requestPermission(); t.textContent = p === 'granted' ? 'Powiadomienia włączone ✓' : 'Brak zgody na powiadomienia'; if (p === 'granted') notify(); }
  else if (t.id === 'delPos') { st.pos = st.pos.filter(p => p.id !== sellId); LS.set('pos', st.pos); $('#sellDlg').close(); route(); syncPositions(); }
});

document.addEventListener('change', e => {
  if (e.target.id === 'plat') { st.set.platform = e.target.value; st.set.feePct = e.target.value === 'x' ? 0.1 : 1.75; LS.set('settings', st.set); $('#fee').value = st.set.feePct; syncPositions(); load(); }
});

// zakup / sprzedaż
const localDT = d => { const z = new Date(d - new Date(d).getTimezoneOffset() * 6e4); return z.toISOString().slice(0, 16); };
let buySym, sellId;
function openBuy(s) {
  buySym = s; $('#buySym').textContent = s;
  const r = st.res[s]; $('#buyPrice').value = r ? +(r.price * st.rate).toPrecision(6) : '';
  $('#buyAmt').value = ''; $('#buyDate').value = localDT(Date.now()); $('#buyDlg').showModal();
}
$('#buyForm').addEventListener('submit', e => {
  e.preventDefault();
  const pricePln = +$('#buyPrice').value, date = new Date($('#buyDate').value).getTime() || Date.now();
  st.pos.push({ id: Date.now().toString(36), sym: buySym, date, pricePln, priceUsd: pricePln / st.rate, amountPln: +$('#buyAmt').value || null });
  LS.set('pos', st.pos); $('#buyDlg').close(); route(); syncPositions(); location.hash = 'wallet';
});
function openSell(id) {
  sellId = id; const p = st.pos.find(x => x.id === id); if (!p) return;
  $('#sellSym').textContent = p.sym; const r = st.res[p.sym];
  $('#sellPrice').value = r ? +(r.price * st.rate).toPrecision(6) : ''; $('#sellDlg').showModal();
}
$('#sellForm').addEventListener('submit', e => {
  e.preventDefault();
  const p = st.pos.find(x => x.id === sellId), f = (+st.set.feePct || 1.75) / 100, sp = +$('#sellPrice').value;
  st.hist.push({ ...p, sold: Date.now(), sellPln: sp, ret: (sp * (1 - f)) / (p.pricePln * (1 + f)) - 1 });
  st.pos = st.pos.filter(x => x.id !== sellId); LS.set('pos', st.pos); LS.set('hist', st.hist); syncPositions();
  $('#sellDlg').close(); route();
});

// start
route(); load().then(serverHello).then(() => route(true));
setInterval(liveTick, 30e3);
setInterval(() => { if (document.visibilityState === 'visible') load(); }, 10 * 60e3);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - st.loadedAt > 5 * 60e3) load(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
