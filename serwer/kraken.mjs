// Publiczne dane Kraken Futures (kontrakty bezterminowe PF_*): ceny, księga, najmniejsze wielkości. Bez kluczy i bez zleceń.
const API = 'https://futures.kraken.com/derivatives/api/v3/';
export const OPLATY_KRAKEN = { prowizjaLimit: 0.0002, prowizjaRynek: 0.0005 }; // Kraken Pro, najniższy próg obrotu
export const symbolK = s => 'PF_' + (s === 'BTC' ? 'XBT' : s) + 'USD';
const pobierz = async u => { const r = await fetch(API + u, { headers: { accept: 'application/json', 'user-agent': 'sygnal-bot/1.0' }, signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error('Kraken ' + r.status); const d = await r.json(); if (d.result !== 'success') throw new Error('Kraken: ' + (d.error || 'zła odpowiedź')); return d; };
// { 'BTC/USD': { miejsc: 4, tick: 1 } }: do ilu miejsc po przecinku można zaokrąglić wielkość pozycji
export async function instrumenty(monety) {
  const m = new Map((await pobierz('instruments')).instruments.map(x => [x.symbol, x])), w = {};
  for (const s of monety) { const x = m.get(symbolK(s)); if (x?.tradeable && !x.suspended && Number.isInteger(x.contractValueTradePrecision) && x.tickSize > 0) w[s + '/USD'] = { miejsc: x.contractValueTradePrecision, tick: x.tickSize }; }
  if (!w['BTC/USD'] || !w['ETH/USD']) throw new Error('Kraken: brak BTC albo ETH'); return w;
}
// pary jak w silniku; fund = opłata za trzymanie pozycji na wzrost, ułamek na godzinę (ujemna: dostaje ten, kto gra na wzrost)
export async function ceny(instr) {
  const d = await pobierz('tickers?' + Object.keys(instr).map(k => 'symbol=' + symbolK(k.slice(0, -4))).join('&')), m = new Map(d.tickers.map(x => [x.symbol, x])), pary = {}, fund = {}, mark = {};
  if (Math.abs(Date.parse(d.serverTime) - Date.now()) > 15000) throw new Error('Kraken: nieaktualne ceny');
  for (const [k, i] of Object.entries(instr)) { const s = k.slice(0, -4), x = m.get(symbolK(s)); if (!x || x.suspended || x.postOnly || !(x.bid > 0 && x.ask > x.bid)) continue;
    pary[k] = { bid: x.bid, ask: x.ask, obrot: x.volumeQuote || 0, krok: i.tick, uk: null }; fund[s] = Number.isFinite(x.relativeFundingRate) ? x.relativeFundingRate : 0; mark[s] = x.markPrice > 0 ? x.markPrice : (x.bid + x.ask) / 2; }
  return { pary, fund, mark };
}
export async function ksiega(k) {
  const o = (await pobierz('orderbook?symbol=' + symbolK(k.slice(0, -4)))).orderBook, l = (x, z) => x.map(([p, q]) => [+p, +q]).filter(y => y[0] > 0 && y[1] > 0).sort((a, b) => z * (a[0] - b[0])).slice(0, 300);
  const w = { asks: l(o.asks, 1), bids: l(o.bids, -1) }; if (!w.asks.length || !w.bids.length) throw new Error('Kraken: pusta księga'); return w;
}
// --- dla łowcy oderwań: wszystkie kontrakty na kryptowaluty ---
const moneta = s => { const b = s.slice(3, -3); return b === 'XBT' ? 'BTC' : b; };
export async function wszystkieKontrakty() { // moneta -> miejsca po przecinku wielkości
  const w = {}; for (const x of (await pobierz('instruments')).instruments) if (x.symbol.startsWith('PF_') && x.symbol.endsWith('USD') && x.tradeable && !x.tradfi && Number.isInteger(x.contractValueTradePrecision)) w[moneta(x.symbol)] = x.contractValueTradePrecision;
  if (Object.keys(w).length < 50) throw new Error('Kraken: za mało kontraktów'); return w;
}
export async function tickery(ok) { const w = {}; for (const x of (await pobierz('tickers')).tickers) if (x.symbol.startsWith('PF_') && x.symbol.endsWith('USD')) { const m = moneta(x.symbol); if (m in ok && !x.suspended && x.markPrice > 0) w[m] = { obrot: x.volumeQuote || 0, mark: x.markPrice }; } return w; }
const url = async u => { for (let i = 0; ; i++) { try { const r = await fetch(u, { headers: { accept: 'application/json', 'user-agent': 'sygnal-bot/1.0' }, signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error('Kraken ' + r.status); return await r.json(); } catch (e) { if (i >= 2) throw e; await new Promise(z => setTimeout(z, 1500 * (i + 1))); } } };
export const swieceK = async (m, od, doo) => (await url(`https://futures.kraken.com/api/charts/v1/trade/${symbolK(m)}/5m?from=${od / 1000}&to=${doo / 1000 - 1}`)).candles.map(x => ({ t: x.time, h: +x.high, l: +x.low, c: +x.close, v: +x.volume }));
export async function tasma(m, od, doo) { // prawdziwe transakcje: czas w ms, cena, ilość, strona biorącego
  const w = []; let tok = null;
  for (let i = 0; i < 60; i++) {
    const d = await url(`https://futures.kraken.com/api/history/v3/market/${symbolK(m)}/executions?count=1000&sort=asc&since=${Math.floor(od)}&before=${Math.floor(doo)}` + (tok ? '&continuationToken=' + encodeURIComponent(tok) : '')), l = d.elements || [];
    for (const e of l) { const x = e.event?.Execution?.execution; if (x) w.push({ t: x.timestamp, p: +x.price, q: +x.quantity, s: x.takerOrder.direction === 'Buy' ? 1 : -1 }); }
    tok = d.continuationToken; if (!tok || l.length < 1000) break;
  }
  return w.sort((a, b) => a.t - b.t);
}
