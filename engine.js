// Sygnał — silnik analizy (wspólny dla aplikacji i backtestów w Node)
// Świece: [time, open, high, low, close, quoteVolume]

// Ustawienia wybrane backtestem na 28 kryptowalutach 2018–2026 (z opłatą Revoluta)
export const DEFAULTS = {
  feePct: 1.75,      // opłata Revolut 1.49% + spread, na każdą stronę
  entry: 'donchian', // KUP: zamknięcie dnia na najwyższym poziomie z 50 dni
  dch: 50,
  atrMult: 4.0,      // trailing stop = najwyższy szczyt od zakupu - 4*ATR (test czułości: 3.5–5 najlepiej)
  initMult: 2.5,     // stop startowy = cena zakupu - 2.5*ATR
  pivot: 3,          // świece z każdej strony do potwierdzenia szczytu/dołka
  minScore: 60,
  exitStruct: false, exitEma: false,
  timeDays: 20,      // po 20 dniach bez zysku: sprzedaj (test: lekko lepiej, zwalnia kapitał)
};

// Reżim rynku: Bitcoin nad rosnącą średnią 200-dniową
export function btcRegime(btcCandles) {
  const B = prepare(btcCandles);
  const map = new Map(), close = new Map();
  B.t.forEach((t, i) => { map.set(t, B.c[i] > B.e200[i] && B.e200[i] > B.e200[i - 20]); close.set(t, B.c[i]); });
  const i = B.c.length - 1;
  return { map, close, now: map.get(B.t[i]), price: B.c[i], e200: B.e200[i], rising: B.e200[i] > B.e200[i - 20] };
}

// Drugi warunek rynku: dopływ dolarów (stablecoinów). d = { ok, zmiana } albo null, gdy brak danych.
export function zDoplywem(reg, d) {
  if (!reg || !d) return reg;
  const map = new Map(reg.map); if (!d.ok) map.set([...map.keys()].pop(), false);
  return { ...reg, map, trend: reg.trend ?? reg.now, now: (reg.trend ?? reg.now) && d.ok, doplyw: d };
}
// KUP dostaje tylko 20 kryptowalut o największym obrocie na świecie (test z monetami, które upadły: szersza lista traciła)
export const NAJWIEKSZE = 20;

// ---------- wskaźniki ----------
export function ema(a, n) {
  const k = 2 / (n + 1), o = new Array(a.length).fill(NaN);
  let s = 0;
  for (let i = 0; i < a.length; i++) {
    if (i < n - 1) { s += a[i]; continue; }
    if (i === n - 1) { s += a[i]; o[i] = s / n; continue; }
    o[i] = a[i] * k + o[i - 1] * (1 - k);
  }
  return o;
}
export function sma(a, n) {
  const o = new Array(a.length).fill(NaN); let s = 0;
  for (let i = 0; i < a.length; i++) { s += a[i]; if (i >= n) s -= a[i - n]; if (i >= n - 1) o[i] = s / n; }
  return o;
}
export function rsi(c, n = 14) {
  const o = new Array(c.length).fill(NaN); let g = 0, l = 0;
  for (let i = 1; i < c.length; i++) {
    const d = c[i] - c[i - 1], up = Math.max(d, 0), dn = Math.max(-d, 0);
    if (i <= n) { g += up; l += dn; if (i === n) { g /= n; l /= n; o[i] = 100 - 100 / (1 + g / (l || 1e-12)); } continue; }
    g = (g * (n - 1) + up) / n; l = (l * (n - 1) + dn) / n;
    o[i] = 100 - 100 / (1 + g / (l || 1e-12));
  }
  return o;
}
export function atr(h, l, c, n = 14) {
  const tr = h.map((x, i) => i ? Math.max(x - l[i], Math.abs(x - c[i - 1]), Math.abs(l[i] - c[i - 1])) : x - l[i]);
  const o = new Array(c.length).fill(NaN); let s = 0;
  for (let i = 0; i < c.length; i++) {
    if (i < n) { s += tr[i]; if (i === n - 1) o[i] = s / n; continue; }
    o[i] = (o[i - 1] * (n - 1) + tr[i]) / n;
  }
  return o;
}
export function adx(h, l, c, n = 14) {
  const len = c.length, o = new Array(len).fill(NaN);
  let trS = 0, pS = 0, mS = 0, dxs = [], adxv = NaN;
  for (let i = 1; i < len; i++) {
    const up = h[i] - h[i - 1], dn = l[i - 1] - l[i];
    const pdm = up > dn && up > 0 ? up : 0, mdm = dn > up && dn > 0 ? dn : 0;
    const tr = Math.max(h[i] - l[i], Math.abs(h[i] - c[i - 1]), Math.abs(l[i] - c[i - 1]));
    if (i <= n) { trS += tr; pS += pdm; mS += mdm; if (i < n) continue; }
    else { trS = trS - trS / n + tr; pS = pS - pS / n + pdm; mS = mS - mS / n + mdm; }
    const pdi = 100 * pS / (trS || 1e-12), mdi = 100 * mS / (trS || 1e-12);
    const dx = 100 * Math.abs(pdi - mdi) / ((pdi + mdi) || 1e-12);
    if (isNaN(adxv)) { dxs.push(dx); if (dxs.length === n) adxv = dxs.reduce((a, b) => a + b) / n; }
    else adxv = (adxv * (n - 1) + dx) / n;
    o[i] = adxv;
  }
  return o;
}
export function macd(c) {
  const a = ema(c, 12), b = ema(c, 26), m = a.map((x, i) => x - b[i]);
  const first = m.findIndex(x => !isNaN(x));
  const sig = new Array(c.length).fill(NaN);
  const e = ema(m.slice(first), 9); e.forEach((x, i) => sig[first + i] = x);
  return { line: m, signal: sig, hist: m.map((x, i) => x - sig[i]) };
}
function highest(a, n, i) { let m = -Infinity; for (let j = Math.max(0, i - n + 1); j <= i; j++) m = Math.max(m, a[j]); return m; }

// Szczyty i dołki (fraktale). Potwierdzone dopiero k świec później — bez zaglądania w przyszłość.
export function pivots(h, l, k) {
  const hi = [], lo = [];
  for (let i = k; i < h.length - k; i++) {
    let isH = true, isL = true;
    for (let j = 1; j <= k; j++) {
      if (h[i] <= h[i - j] || h[i] < h[i + j]) isH = false;
      if (l[i] >= l[i - j] || l[i] > l[i + j]) isL = false;
    }
    if (isH) hi.push({ i, p: h[i], conf: i + k });
    if (isL) lo.push({ i, p: l[i], conf: i + k });
  }
  return { hi, lo };
}

// ---------- przygotowanie serii ----------
export function prepare(candles, opt = DEFAULTS) {
  const t = candles.map(x => x[0]), o = candles.map(x => x[1]), h = candles.map(x => x[2]),
    l = candles.map(x => x[3]), c = candles.map(x => x[4]), v = candles.map(x => x[5]);
  const S = { t, o, h, l, c, v,
    e20: ema(c, 20), e50: ema(c, 50), e200: ema(c, 200),
    rsi: rsi(c), atr: atr(h, l, c), adx: adx(h, l, c), macd: macd(c), vAvg: sma(v, 20) };
  S.pv = pivots(h, l, opt.pivot);
  // dla każdej świecy: ostatnie 2 potwierdzone szczyty i dołki
  const n = c.length; S.lastH = new Array(n); S.lastL = new Array(n);
  let ih = 0, il = 0, hs = [], ls = [];
  for (let i = 0; i < n; i++) {
    while (ih < S.pv.hi.length && S.pv.hi[ih].conf <= i) hs.push(S.pv.hi[ih++]);
    while (il < S.pv.lo.length && S.pv.lo[il].conf <= i) ls.push(S.pv.lo[il++]);
    S.lastH[i] = hs.slice(-2); S.lastL[i] = ls.slice(-2);
  }
  return S;
}

// ---------- ocena świecy i ---------- (zwraca wynik 0-100 i powody)
export function scoreAt(S, i) {
  const c = S.c[i], why = [];
  if (i < 210 || isNaN(S.e200[i])) return { score: 0, why: ['za krótka historia'], parts: {} };
  const P = {};
  // 1. Trend długi (EMA200) — 25 pkt
  P.trend = (c > S.e200[i] ? 12 : 0) + (S.e50[i] > S.e200[i] ? 8 : 0) + (S.e200[i] > S.e200[i - 10] ? 5 : 0);
  // 2. Struktura rynku: wyższe szczyty i wyższe dołki — 25 pkt
  const H = S.lastH[i], L = S.lastL[i];
  let st = 0;
  if (H.length === 2 && H[1].p > H[0].p) st += 10;
  if (L.length === 2 && L[1].p > L[0].p) st += 10;
  if (L.length && c > L[L.length - 1].p) st += 5;
  P.structure = st;
  // 3. Momentum: EMA20>EMA50, MACD, RSI w strefie zdrowej — 25 pkt
  const m = S.macd;
  P.momentum = (S.e20[i] > S.e50[i] ? 8 : 0) + (m.hist[i] > 0 ? 5 : 0) + (m.hist[i] > m.hist[i - 1] ? 4 : 0)
    + (S.rsi[i] >= 50 && S.rsi[i] <= 72 ? 8 : S.rsi[i] > 72 ? 2 : 0);
  // 4. Wyzwalacz: wybicie szczytu z wolumenem albo odbicie od EMA20 / strefy Fibonacciego — 25 pkt
  let trig = 0, trigName = '';
  const prevHigh = H.length ? H[H.length - 1].p : Infinity;
  const volOk = S.v[i] > 1.2 * S.vAvg[i];
  if (c > prevHigh && S.c[i - 1] <= prevHigh) { trig = volOk ? 25 : 16; trigName = 'wybicie ponad ostatni szczyt' + (volOk ? ' z dużym wolumenem' : ''); }
  else {
    // pullback: w ostatnich 3 świecach dołek dotknął EMA20 albo strefy Fib 38-62% ostatniego ruchu w górę
    let touched = false;
    if (H.length && L.length) {
      const lo = L[L.length - 1].p, hi = Math.max(prevHigh, highest(S.h, 20, i));
      const f38 = hi - 0.382 * (hi - lo), f62 = hi - 0.618 * (hi - lo);
      for (let j = i - 2; j <= i; j++) if (S.l[j] <= Math.max(S.e20[j], f38) && S.l[j] >= Math.min(f62, S.e50[j]) * 0.98) touched = true;
    }
    if (touched && c > S.h[i - 1] && c > S.e20[i]) { trig = 20; trigName = 'odbicie od wsparcia (EMA20 / Fibonacci 38–62%)'; }
    else if (S.e20[i] > S.e50[i] && S.e20[i - 1] <= S.e50[i - 1]) { trig = 15; trigName = 'przecięcie EMA20 nad EMA50'; }
  }
  P.trigger = trig;
  const score = P.trend + P.structure + P.momentum + P.trigger;
  if (P.trend >= 20) why.push('cena powyżej średniej 200-dniowej, trend długoterminowy wzrostowy');
  else if (c < S.e200[i]) why.push('cena pod średnią 200-dniową, trend długoterminowy spadkowy');
  if (st >= 20) why.push('wyższe szczyty i wyższe dołki');
  else if (H.length === 2 && H[1].p < H[0].p && L.length === 2 && L[1].p < L[0].p) why.push('niższe szczyty i niższe dołki');
  if (S.rsi[i] > 72) why.push(`RSI ${S.rsi[i].toFixed(0)} – rynek przegrzany`);
  if (trigName) why.push(trigName);
  return { score, why, parts: P, trigger: trigName };
}

// ---------- strategia: wejście ----------
export function entrySignal(S, i, opt = DEFAULTS) {
  const r = scoreAt(S, i);
  let ok;
  if (opt.entry === 'donchian') ok = S.c[i] >= highest(S.c, opt.dch || 50, i) && S.c[i] > S.e200[i];
  else ok = r.score >= opt.minScore && (opt.needTrig === false || r.parts.trigger > 0) && S.c[i] > S.e200[i] && S.adx[i] > (opt.adxMin ?? 18);
  if (ok && S.regime && S.regime[i] === false) ok = false;
  if (ok && opt.coinTrend && !(S.e50[i] > S.e200[i] && S.e200[i] > S.e200[i - 20])) ok = false;
  if (ok && opt.rs && S.btc) { const L = opt.rs, b0 = S.btc[i - L], b1 = S.btc[i];
    if (b0 && b1 && S.c[i] / S.c[i - L] < b1 / b0) ok = false; }
  if (ok && opt.volMin && !(S.v[i] > opt.volMin * S.vAvg[i])) ok = false;
  return { ok, ...r };
}

// ---------- strategia: wyjście dla otwartej pozycji ----------
// pos = {entryIdx, entryPrice, peak}
export function exitCheck(S, i, pos, opt = DEFAULTS) {
  const c = S.c[i];
  const peak = Math.max(pos.peak ?? pos.entryPrice, S.h[i]);
  const stop = peak - opt.atrMult * S.atr[i];
  const initStop = pos.entryPrice - (opt.initMult ?? 2.5) * (pos.entryAtr ?? S.atr[i]);
  const L = S.lastL[i];
  const reasons = [];
  let sell = false, warn = false;
  let effStop = Math.max(stop, initStop);
  if (opt.ratchet) { effStop = Math.max(effStop, pos.maxStop ?? -Infinity); pos.maxStop = effStop; } // stop nigdy nie schodzi w dół
  if (c < effStop) { sell = true; reasons.push('dzień zamknął się poniżej stopu kroczącego – trend się skończył'); }
  if (opt.exitEma !== false && c < S.e50[i] && S.e20[i] < S.e50[i]) { sell = true; reasons.push('cena i EMA20 spadły pod EMA50 – trend złamany'); }
  if (opt.exitStruct !== false && L.length && L[L.length - 1].conf > pos.entryIdx && c < L[L.length - 1].p) { sell = true; reasons.push('przebity ostatni wyższy dołek – struktura się łamie'); }
  if (opt.timeDays && i - pos.entryIdx >= opt.timeDays && c <= pos.entryPrice) { sell = true; reasons.push(`od ${i - pos.entryIdx} dni pozycja stoi w miejscu albo traci – lepiej uwolnić pieniądze`); }
  if (opt.exitRegime && S.regime && S.regime[i] === false) { sell = true; reasons.push('Bitcoin wypadł z trendu wzrostowego – cały rynek słabnie'); }
  // UWAGA tylko wtedy, gdy cena jest blisko stopu; RSI i MACD to sama informacja (nie testowane jako sygnał, więc nie zmieniają stanu)
  const notes = [];
  if (!sell) {
    if ((c - effStop) / c < 0.03) { warn = true; reasons.push('cena tuż nad stopem'); }
    if (S.rsi[i] > 78) notes.push(`RSI ${S.rsi[i].toFixed(0)} – rynek mocno rozgrzany, możliwe ostre wahania`);
    if (S.macd.hist[i] < 0 && S.macd.hist[i - 1] >= 0) notes.push('MACD zawraca w dół – momentum słabnie');
  }
  return { sell, warn, stop: effStop, peak, reasons, notes };
}
// Godzina decyzji po zamknięciu dnia pod stopem: 9:00 czasu polskiego (test na danych 4h: najlepiej od 2023)
export const DECISION_HOUR = 9;
export function decisionTime(dayStartUtc) { // dayStartUtc = początek doby UTC, w której zapada decyzja
  const probe = new Date(dayStartUtc + 12 * 3600e3);
  const pl = new Date(probe.toLocaleString('en-US', { timeZone: 'Europe/Warsaw' })), utc = new Date(probe.toLocaleString('en-US', { timeZone: 'UTC' }));
  const off = Math.round((pl - utc) / 3600e3); // 1 zimą, 2 latem
  return dayStartUtc + (DECISION_HOUR - off) * 3600e3;
}
const fmt = x => x >= 100 ? x.toFixed(0) : x >= 1 ? x.toFixed(2) : x.toPrecision(3);

// ---------- backtest ----------
export function backtest(candles, opt = DEFAULTS, from = 0) {
  const S = prepare(candles, opt);
  if (opt.regimeMap) S.regime = S.t.map(t => opt.regimeMap.get(t) ?? true);
  if (opt.btcMap) S.btc = S.t.map(t => opt.btcMap.get(t));
  const n = S.c.length, f = opt.feePct / 100;
  const trades = []; let pos = null, eq = 1, peakEq = 1, maxDD = 0, inMkt = 0;
  for (let i = Math.max(210, from); i < n - 1; i++) {
    if (!pos) {
      const s = entrySignal(S, i, opt);
      if (s.ok) pos = { entryIdx: i + 1, entryPrice: S.o[i + 1], entryAtr: S.atr[i], peak: S.o[i + 1], score: s.score };
    } else {
      inMkt++;
      const x = exitCheck(S, i, pos, opt); pos.peak = x.peak;
      if (x.sell) {
        const px = S.o[i + 1];
        const ret = (px * (1 - f)) / (pos.entryPrice * (1 + f)) - 1;
        trades.push({ in: S.t[pos.entryIdx], out: S.t[i + 1], days: i + 1 - pos.entryIdx, ret, maxUp: pos.peak / pos.entryPrice - 1, score: pos.score });
        eq *= 1 + ret; pos = null;
      }
    }
    const curEq = pos ? eq * (S.c[i] * (1 - f)) / (pos.entryPrice * (1 + f)) : eq;
    peakEq = Math.max(peakEq, curEq); maxDD = Math.min(maxDD, curEq / peakEq - 1);
  }
  if (pos) { const ret = (S.c[n - 1] * (1 - f)) / (pos.entryPrice * (1 + f)) - 1; trades.push({ in: S.t[pos.entryIdx], out: null, days: n - 1 - pos.entryIdx, ret, open: true, score: pos.score }); eq *= 1 + ret; }
  const start = Math.max(210, from);
  const bh = S.c[n - 1] / S.c[start] - 1;
  let bhPeak = 0, bhDD = 0; for (let i = start; i < n; i++) { bhPeak = Math.max(bhPeak, S.c[i]); bhDD = Math.min(bhDD, S.c[i] / bhPeak - 1); }
  const closed = trades.filter(t => !t.open), wins = closed.filter(t => t.ret > 0);
  return {
    trades, total: eq - 1, bh, maxDD, bhDD, exposure: inMkt / (n - start),
    winRate: closed.length ? wins.length / closed.length : 0,
    avgRet: closed.length ? closed.reduce((a, t) => a + t.ret, 0) / closed.length : 0,
    avgWin: wins.length ? wins.reduce((a, t) => a + t.ret, 0) / wins.length : 0,
    avgLoss: closed.length - wins.length ? closed.filter(t => t.ret <= 0).reduce((a, t) => a + t.ret, 0) / (closed.length - wins.length) : 0,
    avgDays: closed.length ? closed.reduce((a, t) => a + t.days, 0) / closed.length : 0,
    medDaysWin: median(wins.map(t => t.days)),
    years: (n - start) / 365,
  };
}
export function median(a) { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; }

// ---------- analiza bieżąca dla aplikacji ----------
// candles: dzienne świece (ostatnia może być niezamknięta — sygnały liczymy na ostatniej ZAMKNIĘTEJ)
// reg: wynik btcRegime; pos: {date(ms), price} jeśli kupione
export function analyze(candles, reg, pos, opt = DEFAULTS) {
  const live = candles[candles.length - 1];
  const closedC = live[0] + 864e5 > Date.now() ? candles.slice(0, -1) : candles;
  const o = { ...opt, regimeMap: reg?.map, btcMap: reg?.close };
  const S = prepare(closedC, o);
  if (o.regimeMap) S.regime = S.t.map(t => o.regimeMap.get(t) ?? true);
  const i = S.c.length - 1, price = live[4];
  const bt = backtest(closedC, o);
  const sc = scoreAt(S, i);
  const hi50 = highest(S.c, o.dch - 1, i); // jutro zamknięcie >= to => KUP
  const res = { price, closePrice: S.c[i], score: sc.score, why: sc.why, parts: sc.parts, bt, S, i, hi50,
    atrPct: S.atr[i] / S.c[i], rsi: S.rsi[i], e200: S.e200[i], e50: S.e50[i], chg30: S.c[i] / S.c[i - 30] - 1, chg7: S.c[i] / S.c[i - 7] - 1 };
  if (pos) {
    // odtwórz pozycję od dnia zakupu; świeca dnia zakupu liczy się tylko zamknięciem (szczyt mógł być przed zakupem)
    const idx = S.t.findIndex(t => t + 864e5 > pos.date); // -1 = kupione dziś (po ostatnim zamknięciu)
    const p = { entryIdx: idx < 0 ? i + 1 : idx, entryPrice: pos.price, entryAtr: S.atr[Math.max((idx < 0 ? i + 1 : idx) - 1, 0)] || S.atr[i], peak: pos.price };
    let x = { sell: false, warn: false, stop: pos.price - o.initMult * p.entryAtr, peak: pos.price, reasons: [], notes: [] };
    if (idx >= 0) for (let j = idx; j <= i; j++) {
      const save = S.h[j]; if (j === idx) S.h[j] = Math.max(S.c[j], pos.price);
      x = exitCheck(S, j, p, o); S.h[j] = save; p.peak = x.peak;
    }
    // Zasady sprawdzone na danych 4-godzinnych 2019–2026:
    // - liczy się zamknięcie dnia (01:00); chwilowy spadek pod stop w ciągu dnia to tylko UWAGA (sprzedaż na nim: wyraźnie gorzej),
    // - sprzedaż rano zamiast o 01:00 wychodzi tak samo dobrze,
    // - jeśli po zamknięciu pod stopem cena wróciła nad stop, lepiej trzymać dalej (lekko lepiej niż sprzedawać).
    const f = o.feePct / 100, below = price < x.stop, lastSell = x.sell;
    const stopBased = lastSell && S.c[i] < x.stop && !x.reasons.some(r => r.includes('stoi w miejscu'));
    let state = below || x.warn ? 'UWAGA' : 'TRZYMAJ', phase = null, decT = null;
    if (lastSell) {
      decT = decisionTime(S.t[i] + 864e5);
      if (Date.now() < decT) { phase = 'noc'; state = 'UWAGA'; }
      else {
        const dp = pos.decision && pos.decision.t === decT ? pos.decision.price : null; // cena o 9:00
        if (!stopBased) { phase = 'decyzja'; state = 'SPRZEDAJ'; }
        else if (dp == null) { phase = 'czekam'; state = below ? 'SPRZEDAJ' : 'UWAGA'; }
        else if (dp < x.stop) { phase = 'decyzja'; state = 'SPRZEDAJ'; }
        else { phase = 'trzymaj'; state = below ? 'UWAGA' : 'TRZYMAJ'; }
      }
    }
    res.pos = { ...x, pl: (price * (1 - f)) / (pos.price * (1 + f)) - 1, plGross: price / pos.price - 1,
      days: Math.floor((Date.now() - pos.date) / 864e5), liveBelowStop: below, phase, decT, closeDay: S.t[i], stopBased, state };
    const godz = `${DECISION_HOUR}:00`;
    if (phase === 'noc') res.pos.reasons = [stopBased ? `dzień zamknął się pod stopem. Decyzja o ${godz} – w nocy nic nie rób` : `${x.reasons.join('; ')}. Sprzedaj po ${godz}`];
    else if (phase === 'trzymaj') res.pos.reasons = [`dzień zamknął się pod stopem, ale o ${godz} cena była z powrotem nad stopem – trzymasz dalej`].concat(below ? ['teraz znów pod stopem – liczy się dzisiejsze zamknięcie (01:00)'] : []);
    else if (phase === 'decyzja' && stopBased) res.pos.reasons = [`dzień zamknął się pod stopem i o ${godz} cena nadal była pod stopem – trend się skończył`];
    else if (!lastSell && below) res.pos.reasons.unshift('cena spadła pod stop – liczy się zamknięcie dnia (01:00). Nie sprzedawaj w panice w trakcie dnia');
    return res;
  }
  const sig = entrySignal(S, i, o);
  const regOk = !S.regime || S.regime[i] !== false;
  const dist = hi50 / S.c[i] - 1; // ile brakuje do wybicia
  // wybicie w trakcie dnia: cena na żywo już nad poziomem KUP (nie trzeba czekać do zamknięcia dnia o 01:00)
  const liveBreak = !sig.ok && regOk && price >= hi50 && price > S.e200[i] && live[0] > S.t[i];
  res.liveKup = liveBreak;
  res.day = liveBreak ? live[0] : S.t[i];
  if (sig.ok || liveBreak) res.state = 'KUP';
  else if (regOk && S.c[i] > S.e200[i] && dist < 0.05) res.state = 'BLISKO';
  else if (!regOk) res.state = 'RYNEK SPADA';
  else if (S.c[i] < S.e200[i]) res.state = 'SŁABA';
  else res.state = 'CZEKAJ';
  if (o.wielka === false && (res.state === 'KUP' || res.state === 'BLISKO')) { res.wybicie = res.state === 'KUP'; res.state = 'OBSERWUJ'; }
  res.trigger = hi50; res.dist = dist; res.regOk = regOk;
  res.stopIfBuy = (liveBreak ? price : S.c[i]) - o.initMult * S.atr[i];
  return res;
}

// Statystyki „wehikułu czasu” z puli transakcji
export function poolStats(trades) {
  const cl = trades.filter(t => !t.open); if (!cl.length) return null;
  const w = cl.filter(t => t.ret > 0), l = cl.filter(t => t.ret <= 0);
  const sum = a => a.reduce((x, t) => x + t.ret, 0);
  return { n: cl.length, win: w.length / cl.length, avg: sum(cl) / cl.length,
    avgWin: w.length ? sum(w) / w.length : 0, avgLoss: l.length ? sum(l) / l.length : 0,
    pf: l.length ? sum(w) / -sum(l) : 99, medDaysWin: median(w.map(t => t.days)), medDaysLoss: median(l.map(t => t.days)),
    bestWin: Math.max(...cl.map(t => t.ret)), p75Win: (() => { const s = w.map(t => t.ret).sort((a, b) => a - b); return s[Math.floor(s.length * .75)] || 0; })() };
}
