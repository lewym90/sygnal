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
    const [rate, stats, btc] = await Promise.all([getRate(), fetch(st.set.platform === 'x' ? 'stats-x.json' : 'stats.json').then(r => r.json()).catch(() => null), klines('BTC')]);
    st.rate = rate; LS.set('rate', rate); st.stats = stats;
    st.candles.BTC = btc; st.reg = E.btcRegime(btc.slice(0, btc[btc.length - 1][0] + 864e5 > Date.now() ? -1 : undefined));
    const syms = [...new Set([...coinList().map(c => c[0]), ...st.pos.map(p => p.sym)])].filter(s => s !== 'BTC');
    for (let i = 0; i < syms.length; i += 6) {
      await Promise.all(syms.slice(i, i + 6).map(async s => { try { st.candles[s] = await klines(s); } catch (e) { console.warn(e); } }));
    }
    analyzeAll(); st.loadedAt = Date.now();
    notify();
  } catch (e) {
    $('#list').innerHTML = `<div class="empty">Nie udało się pobrać danych (${esc(e.message)}). Sprawdź internet i odśwież.</div>`;
  }
  btn.classList.remove('spin');
  route();
}
function analyzeAll() {
  for (const s in st.candles) {
    const d = st.candles[s]; if (!d || d.length < 230) continue;
    try { st.res[s] = E.analyze(d, st.reg, null, opt()); } catch (e) { console.warn(s, e); }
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

// ---------- ceny na żywo co 30 s ----------
async function liveTick() {
  if (document.visibilityState !== 'visible' || !st.loadedAt || document.querySelector('dialog[open]')) return;
  try {
    const syms = Object.keys(st.candles);
    const r = await fetch(`${API}/ticker/price?symbols=${encodeURIComponent(JSON.stringify(syms.map(s => s + 'USDT')))}`);
    for (const { symbol, price } of await r.json()) {
      const d = st.candles[symbol.replace(/USDT$/, '')]; const last = d?.[d.length - 1]; if (!last) continue;
      const v = +price;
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

// ---------- widok: rynek ----------
const ORDER = { KUP: 0, BLISKO: 1, CZEKAJ: 2, 'SŁABA': 3, 'RYNEK SPADA': 4 };
function renderRegime() {
  const g = st.reg; if (!g) return;
  const el = $('#regime');
  const need = g.e200 / g.price - 1;
  if (g.now) {
    el.className = 'regime ok';
    el.innerHTML = `<button class="linkbtn" data-v="btc">Szczegóły →</button><h3>Rynek rośnie. Sygnały KUP są aktywne.</h3><p>Bitcoin <span class="num">${pln(g.price)}</span> jest nad rosnącą średnią 200-dniową (<span class="num">${pln(g.e200)}</span>). W takich warunkach strategia zarabiała.</p>`;
  } else {
    el.className = 'regime bad';
    const why = g.price < g.e200 ? `Bitcoin (<span class="num">${pln(g.price)}</span>) jest ${pct(1 - g.price / g.e200, false)} pod średnią 200-dniową (<span class="num">${pln(g.e200)}</span>). Żeby ją odzyskać, musi urosnąć o ${pct(need, false)}` : 'Bitcoin jest nad średnią 200-dniową, ale ona wciąż opada';
    const prog = Math.max(0, Math.min(1, g.price / g.e200));
    el.innerHTML = `<h3>Rynek w trendzie spadkowym. Nie kupuj.</h3><p>${why}. Sygnał KUP wróci, gdy BTC wróci nad tę średnią i ona zacznie rosnąć. Łapanie dołków w takim rynku testowałem: traciło.</p><div class="meter" title="Cena BTC względem średniej 200-dniowej"><i style="width:${(prog * 100).toFixed(0)}%"></i></div><button class="ghost wide" data-v="btc" style="margin-top:12px">Śledź odwrócenie na żywo →</button>`;
  }
}
function renderMarket() {
  renderRegime();
  const rows = Object.entries(st.res).filter(([s]) => coinList().some(c => c[0] === s))
    .filter(([, r]) => st.filter === 'all' || r.state === st.filter)
    .sort(([, a], [, b]) => (ORDER[a.state] - ORDER[b.state]) || (ORDER[a.state] < 3 ? a.dist - b.dist : b.score - a.score));
  const held = new Set(st.pos.map(p => p.sym));
  $('#list').innerHTML = rows.length ? rows.map(([s, r]) => `
    <button class="coin" data-sym="${esc(s)}">
      <span class="logo" style="color:${COLORS[s] || 'var(--ink)'}">${esc(s.slice(0, 4))}</span>
      <span><span class="nm">${esc(nameOf(s))}${held.has(s) ? ' <span class="tag t-CZEKAJ">masz</span>' : ''}</span>
        <span class="sub"><span class="num">${pln(r.price)}</span><span class="num ${cls(r.chg7)}">7d ${pct(r.chg7)}</span><span class="num ${cls(r.chg30)}">30d ${pct(r.chg30)}</span></span></span>
      <span class="right"><span class="tag t-${r.state.split(' ')[0]}">${r.state}</span>
        <span class="note num">${r.state === 'BLISKO' || r.state === 'CZEKAJ' ? 'do wybicia ' + pct(r.dist, false) : 'siła ' + r.score}</span></span>
    </button>`).join('') : `<div class="empty">${st.filter === 'KUP' ? 'Dziś nie ma żadnego sygnału KUP. To normalne: strategia kupuje rzadko i tylko w mocnym trendzie.' : 'Brak monet w tej grupie.'}</div>`;
  $('#updated').textContent = st.loadedAt ? `Dane z Binance, kurs USD/PLN ${st.rate.toFixed(3)}. Odświeżono ${new Date(st.loadedAt).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })}. ` : '';
}

// ---------- widok: moneta ----------
function verdictHtml(s, r, p) {
  const cs = st.stats?.coins?.[s], pool = st.stats?.pool;
  const hold = cs?.medDaysWin || pool?.medDaysWin || 30;
  if (p) {
    const x = r.pos;
    const txt = x.phase === 'noc' ? 'Dzień zamknął się pod stopem. Nic nie rób w nocy – o 9:00 dostaniesz jasną decyzję: sprzedać czy trzymać.'
      : { SPRZEDAJ: 'Sprzedaj teraz.', UWAGA: 'Trzymaj, ale uważaj.', TRZYMAJ: 'Trzymaj. Trend trwa.' }[x.state];
    return `<div class="verdict v-${x.state}"><div class="big">${x.state}</div><p>${txt}</p>
      ${x.reasons.length ? `<ul>${x.reasons.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
      ${x.notes?.length ? `<p class="note">Informacyjnie: ${x.notes.map(esc).join('; ')}.</p>` : ''}
      <div class="plan">
        <div><b class="num ${cls(x.pl)}">${pct(x.pl)}</b><span>wynik po opłatach</span></div>
        <div><b class="num">${pln(x.stop)}</b><span>sprzedaj, jeśli dzień zamknie się poniżej</span></div>
        <div><b class="num">${pln(x.peak)}</b><span>najwyżej od zakupu</span></div>
        <div><b class="num">${days(x.days)}</b><span>trzymasz (typowo zyskowne ~${weeks(hold)})</span></div>
      </div></div>`;
  }
  const P = {
    KUP: ['KUP', `${r.liveKup ? 'Cena właśnie przebiła najwyższy poziom z 50 dni' : 'Dzień zamknął się na najwyższym poziomie od 50 dni'}, a cały rynek rośnie. Kupuj. Taki sam sygnał w przeszłości: ${pool ? pct(pool.win, false) : '~35%'} transakcji kończyło się zyskiem, ale zyski były średnio ${pool ? (pool.avgWin / -pool.avgLoss).toFixed(1) : '3'}× większe niż straty.`],
    BLISKO: ['BLISKO', `Sygnał KUP pojawi się, gdy dzień zamknie się powyżej <b class="num">${pln(r.trigger)}</b>. Brakuje ${pct(r.dist, false)}.Gdy cena go przebije, od razu dostaniesz KUP na WhatsAppie.`],
    CZEKAJ: ['CZEKAJ', `Trend jest w porządku, ale brakuje wybicia. Kupuj dopiero po zamknięciu dnia powyżej <b class="num">${pln(r.trigger)}</b> (brakuje ${pct(r.dist, false)}).`],
    'SŁABA': ['NIE KUPUJ', `Cena jest pod średnią 200-dniową (<span class="num">${pln(r.e200)}</span>), czyli trend tej monety jest spadkowy.`],
    'RYNEK SPADA': ['NIE KUPUJ', 'Bitcoin jest w trendzie spadkowym, a wtedy prawie wszystkie altcoiny spadają razem z nim. Poczekaj na zielony baner na ekranie Rynek.'],
  }[r.state];
  return `<div class="verdict v-${r.state === 'KUP' ? 'KUP' : r.state === 'BLISKO' ? 'BLISKO' : 'x'}"><div class="big">${P[0]}</div><p>${P[1]}</p>
    ${r.why.length ? `<ul>${r.why.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
    ${r.state === 'KUP' || r.state === 'BLISKO' ? `<div class="plan">
      <div><b class="num">${pln(r.stopIfBuy)}</b><span>stop startowy, jeśli kupisz teraz (${pct(r.stopIfBuy / r.closePrice - 1)})</span></div>
      <div><b class="num">~${weeks(hold)}</b><span>typowy czas zyskownej transakcji${cs ? ' na tej monecie' : ''}</span></div>
      <div><b class="num up">${pct(cs?.avgWin ?? pool?.avgWin ?? .5)}</b><span>średni zysk zyskownych</span></div>
      <div><b class="num dn">${pct(cs?.avgLoss ?? pool?.avgLoss ?? -.14)}</b><span>średnia strata nieudanych</span></div>
      ${st.set.capital ? (() => { const stopD = 1 - r.stopIfBuy / r.closePrice, amt = Math.min(st.set.capital * 0.02 / stopD, st.set.capital / 4); return `<div><b class="num">${Math.round(amt).toLocaleString('pl-PL')} zł</b><span>ile kupić: przy stopie stracisz najwyżej ${Math.round(amt * stopD).toLocaleString('pl-PL')} zł (2% kapitału)</span></div>`; })() : '<div><b>Ile kupić?</b><span>wpisz swój kapitał w „Jak to działa” → Ustawienia</span></div>'}
    </div><p class="note">Nie ma stałej daty sprzedaży: stop idzie w górę za ceną, a aplikacja powie SPRZEDAJ, gdy trend się skończy. Zaznacz zakup, a będę pilnował pozycji.</p>` : ''}
  </div>`;
}
function renderCoin(s) {
  const r = st.res[s] || (st.candles[s] && E.analyze(st.candles[s], st.reg, null, opt()));
  const v = $('#v-coin');
  if (!r) { v.innerHTML = `<button class="back" data-back>← Rynek</button><div class="loading">Ładuję ${esc(s)}…</div>`; return; }
  const p = st.pos.find(x => x.sym === s);
  const pr = p ? posRes(p) : r;
  const cs = st.stats?.coins?.[s];
  v.innerHTML = `<button class="back" data-back>← Rynek</button>
    <div class="hero"><div><h1>${esc(nameOf(s))}</h1><span class="note">${esc(s)} · siła trendu ${r.score}/100</span></div>
      <div style="text-align:right"><div class="price num">${pln(r.price)}</div><span class="num ${cls(r.chg7)}">7 dni ${pct(r.chg7)}</span></div></div>
    ${verdictHtml(s, pr, p)}
    ${p ? `<div class="btnrow"><button class="ghost" data-sell="${esc(p.id)}">Sprzedałem</button></div>` : `<button class="${r.state === 'KUP' ? 'primary' : 'ghost'} wide" data-buy="${esc(s)}">Kupiłem ${esc(s)}</button>`}
    <div class="fig"><canvas id="chart"></canvas></div>
    <div class="legend"><span><i style="background:var(--blue)"></i>średnia 50 dni</span><span><i style="background:var(--warn)"></i>średnia 200 dni</span><span><i style="background:var(--buy)"></i>szczyt 50 dni (poziom KUP)</span>${p ? '<span><i style="background:var(--sell)"></i>stop</span>' : ''}</div>
    <div class="ranges">${[90, 180, 365, 900].map(n => `<button class="chip ${st.range === n ? 'on' : ''}" data-range="${n}">${n < 365 ? n + ' dni' : n === 365 ? '1 rok' : 'wszystko'}</button>`).join('')}</div>
    ${cs ? `<div class="card"><h3>Wehikuł czasu: ta strategia na ${esc(s)} od ${new Date(cs.since).getFullYear()}</h3>
      <p>Każdy sygnał KUP i każde SPRZEDAJ z przeszłości, z opłatą ${st.set.feePct}% przy kupnie i przy sprzedaży (${st.set.platform === 'x' ? 'Revolut X' : 'zwykły Revolut'}).</p>
      <div class="stats">
        <div><b class="num">${cs.n}</b><span>transakcji</span></div>
        <div><b class="num">${pct(cs.win, false)}</b><span>zyskownych</span></div>
        <div><b class="num ${cls(cs.avg)}">${pct(cs.avg)}</b><span>średnio na transakcję</span></div>
        <div><b class="num ${cls(cs.total)}">${pct(cs.total)}</b><span>strategia łącznie</span></div>
        <div><b class="num ${cls(cs.bh)}">${pct(cs.bh)}</b><span>kup i trzymaj</span></div>
        <div><b class="num dn">${pct(cs.maxDD)}</b><span>najgorszy spadek kapitału (trzymanie: ${pct(cs.bhDD)})</span></div>
      </div>
      <table class="trades"><thead><tr><th>Zakup</th><th>Sprzedaż</th><th>Dni</th><th>Wynik</th></tr></thead><tbody>
      ${cs.trades.slice().reverse().map(t => `<tr><td>${dateStr(t.in)}</td><td>${t.open ? 'otwarta' : dateStr(t.out)}</td><td class="num">${t.days}</td><td class="num ${cls(t.ret)}">${pct(t.ret)}</td></tr>`).join('')}
      </tbody></table></div>` : ''}`;
  drawChart(s, p ? pr : null, p);
}

// ---------- wykres ----------
let ro;
function drawChart(s, pr, p) {
  const cv = $('#chart'); if (!cv) return;
  const draw = () => {
    const d = st.candles[s]; if (!d) return;
    const S = E.prepare(d), n = d.length, N = Math.min(st.range, n), from = n - N;
    const W = cv.clientWidth, H = cv.clientHeight, dpr = devicePixelRatio || 1;
    cv.width = W * dpr; cv.height = H * dpr; const g = cv.getContext('2d'); g.scale(dpr, dpr);
    const hi50 = i => Math.max(...S.c.slice(Math.max(0, i - 50), i));
    let lo = Infinity, hi = -Infinity;
    for (let i = from; i < n; i++) { lo = Math.min(lo, S.l[i]); hi = Math.max(hi, S.h[i]); }
    const pad = { l: 8, r: 64, t: 12, b: 22 };
    const x = i => pad.l + (i - from + .5) * (W - pad.l - pad.r) / N;
    const logS = hi / lo > 3; const tf = v => logS ? Math.log(v) : v;
    const y = v => pad.t + (tf(hi) - tf(v)) / (tf(hi) - tf(lo)) * (H - pad.t - pad.b);
    g.font = '11px JetBrains Mono, monospace'; g.fillStyle = '#8b94a3'; g.strokeStyle = '#262c36'; g.lineWidth = 1;
    for (let k = 0; k <= 4; k++) { const v = logS ? Math.exp(tf(lo) + (tf(hi) - tf(lo)) * k / 4) : lo + (hi - lo) * k / 4; const yy = y(v);
      g.beginPath(); g.moveTo(pad.l, yy); g.lineTo(W - pad.r, yy); g.stroke(); g.fillText(pln(v).replace('\u00a0zł', ''), W - pad.r + 6, yy + 4); }
    const months = new Set(); for (let i = from; i < n; i++) { const dt = new Date(S.t[i]); const k = dt.getUTCFullYear() * 12 + dt.getUTCMonth();
      if (!months.has(k)) { months.add(k); if (months.size > 1 && (N < 400 || dt.getUTCMonth() % 3 === 0)) g.fillText(dt.toLocaleDateString('pl-PL', { month: 'short' }) + (dt.getUTCMonth() === 0 ? ' ' + String(dt.getUTCFullYear()).slice(2) : ''), x(i), H - 6); } }
    const bw = Math.max(1, (W - pad.l - pad.r) / N * .7);
    for (let i = from; i < n; i++) {
      const up = S.c[i] >= S.o[i]; g.strokeStyle = g.fillStyle = up ? '#2ee68a' : '#ff5466';
      g.beginPath(); g.moveTo(x(i), y(S.h[i])); g.lineTo(x(i), y(S.l[i])); g.stroke();
      const a = y(Math.max(S.o[i], S.c[i])), b = y(Math.min(S.o[i], S.c[i])); g.fillRect(x(i) - bw / 2, a, bw, Math.max(1, b - a));
    }
    const line = (arr, col, dash = []) => { g.strokeStyle = col; g.lineWidth = 2; g.setLineDash(dash); g.beginPath(); let st0 = false;
      for (let i = from; i < n; i++) { const v = arr(i); if (!isFinite(v)) continue; st0 ? g.lineTo(x(i), y(v)) : g.moveTo(x(i), y(v)); st0 = true; } g.stroke(); g.setLineDash([]); };
    line(i => S.e50[i], '#6aa8ff'); line(i => S.e200[i], '#ffc043'); line(i => i > 50 ? hi50(i) : NaN, 'rgba(46,230,138,.7)', [5, 4]);
    if (p && pr?.pos) { const yy = y(pr.pos.stop); g.strokeStyle = '#ff5466'; g.setLineDash([6, 4]); g.beginPath(); g.moveTo(pad.l, yy); g.lineTo(W - pad.r, yy); g.stroke(); g.setLineDash([]);
      const bi = S.t.findIndex(t => t + 864e5 > p.date); if (bi >= from) { g.fillStyle = '#eef1f5'; g.beginPath(); g.arc(x(bi), y(p.priceUsd), 5, 0, 7); g.fill(); } }
    // znaczniki historycznych transakcji
    const cs = st.stats?.coins?.[s];
    cs?.trades.forEach(t => { const bi = S.t.indexOf(t.in); if (bi >= from) { g.fillStyle = '#2ee68a'; g.beginPath(); g.moveTo(x(bi), y(S.l[bi]) + 6); g.lineTo(x(bi) - 5, y(S.l[bi]) + 14); g.lineTo(x(bi) + 5, y(S.l[bi]) + 14); g.fill(); }
      const so = t.out && S.t.indexOf(t.out); if (so >= from) { g.fillStyle = '#ff5466'; g.beginPath(); g.moveTo(x(so), y(S.h[so]) - 6); g.lineTo(x(so) - 5, y(S.h[so]) - 14); g.lineTo(x(so) + 5, y(S.h[so]) - 14); g.fill(); } });
  };
  ro?.disconnect(); ro = new ResizeObserver(draw); ro.observe(cv);
}

// ---------- widok: odwrócenie rynku (BTC na żywo) ----------
let roB;
function btcModel() {
  const d = st.candles.BTC; if (!d) return null;
  const S = E.prepare(d), n = d.length, i = n - 1, price = d[i][4];
  const e200 = S.e200[i], e200prev = S.e200[i - 20], rising = e200 > e200prev;
  const pace = (S.c[i] / S.c[i - 28]) ** (7 / 28) - 1; // tempo ostatnich 4 tygodni, na tydzień
  // symulacja: cena rośnie w stałym tempie g/tydzień, kiedy oba warunki będą spełnione
  const sim = g => { const e = S.e200.slice(0, n), c = S.c.slice(0, n); const path = [];
    for (let k = 1; k <= 730; k++) { const p = c[c.length - 1] * (1 + g) ** (1 / 7); const ne = e[e.length - 1] + (p - e[e.length - 1]) * 2 / 201;
      c.push(p); e.push(ne); path.push([d[i][0] + k * 864e5, p, ne]);
      if (p > ne && ne > e[e.length - 21]) return { days: k, price: p, path }; }
    return { days: null, path }; };
  const scen = [[0.02, '2% tygodniowo'], [0.01, '1% tygodniowo'], [0.005, '0,5% tygodniowo']].map(([g, l]) => ({ g, l, ...sim(g) }));
  const paceSim = pace > 0.001 ? sim(pace) : null;
  // poprzednie okresy spadków (do tabeli)
  const on = S.t.map((t, k) => k > 220 && S.c[k] > S.e200[k] && S.e200[k] > S.e200[k - 20]);
  let since = null; for (let k = i; k > 220; k--) { if (on[k]) break; since = k; }
  return { S, n, i, price, e200, rising, pace, scen, paceSim, on, since, gap: e200 / price - 1, slope: (e200 / S.e200[i - 7] - 1) };
}
function renderBtc() {
  const v = $('#v-btc'); const M = btcModel();
  if (!M) { v.innerHTML = '<div class="loading">Ładuję Bitcoina…</div>'; return; }
  const ok1 = M.price > M.e200, ok2 = M.rising, now = ok1 && ok2;
  const sinceDays = M.since ? M.i - M.since : 0;
  const dfmt = t => new Date(t).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', year: 'numeric' });
  v.innerHTML = `<button class="back" data-back>← Rynek</button>
    <div class="hero"><div><h1>Odwrócenie rynku</h1><span class="note">Bitcoin na żywo · odświeżanie co 30 s</span></div>
      <div style="text-align:right"><div class="price num">${pln(M.price)}</div><span class="num">${Math.round(M.price).toLocaleString('pl-PL')} $</span></div></div>
    <div class="verdict v-${now ? 'KUP' : 'x'}"><div class="big">${now ? 'Rynek rośnie' : 'Jeszcze nie'}</div>
      <p>${now ? 'Oba warunki są spełnione, sygnały KUP są aktywne.' : `Trend spadkowy trwa od ${sinceDays} dni. KUP wróci, gdy spełnią się oba warunki:`}</p>
      <ul class="checks"><li class="${ok1 ? 'yes' : 'no'}">${ok1 ? '✓' : '✗'} Bitcoin nad średnią 200-dniową (<span class="num">${Math.round(M.e200).toLocaleString('pl-PL')} $</span>)${ok1 ? '' : `: brakuje <b class="num">${pct(M.gap, false)}</b>`}</li>
        <li class="${ok2 ? 'yes' : 'no'}">${ok2 ? '✓' : '✗'} Średnia 200-dniowa rośnie${ok2 ? '' : ` (teraz spada o ${pct(-M.slope, false)} tygodniowo)`}</li></ul>
      <div class="meter big2"><i style="width:${Math.min(100, M.price / M.e200 * 100).toFixed(1)}%"></i><span>${(M.price / M.e200 * 100).toFixed(0)}% drogi do średniej</span></div></div>
    <div class="fig"><canvas id="btcChart"></canvas></div>
    <div class="legend"><span><i style="background:var(--ink)"></i>BTC</span><span><i style="background:var(--warn)"></i>średnia 200 dni</span><span><i style="background:var(--buy)"></i>scenariusze wzrostu</span></div>
    ${now ? '' : `<div class="card"><h3>Kiedy może wrócić KUP?</h3><p>Jeśli Bitcoin będzie rósł w stałym tempie:</p>
      <table class="trades"><thead><tr><th>Tempo</th><th>Za ile</th><th>Kiedy</th><th>Cena BTC</th></tr></thead><tbody>
      ${M.scen.map(x => `<tr><td>${x.l}</td><td class="num">${x.days ? weeks(x.days) : '> 2 lata'}</td><td>${x.days ? dfmt(x.path[x.days - 1][0]) : '–'}</td><td class="num">${x.days ? Math.round(x.price / 1000) + ' tys. $' : '–'}</td></tr>`).join('')}
      </tbody></table>
      <p class="note">Tempo z ostatnich 4 tygodni: <b class="num ${cls(M.pace)}">${pct(M.pace)}</b> tygodniowo${M.paceSim?.days ? `. Gdyby się utrzymało, KUP wróciłby za około <b>${weeks(M.paceSim.days)}</b> (${dfmt(M.paceSim.path[M.paceSim.days - 1][0])})` : '. W tym tempie KUP nie wróci'}.</p>
      <p class="note">Historycznie zwykłe korekty kończyły się po 1–3 miesiącach, a prawdziwe bessy (2018, 2022, 2025–26) trwały 10–14 miesięcy. Gdy warunki się spełnią, dostaniesz wiadomość na WhatsAppie.</p></div>`}`;
  const cv = $('#btcChart');
  const draw = () => {
    const W = cv.clientWidth, H = cv.clientHeight, dpr = devicePixelRatio || 1; cv.width = W * dpr; cv.height = H * dpr;
    const g = cv.getContext('2d'); g.scale(dpr, dpr);
    const back = 365, from = M.n - back, S = M.S;
    const fut = now ? [] : M.scen.map(x => x.path.slice(0, (x.days || 240) + 10));
    const horizon = now ? 0 : Math.max(...fut.map(p => p.length));
    const N = back + horizon;
    let lo = Infinity, hi = -Infinity;
    for (let k = from; k < M.n; k++) { lo = Math.min(lo, S.c[k], S.e200[k]); hi = Math.max(hi, S.c[k], S.e200[k]); }
    fut.forEach(p => p.forEach(([, a, b]) => { hi = Math.max(hi, a, b); lo = Math.min(lo, a, b); }));
    lo *= 0.95; hi *= 1.03;
    const pad = { l: 8, r: 58, t: 12, b: 22 };
    const x = k => pad.l + k * (W - pad.l - pad.r) / N, y = v => pad.t + (Math.log(hi) - Math.log(v)) / (Math.log(hi) - Math.log(lo)) * (H - pad.t - pad.b);
    g.font = '11px JetBrains Mono, monospace'; g.fillStyle = '#8b94a3'; g.strokeStyle = '#262c36'; g.lineWidth = 1;
    for (let q = 0; q <= 4; q++) { const v2 = Math.exp(Math.log(lo) + (Math.log(hi) - Math.log(lo)) * q / 4); g.beginPath(); g.moveTo(pad.l, y(v2)); g.lineTo(W - pad.r, y(v2)); g.stroke(); g.fillText(Math.round(v2 / 1000) + 'k $', W - pad.r + 6, y(v2) + 4); }
    // tło: okresy trendu wzrostowego
    for (let k = from; k < M.n; k++) if (M.on[k]) { g.fillStyle = 'rgba(46,230,138,.07)'; g.fillRect(x(k - from), pad.t, x(1) - x(0) + .5, H - pad.t - pad.b); }
    const xNow = x(back - 1); g.strokeStyle = '#3a414d'; g.setLineDash([2, 3]); g.beginPath(); g.moveTo(xNow, pad.t); g.lineTo(xNow, H - pad.b); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#8b94a3'; g.fillText('dziś', xNow - 30, H - 6);
    const line = (pts, col, w = 2, dash = []) => { g.strokeStyle = col; g.lineWidth = w; g.setLineDash(dash); g.beginPath(); pts.forEach(([k, v2], j) => j ? g.lineTo(x(k), y(v2)) : g.moveTo(x(k), y(v2))); g.stroke(); g.setLineDash([]); };
    const hist = []; const em = []; for (let k = from; k < M.n; k++) { hist.push([k - from, S.c[k]]); em.push([k - from, S.e200[k]]); }
    line(em, '#ffc043', 2); line(hist, '#eef1f5', 2);
    fut.forEach((p, j) => { const al = [.9, .6, .35][j];
      line(p.map(([, a], k) => [back + k, a]), `rgba(46,230,138,${al})`, 1.6, [5, 4]); line(p.map(([, , b], k) => [back + k, b]), `rgba(255,192,67,${al})`, 1.2, [2, 4]);
      const sc = M.scen[j]; if (sc.days) { const k = back + sc.days - 1; g.fillStyle = `rgba(46,230,138,${al})`; g.beginPath(); g.arc(x(k), y(sc.price), 4.5, 0, 7); g.fill(); } });
    g.fillStyle = '#eef1f5'; g.beginPath(); g.arc(xNow, y(M.price), 5, 0, 7); g.fill();
  };
  roB?.disconnect(); roB = new ResizeObserver(draw); roB.observe(cv);
}

// ---------- widok: portfel ----------
function renderWallet() {
  const sells = [];
  const bg = st.srv === true ? '<p class="note bgok">● Pilnowanie w tle włączone: sprawdzam pozycje co minutę i piszę na WhatsAppie (grupa „Sygnał”), także gdy aplikacja jest zamknięta.</p>'
    : st.srv === false ? '<div class="card warnc"><h3>Serwer Sygnału nie odpowiada</h3><p>Pozycje są teraz pilnowane tylko przy otwartej aplikacji. Jeśli serwer nie jest jeszcze zainstalowany, wpisz na VPS (Termius) jedną komendę:</p><p class="num cmd">curl -fsSL https://raw.githubusercontent.com/lewym90/sygnal/main/serwer/install.sh | sudo bash</p><div class="btnrow"><button class="ghost" id="copyCmd">Kopiuj komendę</button><button class="ghost" id="resync">Sprawdź ponownie</button></div></div>' : '';
  $('#positions').innerHTML = (st.pos.length ? bg : '') + (st.pos.length ? st.pos.map(p => {
    const r = posRes(p);
    if (!r) return `<div class="pos"><div class="hd"><b>${esc(p.sym)}</b><span class="note">ładuję…</span></div></div>`;
    const x = r.pos; if (x.state === 'SPRZEDAJ') sells.push(p.sym);
    const val = p.amountPln ? p.amountPln * (1 + x.pl) : null;
    return `<div class="pos s-${x.state}"><div class="hd"><b>${esc(nameOf(p.sym))}</b><span class="tag t-${x.state}">${x.state}</span></div>
      <div class="pl num ${cls(x.pl)}">${pct(x.pl)}${val ? ` <span class="note">(${(val - p.amountPln).toLocaleString('pl-PL', { maximumFractionDigits: 0 })} zł)</span>` : ''}</div>
      <div class="note">kupione ${dateStr(p.date)} po ${pln(p.priceUsd)} · teraz ${pln(r.price)} · stop ${pln(x.stop)}</div>
      ${x.reasons.length ? `<ul>${x.reasons.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : '<ul><li>Trend trwa, stop podąża za ceną.</li></ul>'}
      <div class="btnrow"><button class="ghost" data-sym="${esc(p.sym)}">Wykres i szczegóły</button><button class="ghost" data-sell="${esc(p.id)}">Sprzedałem</button></div></div>`;
  }).join('') : '<div class="empty">Nie masz zapisanych pozycji. Gdy kupisz coś w Revolucie, otwórz monetę i naciśnij „Kupiłem”. Od tej chwili pilnuję momentu sprzedaży.</div>');
  const b = $('#badge'); b.hidden = !sells.length; b.textContent = sells.length;
  const tot = st.hist.reduce((a, h) => a + (h.amountPln ? h.amountPln * h.ret : 0), 0);
  $('#history').innerHTML = st.hist.length ? `<table class="trades"><thead><tr><th>Moneta</th><th>Kupione</th><th>Sprzedane</th><th>Wynik</th></tr></thead><tbody>${st.hist.slice().reverse().map(h => `<tr><td>${esc(h.sym)}</td><td>${dateStr(h.date)}</td><td>${dateStr(h.sold)}</td><td class="num ${cls(h.ret)}">${pct(h.ret)}</td></tr>`).join('')}</tbody></table>${tot ? `<p class="note">Łącznie: <b class="num ${cls(tot)}">${tot.toLocaleString('pl-PL', { maximumFractionDigits: 0 })} zł</b></p>` : ''}` : '<div class="empty">Jeszcze nic nie sprzedałeś.</div>';
}

// ---------- widok: jak to działa ----------
function renderInfo() {
  const s = st.stats, P = s?.pool, O = s?.oos;
  const yrs = s ? Object.entries(s.years) : [];
  if (yrs.length) { const y0 = +yrs[0][0], y1 = +yrs[yrs.length - 1][0]; for (let y = y0; y <= y1; y++) if (!s.years[y]) yrs.push([String(y), { n: 0, avg: 0 }]); yrs.sort((a, b) => a[0] - b[0]); }
  const maxAbs = Math.max(...yrs.map(([, v]) => Math.abs(v.avg)), .01);
  $('#v-info').innerHTML = `<div class="info">
    <h2>Co robi Sygnał</h2>
    <p>Przez całą dobę sprawdzam ${coinList().length} kryptowalut z Revoluta i daję jeden z trzech komunikatów: <b>KUP</b>, <b>TRZYMAJ/UWAGA</b> albo <b>SPRZEDAJ</b>.</p>
    <h3>Zasada kupna (testowana)</h3>
    <ul><li>Bitcoin jest nad rosnącą średnią 200-dniową, czyli cały rynek jest w hossie.</li><li>Moneta jest nad swoją średnią 200-dniową.</li><li>Dzień zamyka się na najwyższym poziomie od 50 dni (wybicie).</li></ul>
    <h3>Zasada sprzedaży</h3>
    <ul><li>Stop startowy: cena zakupu minus 2,5× dzienna zmienność (ATR).</li><li>Potem stop idzie w górę za ceną: najwyższy szczyt od zakupu minus 4× ATR. Przy bardzo dużych wahaniach może lekko się obniżyć, żeby nie wyrzuciło Cię przypadkiem (w testach dawało to lepsze wyniki niż stop, który nigdy nie schodzi).</li><li>Liczy się cena na koniec dnia (dzień na giełdzie kończy się o 01:00 naszego czasu). Chwilowy spadek pod stop w ciągu dnia to tylko UWAGA, bo często od razu odbija. W testach sprzedawanie na takich spadkach dawało prawie o połowę mniejszy zysk.</li><li>Gdy dzień zamknie się pod stopem, w nocy dostajesz tylko informację: „nic nie rób, decyzja o 9:00”. <b>O 9:00 przychodzi jedna jasna wiadomość</b>: 🚨 SPRZEDAJ teraz (cena nadal pod stopem) albo ✅ TRZYMAJ (cena wróciła nad stop). Testy na danych 4-godzinnych: decyzja o 9:00 wypadała najlepiej, lepiej niż o 1:00, 5:00 czy 13:00.</li><li>SPRZEDAJ także wtedy, gdy po 20 dniach pozycja nadal nie jest na plusie.</li><li>UWAGA, gdy cena jest mniej niż 3% nad stopem albo chwilowo pod nim.</li><li>Najwyżej 6 pozycji naraz. Przy 6 otwartych nowe KUP nie przychodzą (tak liczyłem symulację portfela).</li></ul>
    <h3>Dlaczego tak, a nie Fibonacci i świeczki</h3>
    <p>Przetestowałem na historii kilka podejść: punktację z formacji (wyższe szczyty i dołki, odbicia od Fibonacciego 38–62%, przecięcia średnich, MACD, RSI, wolumen), łapanie dołków po wyprzedaniu i wybicia. Formacje i Fibonacci po opłatach Revoluta traciły. Łapanie dołków traciło zawsze. Wybicia z filtrem rynku zarabiały. Formacje zostały w aplikacji jako opis i „siła trendu”, ale o KUP decyduje to, co działało.</p>
    ${P ? `<div class="card"><h3>Wyniki na ${Object.keys(s.coins).length} monetach, ${P.n} transakcji</h3>
      <div class="stats"><div><b class="num">${pct(P.win, false)}</b><span>transakcji zyskownych</span></div><div><b class="num up">${pct(P.avgWin)}</b><span>średni zysk w ~${days(P.medDaysWin)}</span></div><div><b class="num dn">${pct(P.avgLoss)}</b><span>średnia strata w ~${days(P.medDaysLoss)}</span></div><div><b class="num up">${pct(P.avg)}</b><span>średnio na transakcję po opłatach</span></div></div>
      <p class="note">Od 2023 (dane, na których niczego nie dopasowywałem): ${O.n} transakcji, ${pct(O.win, false)} zyskownych, średnio ${pct(O.avg)} na transakcję.</p>
      <div class="bars">${yrs.map(([y, v]) => `<div class="bar"><span class="num">${y} (${v.n})</span><span class="tr"><i style="width:${(Math.abs(v.avg) / maxAbs * 100).toFixed(0)}%;background:${v.avg >= 0 ? 'var(--buy)' : 'var(--sell)'}"></i></span><span class="num ${cls(v.avg)}">${v.n ? pct(v.avg) : 'z boku'}</span></div>`).join('')}</div>
      <p class="note">Średni wynik transakcji w danym roku. W 2022 (bessa, BTC −65%) filtr rynku nie dał ani jednego sygnału, więc kapitał był bezpieczny. W latach 2025–2026 rynek szedł bokiem i w dół, a strategia traciła po trochu.</p></div>` : ''}
    <h3>Jak grać, żeby wyszło jak w testach</h3>
    <ul><li><b>Kupuj na Revolut X, nie w zakładce Krypto.</b> Symulacja portfela od 2023: zwykły Revolut daje około 0–2% rocznie, a Revolut X 20–35% rocznie. Opłata 1,49% plus spread przy każdym ruchu zjada większość zysku.</li>
      <li><b>Najwyżej 6 pozycji naraz</b>, a każda tak duża, żeby strata na stopie wynosiła około 2% całego kapitału. Aplikacja wyliczy kwotę, gdy podasz kapitał. W testach obniżało to najgorszy spadek portfela z około 50% do około 37%.</li>
</ul>
    <h3>Czego się spodziewać</h3>
    <p>Na 3 transakcje zwykle 2 kończą się małą stratą, a 1 dużym zyskiem, który pokrywa resztę z nawiązką. Najważniejsze: <b>trzymaj się sygnałów, także stopu</b>. Kto ucina zyski za wcześnie albo nie sprzedaje na stopie, psuje cały rachunek. Sygnałów jest mało, a w bessie miesiącami nie ma żadnego.</p>
    <h3>Ustawienia</h3>
    <div class="setrow"><label>Gdzie kupujesz<select id="plat"><option value="revolut" ${st.set.platform !== 'x' ? 'selected' : ''}>Revolut, zakładka Krypto (1,49% + spread)</option><option value="x" ${st.set.platform === 'x' ? 'selected' : ''}>Revolut X (0–0,09%)</option></select></label>
      <label>Opłata, % przy każdej transakcji<input id="fee" type="number" step="0.01" value="${esc(st.set.feePct)}"></label></div>
    <div class="setrow" style="margin-top:12px"><label>Ile masz na krypto w sumie (zł) – do wyliczenia, ile kupić<input id="cap" type="number" inputmode="decimal" value="${esc(st.set.capital || '')}"></label><button class="ghost" id="saveFee">Zapisz</button></div>
    <p class="note">Revolut X to giełda Revoluta na tym samym koncie, z opłatą 0% przy zleceniu z limitem i 0,09% przy zleceniu natychmiastowym. W testach to największa poprawa wyników.</p>
    <div class="setrow" style="margin-top:12px"><label>Dodaj inną monetę (symbol z Binance, np. TAO)<input id="addSym" autocapitalize="characters"></label><button class="ghost" id="addBtn">Dodaj</button></div>
    ${st.extra.length ? `<p class="note">Dodane: ${st.extra.map(x => `${esc(x)} <button class="chip" data-del="${esc(x)}">usuń</button>`).join(' ')}</p>` : ''}
    <h3 id="bg">Pilnowanie w tle i powiadomienia</h3>
    <p>Gdy aplikacja jest otwarta, ceny odświeżają się co 30 sekund. Gdy jest zamknięta, pilnuje serwer Sygnału na Twoim VPS: pozycje sprawdza co minutę, cały rynek co 5 minut, a wiadomości wysyła na <b>WhatsApp, do grupy „Sygnał”</b> przez Gońca. Po kliknięciu „Kupiłem” pozycja trafia na serwer sama.</p>
    <div class="card"><h3>Instalacja serwera (raz)</h3>
      <p>W Termiusie, na serwerze, wklej:</p>
      <p class="num cmd">curl -fsSL https://raw.githubusercontent.com/lewym90/sygnal/main/serwer/install.sh | sudo bash</p>
      <button class="ghost wide" id="copyCmd">Kopiuj komendę</button>
      <p class="note">Komenda sama zakłada grupę „Sygnał” w Gońcu. Gońca ani innych aplikacji nie zmienia. Stan serwera: <b>${st.srv === true ? 'działa ✓' : st.srv === false ? 'nie odpowiada' : 'sprawdzam…'}</b></p></div>
    <p class="note">Co przychodzi: <b>🟢 KUP</b> (od razu, gdy cena przebije poziom wybicia), <b>✅ Pilnuję</b> (po „Kupiłem”), <b>💰</b> zysk +20/50/100%, <b>⚠️ UWAGA</b>, a potem częściej: ruch ceny o 2% i ostrzeżenie „tuż nad stopem”, na koniec <b>🚨 SPRZEDAJ</b>. Dochodzi jeszcze zmiana kierunku całego rynku.</p>
    <button class="ghost wide" id="notifBtn">${'Notification' in window && Notification.permission === 'granted' ? 'Powiadomienia w aplikacji włączone ✓' : 'Włącz też powiadomienia w samej aplikacji'}</button>
    <p class="note" style="margin-top:22px">To narzędzie pokazuje wyniki reguł na historii. Przeszłość nie gwarantuje przyszłości, a krypto potrafi spaść o połowę w kilka tygodni. Wchodź kwotami, których stratę zniesiesz.</p>
  </div>`;
}

// ---------- nawigacja ----------
function route(soft) {
  if (soft && location.hash === '#info') return;
  const h = location.hash.slice(1);
  const v = h.startsWith('coin-') ? 'coin' : ['wallet', 'info', 'btc'].includes(h) ? h : 'market';
  document.querySelectorAll('.view').forEach(el => el.hidden = el.id !== 'v-' + v);
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === (v === 'coin' || v === 'btc' ? 'market' : v)));
  if (v === 'market') renderMarket();
  if (v === 'coin') renderCoin(h.slice(5));
  if (v === 'wallet') renderWallet();
  if (v === 'info') renderInfo();
  if (v === 'btc') renderBtc();
  if (v !== 'coin') ro?.disconnect();
  if (st.loadedAt) renderWallet();
}
addEventListener('hashchange', () => { route(); scrollTo(0, 0); });

document.addEventListener('click', async e => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.v) { location.hash = t.dataset.v === 'market' ? '' : t.dataset.v; if (t.dataset.go) setTimeout(() => $('#bg')?.scrollIntoView(), 50); }
  else if (t.dataset.sym) location.hash = 'coin-' + t.dataset.sym;
  else if (t.hasAttribute('data-back')) history.length > 1 ? history.back() : (location.hash = '');
  else if (t.dataset.f) { st.filter = t.dataset.f; document.querySelectorAll('.filters .chip').forEach(c => c.classList.toggle('on', c === t)); renderMarket(); }
  else if (t.dataset.range) { st.range = +t.dataset.range; route(); }
  else if (t.dataset.buy) openBuy(t.dataset.buy);
  else if (t.dataset.sell) openSell(t.dataset.sell);
  else if (t.hasAttribute('data-close')) t.closest('dialog').close();
  else if (t.id === 'refresh') load();
  else if (t.id === 'copyCmd') { try { await navigator.clipboard.writeText('curl -fsSL https://raw.githubusercontent.com/lewym90/sygnal/main/serwer/install.sh | sudo bash'); t.textContent = 'Skopiowano ✓'; } catch { t.textContent = 'Zaznacz komendę i skopiuj ręcznie'; } }
  else if (t.id === 'resync') { t.textContent = 'Sprawdzam…'; await serverHello(); if (st.srv) await syncPositions(); renderWallet(); }
  else if (t.id === 'saveFee') { st.set.feePct = +$('#fee').value || 1.75; st.set.capital = +$('#cap').value || 0; LS.set('settings', st.set); syncPositions(); load(); t.textContent = 'Zapisano ✓'; }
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
