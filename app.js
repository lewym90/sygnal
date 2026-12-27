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
const TITLES = { market: 'Rynek', coin: 'Szczegóły', btc: 'Odwrócenie rynku', wallet: 'Portfel', info: 'Jak to działa', bot: 'Bot (próba)' };

// ---------- Rynek ----------
const ORDER = { KUP: 0, BLISKO: 1, OBSERWUJ: 2, CZEKAJ: 3, 'SŁABA': 4, 'RYNEK SPADA': 5 };
const ranga = s => (coinList().find(c => c[0] === s) || [])[2] ?? null;
const wielka = s => { const r = ranga(s); return r !== null && r <= E.NAJWIEKSZE; };
function regimeHtml() {
  const g = st.reg; if (!g) return '<div class="skel"></div>';
  const prog = Math.max(0, Math.min(1, g.price / g.e200));
  if (g.now) return `<div class="regime ok"><div class="rh"><div class="ri">${ic('up')}</div><div><h3>Rynek rośnie. Sygnały KUP są aktywne.</h3>
    <p>Bitcoin (${pln(g.price)}) jest nad rosnącą średnią 200-dniową. W takich warunkach strategia zarabiała.</p></div></div>
    <button class="btn ghost" data-v="btc">Szczegóły ${ic('chev')}</button></div>`;
  if (g.trend) return `<div class="regime bad"><div class="rh"><div class="ri">${ic('pause')}</div><div><h3>Wstrzymaj się z kupnem.</h3>
    <p>Bitcoin jest w trendzie wzrostowym, ale z rynku krypto odpływają dolary (stablecoiny ${pct(g.doplyw.zmiana)} w 30 dni).</p></div></div>
    <button class="btn ghost" data-v="btc">Szczegóły ${ic('chev')}</button></div>`;
  const below = g.price < g.e200;
  return `<div class="regime bad"><div class="rh"><div class="ri">${ic('bear')}</div><div><h3>Rynek w trendzie spadkowym. Nie kupuj.</h3>
    <p>${below ? `Bitcoin jest ${pct(1 - g.price / g.e200, false)} poniżej średniej 200-dniowej.` : 'Bitcoin jest nad średnią 200-dniową, ale ona wciąż opada.'} Czekamy na odwrócenie trendu.</p></div></div>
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
      ${regimeHtml()}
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
      ${verdictHtml(s, pr, p)}
      ${p ? `<button class="btn ${pr.pos.state === 'SPRZEDAJ' ? 'gold' : 'ghost'} wide" data-sell="${esc(p.id)}">Sprzedałem ${esc(s)}</button>` : `<button class="btn ${r.state === 'KUP' ? 'gold' : 'ghost'} wide" data-buy="${esc(s)}">Kupiłem ${esc(s)}</button>`}
      <div class="card chartcard"><div class="ch"><div class="chips">${[90, 180, 365, 900].map(n => `<button class="chip ${st.range === n ? 'on' : ''}" data-range="${n}">${n < 365 ? n + ' dni' : n === 365 ? '1 rok' : 'Wszystko'}</button>`).join('')}</div></div>
        <div class="fig" id="fig"><canvas id="chart"></canvas><div class="tip" id="tip"></div></div>
        <div class="legend"><span><i style="background:var(--blue)"></i>średnia 50 dni</span><span><i style="background:var(--warn)"></i>średnia 200 dni</span><span style="color:var(--buy)"><i class="d"></i>poziom KUP</span>${p ? '<span style="color:var(--sell)"><i class="d"></i>stop</span>' : ''}<span>▲ ▼ dawne kupna i sprzedaże</span></div></div>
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
    line(i => S.e50[i], '#5aa2ff'); line(i => S.e200[i], '#f5b83d'); line(i => i > 50 ? hi50(i) : NaN, 'rgba(34,212,123,.75)', 1.5, [5, 4]);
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
// ---------- Bot na próbę ----------
const zl2 = x => { const v = Math.abs(x) < 0.005 ? 0 : x; return (v > 0 ? '+' : '') + v.toLocaleString('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' zł'; };
const pct2 = x => { const v = Math.abs(x) < 0.00005 ? 0 : x; return (v > 0 ? '+' : '') + (v * 100).toLocaleString('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%'; };
async function loadBot() {
  if (st.botBusy) return; st.botBusy = true;
  try { const r = await fetch(SERWER + '/bot', { signal: AbortSignal.timeout(15000) }); st.bot = r.status === 404 ? { brak: true } : r.ok ? await r.json() : { off: true }; } catch { st.bot = { off: true }; }
  st.botBusy = false; if (location.hash === '#bot') renderBot();
}
function botLine(p, base) {
  if (p.length < 2) return '<p class="sub" style="margin:0">Wykres pojawi się po kilkunastu minutach pracy.</p>';
  const ys = p.map(x => x[1]), lo = Math.min(base, ...ys), hi = Math.max(base, ...ys), r = hi - lo || 1, t0 = p[0][0], T = p.at(-1)[0] - t0 || 1;
  const y = v => 86 - (v - lo) / r * 80, pts = p.map(([t, v]) => `${((t - t0) / T * 300).toFixed(1)},${y(v).toFixed(1)}`).join(' '), c = ys.at(-1) >= base ? 'var(--buy)' : 'var(--sell)';
  return `<svg class="botline" viewBox="0 0 300 92" preserveAspectRatio="none" role="img" aria-label="Wartość w czasie"><line x1="0" x2="300" y1="${y(base)}" y2="${y(base)}" stroke="rgba(255,255,255,.28)" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/><polyline points="${pts}" fill="none" stroke="${c}" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;
}
// ---------- czas pracy i średnie ----------
const odm = (n, a, b, c) => `${n.toLocaleString('pl-PL')} ${n === 1 ? a : n % 10 > 1 && n % 10 < 5 && (n % 100 < 12 || n % 100 > 14) ? b : c}`;
const GODZ = 3600e3, DOBA = 24 * GODZ;
// 3 godziny i 35 minut · 2 dni i 4 godziny (łącznie 52 godziny)
function czasPracy(ms) {
  const m = Math.floor(ms / 60e3), g = Math.floor(m / 60), d = Math.floor(g / 24), go = x => odm(x, 'godzina', 'godziny', 'godzin'), mi = odm(m % 60, 'minuta', 'minuty', 'minut');
  if (!g) return { duzo: mi, razem: '' };
  if (!d) return { duzo: go(g) + (m % 60 ? ' i ' + mi : ''), razem: '' };
  return { duzo: odm(d, 'dzień', 'dni', 'dni') + (g % 24 ? ' i ' + go(g % 24) : ''), razem: `łącznie ${go(g)}` };
}
const kiedyPL = t => new Date(t).toLocaleString('pl-PL', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
// wynik w kolejnych godzinach (pierwsze 2 doby) albo dniach, z punktów wykresu
function slupki(v, od, teraz) {
  const p = [[od, v.kapital], ...v.punkty.filter(x => x[0] > od), [teraz, v.wartosc]], dni = teraz - od >= 2 * DOBA;
  const w = t => { const i = p.findIndex(x => x[0] >= t); if (i < 1) return p[i < 0 ? p.length - 1 : 0][1]; const [a, x] = p[i - 1], [b, y] = p[i]; return b === a ? y : x + (y - x) * (t - a) / (b - a); };
  const pocz = t => { const d = new Date(t); d.setMinutes(0, 0, 0); if (dni) d.setHours(0); return d; }, out = [];
  // po dłuższym czasie serwer trzyma tylko ostatnie dni: zaczynamy tam, gdzie dane są ciągłe
  const skok = v.punkty.length && v.punkty[0][0] - od > DOBA ? v.punkty[0][0] + DOBA : od;
  for (let d = pocz(skok); +d < teraz;) { const n = new Date(d); dni ? n.setDate(n.getDate() + 1) : n.setTime(+n + GODZ);
    out.push({ t: +d, r: w(Math.min(+n, teraz)) - w(Math.max(+d, od)), trwa: +n > teraz }); d = n; }
  return { dni, lista: out };
}
function srednieCard(v, od, teraz) {
  const h = (teraz - od - (v.przerwa || 0)) / GODZ, na = x => v.zysk / h * x;
  const wiersz = (x, nazwa, odH, pelnyH) => `<tr><td>${nazwa}${h >= odH && h < pelnyH ? '<small>szacunek</small>' : ''}</td>${h < odH ? `<td colspan="2" class="mute">zobaczysz ${new Date(od + (v.przerwa || 0) + odH * GODZ).toLocaleString('pl-PL', { ...(odH >= 24 ? { day: 'numeric', month: 'long' } : {}), hour: '2-digit', minute: '2-digit' })}</td>`
    : `<td class="num ${cls(Math.round(na(x) * 100))}"><b>${zl2(na(x))}</b></td><td class="num">${pct2(na(x) / v.kapital)}</td>`}</tr>`;
  const { dni, lista } = slupki(v, od, teraz), wid = lista.slice(dni ? -10 : -12), pelne = wid.filter(x => !x.trwa), plus = pelne.filter(x => x.r > 0.004).length, mx = Math.max(...wid.map(x => Math.abs(x.r)), 0.01);
  const kr = x0 => { const x = Math.abs(x0) < 0.05 ? 0 : x0; return (x > 0 ? '+' : '') + x.toLocaleString('pl-PL', { maximumFractionDigits: Math.abs(x) >= 10 ? 0 : 1 }); }, ruch = lista.some(x => Math.abs(x.r) > 0.004);
  const uwaga = h < 24 ? 'Bot działa krócej niż dobę, więc wynik na dobę to tylko przeliczenie obecnego tempa. Jedna transakcja może go mocno zmienić.' : h < 168 ? 'Wynik na tydzień to przeliczenie obecnego tempa, dopóki nie minie pełny tydzień.' : '';
  return `<div class="card"><h3>${esc(v.nazwa)}: średni wynik</h3><table class="trades srednie"><tbody>${wiersz(1, 'Na godzinę', 1, 1)}${wiersz(24, 'Na dobę', 3, 24)}${wiersz(168, 'Na tydzień', 24, 168)}</tbody></table>
    ${uwaga ? `<p class="sub" style="margin:10px 0 0">${uwaga}</p>` : ''}
    ${ruch ? `<div class="mlabel" style="margin-top:16px"><span>${lista.length > wid.length ? (dni ? 'Ostatnie 10 dni' : 'Ostatnie 12 godzin') : dni ? 'Dzień po dniu' : 'Godzina po godzinie'} (zł)</span>${pelne.length ? `<span class="mute">na plusie ${plus} z ${pelne.length} pełnych</span>` : ''}</div>
    <div class="yrbars godz">${wid.map(x => { const w = Math.abs(x.r) / mx * 40, g = x.r >= 0; return `<div class="yb${x.trwa ? ' trwa' : ''}"><div class="col" style="height:${w}%;${g ? 'bottom:50%' : 'top:50%'};background:${Math.abs(x.r) < 0.05 ? 'var(--mute)' : g ? 'var(--buy)' : 'var(--sell)'}"></div><span class="val num ${cls(Math.round(x.r * 10))}" style="${g ? `bottom:calc(50% + ${w}% + 2px)` : `top:calc(50% + ${w}% + 2px)`}">${kr(x.r)}</span><span class="lbl">${x.trwa ? (dni ? 'dziś' : 'teraz') : dni ? new Date(x.t).toLocaleDateString('pl-PL', { day: 'numeric', month: 'numeric' }) : new Date(x.t).getHours()}</span></div>`; }).join('')}</div>` : '<p class="sub" style="margin:12px 0 0">Bot jeszcze nic nie zarobił ani nie stracił.</p>'}</div>`;
}
// ten sam bot na różnych kwotach, liczony od tej samej chwili
function kwotyCard(b, wez, kwoty, dl) {
  const pos = b.warianty.some(x => x.id === st.botV + '@' + kwoty[1]), wsp = pos && wez(st.botV, kwoty[1]).wsp, od = wsp ? wsp.od : wez(st.botV, b.kapital).start;
  const w = kwoty.map(q => { const p = wsp && q === b.kapital ? wsp.pct500 : wez(st.botV, q).pct; return `<tr><td>${dl(q)}</td><td class="num ${cls(Math.round(p * q * 100))}">${zl2(p * q)}</td><td class="num">${pct2(p)}</td></tr>`; }).join('');
  return `<div class="card"><h3>Ten sam bot na różnych kwotach</h3><table class="trades"><thead><tr><th>Kwota</th><th>Wynik</th><th>Procent</th></tr></thead><tbody>${w}</tbody></table>
    <p class="sub" style="margin:10px 0 0">${wsp ? `Liczone od ${kiedyPL(od)}, dlatego 500 zł ma tu inny wynik niż na kafelku. ` : ''}${pos ? 'Każda kwota ma własne konto i handluje osobno. Jeśli procent wyraźnie spada przy większej kwocie, giełda nie przyjmuje tak dużych zleceń.' : 'Tu wynik jest przeliczony z 500 zł. Zakłada, że giełda przyjmie całe zlecenie, a przy dużych kwotach może nie przyjąć.'} Zysk pracuje dalej: kolejne zlecenia liczą się od aktualnej wartości, nie od kwoty startowej. Strata działa tak samo.</p></div>`;
}
function renderBot() {
  const el = $('#v-bot'), b = st.bot;
  if (!b) { el.innerHTML = '<div class="skel"></div>'; return; }
  if (b.off) { el.innerHTML = '<div class="empty">Serwer Sygnału nie odpowiada. Spróbuj odświeżyć za chwilę.</div>'; return; }
  if (b.startuje) { el.innerHTML = `<div class="card"><h3>Bot startuje</h3><p style="margin:0">${b.blad ? 'Nie może pobrać danych i próbuje dalej. Powód: ' + esc(b.blad) : 'Pierwsze dane pojawią się w ciągu minuty.'}</p></div>`; return; }
  if (b.brak) { el.innerHTML = '<div class="card"><h3>Bot jeszcze nie działa</h3><p style="margin:0 0 10px">Zaktualizuj serwer, a bot sam wystartuje z wirtualnymi 500 zł:</p><div class="cmd">sudo sygnal-aktualizuj</div></div>'; return; }
  const stare = Date.now() - b.czas > 5 * 60e3, kwoty = b.kwoty || [b.kapital], dl = q => q < 1000 ? q + ' zł' : q / 1000 + ' tys.';
  if (!kwoty.includes(st.botK)) st.botK = kwoty[0];
  const naKwote = (x, q) => { // tylko dopóki serwer nie ma osobnego konta dla tej kwoty
    const m = q / b.kapital; if (m === 1) return x;
    const kr = a => a && [a[0], a[1] * m]; return { ...x, kapital: q, wartosc: x.wartosc * m, zysk: x.zysk * m, bezNajlepszej: x.bezNajlepszej * m, najlepsza: kr(x.najlepsza), najgorsza: kr(x.najgorsza), punkty: x.punkty.map(kr), ostatnie: x.ostatnie.map(([t, p, r, c, kw, z]) => [t, p, r, c, kw * m, z * m]) }; };
  const wez = (id, q) => { const x = b.warianty.find(y => y.id === id); if (q === b.kapital) return x; return b.warianty.find(y => y.id === id + '@' + q) || (x.rodzaj === 'posrednik' ? x : naKwote(x, q)); };
  const bazy = b.warianty.filter(x => !x.id.includes('@')), lista = bazy.map(x => wez(x.id, st.botK));
  st.botV = bazy.some(x => x.id === st.botV) ? st.botV : bazy[0].id;
  const v = wez(st.botV, st.botK), dlugo = v.lowca || ['szybki', 'trend', 'duet'].includes(v.rodzaj), ile = dlugo ? b.dniLowcy : b.dniProby, przerwa = v.przerwa || 0, odT = Date.now() - (v.start || b.start) - przerwa, dz = Math.floor(odT / 864e5) + 1, po = odT > ile * 864e5, godz = t => new Date(t).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' }), kto = m => esc(m[0]) + ' ' + zl2(m[1]);
  const od = v.start || b.start, teraz = b.czas || Date.now(), cz = czasPracy(odT), zost = ile * DOBA - odT;
  el.innerHTML = `<div class="srv zegar ${stare ? 'bad' : 'ok'}"><span class="si">${ic(stare ? 'alert' : 'clock')}</span><div><div class="sub">${stare ? `Brak świeżych danych od ${kiedyPL(teraz)}. Boty wystartowały` : od - b.start > GODZ ? 'Ten bot działa' : 'Boty działają'}</div>
      <b class="czas num">${cz.duzo}${stare ? ' temu' : ''}</b>${cz.razem ? `<div class="razem num">${cz.razem}</div>` : ''}
      <div class="sub">Start od zera: ${kiedyPL(od)}. Prawdziwe ceny, wirtualne pieniądze.${przerwa > GODZ ? ` Serwer stał ${czasPracy(przerwa).duzo}, tego czasu nie liczę.` : ''}</div></div>
      <div class="proba"><div class="mlabel"><span>Próba: ${esc(v.nazwa)}</span><span class="num">${po ? 'zakończona' : `dzień ${dz} z ${ile}`}</span></div><div class="meter ok"><i style="width:${Math.min(100, odT / (ile * DOBA) * 100).toFixed(1)}%"></i></div><div class="sub">${po ? `Koniec: ${kiedyPL(od + przerwa + ile * DOBA)}` : `Zostało ${czasPracy(zost).duzo}`}</div></div></div>
    ${kwoty.length > 1 ? `<h2 class="sec">Kwota startowa</h2><div class="chips kwoty">${kwoty.map(q => `<button class="chip ${q === st.botK ? 'on' : ''}" data-kwota="${q}" aria-pressed="${q === st.botK}">${dl(q)}</button>`).join('')}</div>` : ''}
    ${[['Duet: łowca + trend', x => x.rodzaj === 'duet'], ['Pośrednik', x => !x.rodzaj ? !x.lowca : x.rodzaj === 'posrednik'], ['Łowca zrzutów', x => x.lowca], ['Szybki łowca (duże monety)', x => x.rodzaj === 'szybki'], ['Granie z trendem', x => x.rodzaj === 'trend']].map(([tyt, f]) => [tyt, lista.filter(f)]).filter(g => g[1].length).map(([tyt, g]) => `<h2 class="sec">${tyt}</h2>
    <div class="botgrid">${g.map(x => { const id = x.id.split('@')[0]; return `<button class="botv ${id === st.botV ? 'on' : ''}" data-bot="${esc(id)}" aria-pressed="${id === st.botV}"><span>${esc(x.nazwa)}</span><b class="num ${cls(Math.round(x.zysk * 100))}">${zl2(x.zysk)}</b><small class="num">${pct2(x.pct)}${x.start - b.start > GODZ ? ` · od ${new Date(x.start).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long' })}` : ''}</small></button>`; }).join('')}</div>`).join('')}
    <div class="grid-c" style="margin-top:14px"><div class="col">${srednieCard(v, od, teraz)}<div class="card"><h3>${esc(v.nazwa)}: wartość ${zl2(v.wartosc).replace('+', '')}</h3>${botLine(v.punkty.concat([[b.czas || b.start, v.wartosc]]), v.kapital || b.kapital)}
      <div class="tiles"><div><b class="num ${cls(Math.round(v.dzis * 1e4))}">${pct2(v.dzis)}</b><span>dzisiaj${v.pauza ? ' (hamulec: nie kupuje)' : ''}</span></div><div><b class="num">${v.kupna + v.sprzedaze + v.awaryjne}</b><span>transakcji, w tym ${v.awaryjne} ${dlugo ? 'po czasie' : 'awaryjnych'}</span></div><div><b class="num">${pct2(v.dolek)}</b><span>najgłębszy spadek</span></div><div><b class="num">${Math.round(v.wMonetach * 100)}%</b><span>teraz w monetach</span></div>
      <div class="wide"><b class="num ${cls(Math.round(v.bezNajlepszej * 100))}">${zl2(v.bezNajlepszej)}</b><span>wynik bez najlepszej monety: jeśli jest na minusie, zysk to przypadek jednej monety</span></div></div>
      ${v.najlepsza ? `<p class="sub" style="margin:12px 0 0">Najlepsza: ${kto(v.najlepsza)} · najgorsza: ${kto(v.najgorsza)}</p>` : ''}</div></div>
    <div class="col">${kwoty.length > 1 ? kwotyCard(b, wez, kwoty, dl) : ''}<div class="card"><h3>Ostatnie transakcje</h3>${v.ostatnie.length ? `<table class="trades"><thead><tr><th>Godz.</th><th>Para</th><th>Co</th><th>Kwota</th><th>Wynik</th></tr></thead><tbody>${v.ostatnie.map(([t, m, r, , kw, z]) => `<tr><td>${godz(t)}</td><td>${esc(m)}</td><td>${{ K: 'kupno', S: 'sprzedaż', A: dlugo ? 'po czasie' : 'awaryjna', W: 'na wzrost', D: 'na spadek' }[r]}</td><td class="num">${zl2(kw).replace('+', '')}</td><td class="num ${'KWD'.includes(r) ? '' : cls(Math.round(z * 100))}">${'KWD'.includes(r) ? '–' : zl2(z)}</td></tr>`).join('')}</tbody></table>` : `<p class="sub" style="margin:0">${v.lowca || v.rodzaj === 'szybki' ? 'Jeszcze żadnej. Łowca czeka na nagły spadek.' : 'Jeszcze żadnej. Pierwsze zwykle pojawiają się w ciągu kilku minut.'}</p>`}</div>
    <div class="card"><h3>Jak to działa</h3>${v.rodzaj === 'szybki' ? `<p style="margin:0 0 10px">Pilnuje co 5 minut ${v.czeka} dużych monet. Gdy któraś nagle spadnie ok. 8 razy mocniej niż zwykle, kupuje i sprzedaje przy odbiciu, najpóźniej po ok. godzinie.</p><p style="margin:0 0 10px">„2 naraz” dzieli pieniądze na dwie okazje, „całość” stawia wszystko na jedną.</p><p style="margin:0"><b>Próba trwa ${b.dniLowcy} dni.</b></p>`
      : v.rodzaj === 'duet' ? `<p style="margin:0 0 10px">Dwa boty na jednym koncie. Szybki łowca kupuje duże monety po nagłym spadku i sprzedaje przy odbiciu. Trend raz dziennie ustawia BTC i ETH na wzrost albo na spadek. W teście zarabiały w różnych momentach, więc wynik był spokojniejszy.</p><p style="margin:0 0 10px">„Po połowie” daje każdemu pół pieniędzy. „Na całość” daje każdemu wszystko, więc łączna pozycja bywa większa niż Twoja kwota: więcej zysku, ale i straty.</p><p style="margin:0 0 10px">Trend teraz: ${(v.kier || []).map(([s, w]) => `<b>${esc(s)}</b> ${Math.abs(w) < 0.005 ? 'czeka' : (w > 0 ? 'na wzrost' : 'na spadek') + ` za ${Math.round(Math.abs(w) * 100)}% kwoty`}`).join(', ') || 'ustala kierunek'}. Naprawdę potrzebna byłaby giełda z kontraktami.</p><p style="margin:0"><b>Próba trwa ${b.dniLowcy} dni.</b></p>`
      : v.rodzaj === 'trend' ? `<p style="margin:0 0 10px">Raz dziennie sprawdza, czy BTC i ETH rosną, czy spadają, i gra w tę stronę. Zarabia też na spadkach, bez dźwigni. Prawdziwie byłyby do tego potrzebne kontrakty futures.</p><p style="margin:0 0 10px">Teraz: ${(v.kier || []).map(([s, w]) => `<b>${esc(s)}</b> ${w > 0 ? 'na wzrost' : 'na spadek'}${Math.abs(w) < 0.9 ? ' (małą stawką)' : ''}`).join(', ') || 'ustala kierunek'}.</p><p style="margin:0"><b>Próba trwa ${b.dniLowcy} dni.</b></p>`
      : v.lowca ? `<p style="margin:0 0 10px">Łowca czeka z kupnem głęboko pod ceną. Gdy moneta nagle runie, kupuje tanio i sprzedaje przy odbiciu. Jeśli odbicia nie ma, wychodzi po ok. 6 godzinach, czasem ze stratą.</p>
      <p style="margin:0 0 10px">Teraz pilnuje ${v.czeka} monet. Okazji jest mało: bywają dni bez żadnej, a w czasie krachu kilka naraz.</p><p style="margin:0"><b>Próba trwa ${b.dniLowcy} dni</b>, bo po tygodniu transakcji byłoby za mało, żeby coś ocenić.</p>` : `<p style="margin:0 0 10px">Bot wystawia kupno trochę taniej i sprzedaż trochę drożej, a zarabia na różnicy. „Częściej” zadowala się mniejszą różnicą, „ostrożniej” czeka na większą.</p>
      <p style="margin:0"><b>Prawdziwe pieniądze dopiero gdy po tygodniu</b> wariant jest na plusie, także bez najlepszej monety, i większość dni była zyskowna.</p>`}</div></div></div>`;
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
  const v = h.startsWith('coin-') ? 'coin' : ['wallet', 'info', 'btc', 'bot'].includes(h) ? h : 'market';
  if (soft && v === 'info') { sideFoot(); return; }
  document.querySelectorAll('.view').forEach(el => el.hidden = el.id !== 'v-' + v);
  const tabV = v === 'coin' ? 'market' : v;
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === (v === 'btc' ? 'market' : tabV)));
  document.querySelectorAll('.sidenav button').forEach(b => b.classList.toggle('on', b.dataset.v === tabV));
  $('#pageTitle').textContent = v === 'coin' ? nameOf(h.slice(5)) : TITLES[v];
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

setInterval(() => { if (location.hash === '#bot' && !document.hidden) loadBot(); }, 30e3);
addEventListener('hashchange', () => { route(); scrollTo(0, 0); });

document.addEventListener('click', async e => {
  const tr = e.target.closest('tr[data-sym]'); if (tr) { location.hash = 'coin-' + tr.dataset.sym; return; }
  const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.v) { const nh = t.dataset.v === 'market' ? '' : t.dataset.v; if (location.hash.slice(1) === nh) route(); else location.hash = nh; }
  else if (t.dataset.sym) location.hash = 'coin-' + t.dataset.sym;
  else if (t.hasAttribute('data-back')) history.length > 1 ? history.back() : (location.hash = '');
  else if (t.dataset.f) { st.filter = t.dataset.f; renderMarket(); }
  else if (t.dataset.kwota) { st.botK = +t.dataset.kwota; renderBot(); }
  else if (t.dataset.bot) { st.botV = t.dataset.bot; renderBot(); }
  else if (t.dataset.range) { st.range = +t.dataset.range; route(); }
  else if (t.dataset.buy) openBuy(t.dataset.buy);
  else if (t.dataset.sell) openSell(t.dataset.sell);
  else if (t.hasAttribute('data-close')) t.closest('dialog').close();
  else if (t.id === 'refresh') { load(); if (location.hash === '#bot') loadBot(); }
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
