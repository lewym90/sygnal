// Co tydzień: lista monet = kryptowaluty z Revolut X, które mają parę USDT na Binance,
// co najmniej 250 dni historii i należą do 63 o największym obrocie z ostatnich 30 dni.
// Test na historii (z monetami, które później upadły): płynne monety zarabiały, mniej płynne traciły.
import fs from 'fs';
const N = 63;
const j = async u => (await fetch(u)).json();
const cur = await j('https://revx.revolut.com/api/1.0/public/configuration/currencies?region=EEA');
const pairs = await j('https://revx.revolut.com/api/1.0/public/configuration/pairs?region=EEA');
const bn = await j('https://data-api.binance.vision/api/v3/exchangeInfo?permissions=SPOT');
const STABLE = new Set(['USDT','USDC','DAI','EURC','PYUSD','FDUSD','TUSD','USDE','RLUSD','EURR','USDG','EURT','USD1','USDS','GUSD','USDP','FRAX','BUSD']);
const usdt = new Set(bn.symbols.filter(s => s.quoteAsset === 'USDT' && s.status === 'TRADING').map(s => s.baseAsset));
let cands = [...new Set(Object.values(pairs).filter(p => p.status === 'active').map(p => p.base))]
  .filter(b => cur[b]?.asset_type === 'crypto' && cur[b]?.status === 'active' && !STABLE.has(b) && usdt.has(b));
cands = cands.filter(b => !(b.startsWith('W') && cands.includes(b.slice(1))));
const rows = [];
for (let i = 0; i < cands.length; i += 10) {
  await Promise.all(cands.slice(i, i + 10).map(async b => {
    try {
      const k = await j(`https://data-api.binance.vision/api/v3/klines?symbol=${b}USDT&interval=1d&limit=1000`);
      if (!Array.isArray(k) || k.length < 250) return;
      const vol = k.slice(-31, -1).reduce((a, x) => a + +x[7], 0) / 30;
      rows.push([b, cur[b].name.replace(/ \(.*\)/, ''), vol]);
    } catch {}
  }));
}
rows.sort((a, b) => b[2] - a[2]);
if (rows.length < 30) { console.error('za mało danych, nie zmieniam listy'); process.exit(1); }
const list = rows.slice(0, N).map(([s, n]) => [s, n]);
if (!list.some(x => x[0] === 'BTC')) list.unshift(['BTC', 'Bitcoin']);
fs.writeFileSync(new URL('../coins.js', import.meta.url), `// Generowane co tydzień przez tools/build-coins.mjs (${new Date().toISOString().slice(0, 10)}).\n// ${N} kryptowalut z Revolut X o największym obrocie (30 dni), z co najmniej 250 dniami historii.\nexport const COINS = [\n${list.map(x => '  ' + JSON.stringify(x)).join(',\n')}\n];\n`);
fs.writeFileSync(new URL('../coins.json', import.meta.url), JSON.stringify(list));
console.log('monet:', list.length, list.map(x => x[0]).join(' '));
