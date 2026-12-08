// Codzienne powiadomienia push przez ntfy.sh: nowe sygnały KUP i zmiana stanu rynku (BTC)
import fs from 'fs';
import * as E from '../engine.js';
import { COINS } from '../coins.js';
const { ntfyTopic } = JSON.parse(fs.readFileSync(new URL('../config.json', import.meta.url)));
const kl = async s => (await (await fetch(`https://data-api.binance.vision/api/v3/klines?symbol=${s}USDT&interval=1d&limit=1000`)).json()).map(x => [x[0], +x[1], +x[2], +x[3], +x[4], +x[7]]);
const closed = d => d[d.length - 1][0] + 864e5 > Date.now() ? d.slice(0, -1) : d;
let rate = 4; try { rate = (await (await fetch('https://api.coingecko.com/api/v3/simple/price?ids=tether&vs_currencies=pln')).json()).tether.pln; } catch {}
const pln = v => (v * rate).toLocaleString('pl-PL', { maximumSignificantDigits: 5 }) + ' zł';
const btc = closed(await kl('BTC')), reg = E.btcRegime(btc), prev = E.btcRegime(btc.slice(0, -1));
const msgs = [];
if (reg.now !== prev.now) msgs.push({ title: reg.now ? 'Rynek odwrócił się w górę' : 'Rynek wszedł w trend spadkowy', body: reg.now ? 'Bitcoin wrócił nad rosnącą średnią 200-dniową. Sygnały KUP są znowu aktywne.' : 'Bitcoin spadł pod średnią 200-dniową. Nowych zakupów nie rób, sprawdź swoje pozycje w aplikacji.', prio: 4 });
for (const [s, name] of COINS) {
  try {
    const r = E.analyze(s === 'BTC' ? btc : closed(await kl(s)), reg, null);
    if (r.state === 'KUP') msgs.push({ title: `KUP ${s}`, body: `${name} zamknął dzień na najwyższym poziomie od 50 dni (${pln(r.closePrice)}). Stop startowy: ${pln(r.stopIfBuy)}.`, prio: 4 });
  } catch (e) { console.warn(s, e.message); }
}
console.log(msgs);
for (const m of msgs) await fetch(`https://ntfy.sh/${ntfyTopic}`, { method: 'POST', body: m.body, headers: { Title: m.title.replace(/[^\x20-\x7e]/g, c => ({ 'Ł': 'L', 'ł': 'l', 'ś': 's', 'ż': 'z', 'ź': 'z', 'ą': 'a', 'ę': 'e', 'ó': 'o', 'ć': 'c', 'ń': 'n' }[c] || '')), Priority: String(m.prio), Tags: 'chart_with_upwards_trend', Click: 'https://lewym90.github.io/sygnal/' } });
