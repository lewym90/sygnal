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
