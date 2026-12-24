// Generuje stats.json: wyniki backtestu strategii na pełnej historii (uruchamiane co tydzień przez GitHub Actions)
import fs from 'fs';
import * as E from '../engine.js';
import { COINS } from '../coins.js';
const local = process.argv[2]; // opcjonalnie katalog z zapisanymi danymi
const FEE = +(process.argv[3] || process.env.FEE || 1.75), OUT = FEE < 1 ? 'stats-x.json' : 'stats.json';
async function klines(sym) {
  if (local && fs.existsSync(`${local}/${sym}.json`)) return JSON.parse(fs.readFileSync(`${local}/${sym}.json`));
  let out = [], start = 1500000000000;
  for (;;) {
    const r = await fetch(`https://data-api.binance.vision/api/v3/klines?symbol=${sym}USDT&interval=1d&limit=1000&startTime=${start}`);
    const d = await r.json(); if (!Array.isArray(d) || !d.length) break;
    out.push(...d.map(x => [x[0], +x[1], +x[2], +x[3], +x[4], +x[7]])); start = d[d.length - 1][0] + 1;
    if (d.length < 1000) break;
  }
  return out;
}
const btc = await klines('BTC'), reg = E.btcRegime(btc);
const opt = { ...E.DEFAULTS, feePct: FEE, regimeMap: reg.map, btcMap: reg.close };
const coins = {}, all = [];
for (const [sym] of COINS) {
  const d = sym === 'BTC' ? btc : await klines(sym);
  if (d.length < 300) continue;
  const r = E.backtest(d, opt);
  r.trades.forEach(t => all.push(t));
  coins[sym] = { ...E.poolStats(r.trades), total: r.total, bh: r.bh, maxDD: r.maxDD, bhDD: r.bhDD, years: r.years,
    since: d[0][0], trades: r.trades.slice(-12).map(t => ({ in: t.in, out: t.out, ret: +t.ret.toFixed(4), days: t.days, open: !!t.open })) };
}
const byYear = {};
all.filter(t => !t.open).forEach(t => { const y = new Date(t.in).getUTCFullYear(); (byYear[y] ??= []).push(t); });
const out = { generated: Date.now(), settings: { ...E.DEFAULTS, feePct: FEE }, pool: E.poolStats(all),
  oos: E.poolStats(all.filter(t => t.in >= Date.UTC(2023, 0, 1))),
  years: Object.fromEntries(Object.entries(byYear).map(([y, a]) => [y, E.poolStats(a)])), coins };
// wyniki ogólne z uczciwego testu (z monetami, które upadły; ranking na dzień zakupu); z samej dzisiejszej listy byłyby zawyżone
try { const h = JSON.parse(fs.readFileSync(new URL('./test-historyczny.json', import.meta.url)))[String(FEE)]; if (h) Object.assign(out, h); } catch {}
fs.writeFileSync(new URL('../' + OUT, import.meta.url), JSON.stringify(out));
console.log(OUT, Object.keys(coins).length, 'monet,', all.length, 'transakcji');
