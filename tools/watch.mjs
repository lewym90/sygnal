// Pilnowanie na bieżąco (co ~10 min przez GitHub Actions):
// - Twoje pozycje z positions.json: SPRZEDAJ / UWAGA / cena pod stopem
// - wczesne ostrzeżenie: moneta właśnie przebija poziom KUP (potwierdzenie po zamknięciu dnia)
// Wysyła push przez ntfy.sh tylko przy zmianie stanu (pamięć w state.json).
import fs from 'fs';
import * as E from '../engine.js';
import { COINS } from '../coins.js';
const root = new URL('../', import.meta.url);
const read = (f, d) => { try { return JSON.parse(fs.readFileSync(new URL(f, root))); } catch { return d; } };
const { ntfyTopic } = read('config.json', {});
const positions = read('positions.json', []);
const state = read('state.json', {});
const API = 'https://data-api.binance.vision/api/v3';
const kl = async s => (await (await fetch(`${API}/klines?symbol=${s}USDT&interval=1d&limit=1000`)).json()).map(x => [x[0], +x[1], +x[2], +x[3], +x[4], +x[7]]);
let rate = 4; try { rate = (await (await fetch('https://api.coingecko.com/api/v3/simple/price?ids=tether&vs_currencies=pln')).json()).tether.pln; } catch {}
const pln = v => (v * rate).toLocaleString('pl-PL', { maximumSignificantDigits: 5 }) + ' zł';
const pc = x => (x > 0 ? '+' : '') + (x * 100).toFixed(1).replace('.', ',') + '%';
const btc = await kl('BTC');
const reg = E.btcRegime(btc[btc.length - 1][0] + 864e5 > Date.now() ? btc.slice(0, -1) : btc);
const cache = { BTC: btc }; const get = async s => cache[s] ??= await kl(s);
const msgs = [], seen = new Set();
const send = (key, val, title, body, prio = 4, tags = 'bell') => { seen.add(key); if (state[key] === val) return; state[key] = val; msgs.push({ title, body, prio, tags }); };

// 1. pozycje
for (const p of positions) {
  try {
    const r = E.analyze(await get(p.sym), reg, { date: p.date, price: p.priceUsd });
    const x = r.pos, k = 'pos:' + p.id;
    if (x.state === 'SPRZEDAJ') send(k, 'SPRZEDAJ:' + (x.sell ? 'close' : 'live'), `SPRZEDAJ ${p.sym}`,
      `${x.sell ? 'Powód: ' + x.reasons.join('; ') + '.' : 'Cena spadła pod stop ' + pln(x.stop) + '.'} Teraz ${pln(r.price)}, wynik ${pc(x.pl)} po opłatach. Sprzedaj w Revolucie i kliknij „Sprzedałem” w aplikacji.`, 5, 'rotating_light');
    else if (x.state === 'UWAGA') {
      send(k, 'UWAGA', `UWAGA ${p.sym}`, `${x.reasons.join('; ')}. Teraz ${pln(r.price)}, wynik ${pc(x.pl)}, stop ${pln(x.stop)} (${pc(x.stop / r.price - 1)}). Od teraz piszę częściej.`, 4, 'warning');
      // tryb śledzenia: wiadomość przy ruchu ceny o 2% (najczęściej co 30 min) i gdy cena jest tuż nad stopem
      const u = state['upd:' + p.id] || { price: r.price, t: Date.now() }; seen.add('upd:' + p.id);
      const move = r.price / u.price - 1;
      if (Math.abs(move) >= 0.02 && Date.now() - u.t > 30 * 60e3) {
        msgs.push({ title: `${p.sym} ${move > 0 ? '▲' : '▼'} ${pc(move)}`, body: `Teraz ${pln(r.price)}, wynik ${pc(x.pl)}. Do stopu ${pln(x.stop)} zostało ${pc(r.price / x.stop - 1)}.`, prio: 3, tags: move > 0 ? 'arrow_up' : 'arrow_down' });
        state['upd:' + p.id] = { price: r.price, t: Date.now() };
      } else if (!state['upd:' + p.id]) state['upd:' + p.id] = u;
      if (r.price / x.stop - 1 < 0.015) send('near:' + p.id, '1', `${p.sym} tuż nad stopem`, `Cena ${pln(r.price)}, stop ${pln(x.stop)}. Przygotuj się do sprzedaży.`, 5, 'rotating_light');
    }
    else send(k, 'TRZYMAJ', state[k] === 'UWAGA' ? `${p.sym} wraca do TRZYMAJ` : `Pilnuję ${p.sym}`, `${state[k] === 'UWAGA' ? 'Zagrożenie minęło, trend trwa.' : 'Pozycja przyjęta, sprawdzam ją co kilka minut.'} Teraz ${pln(r.price)}, wynik ${pc(x.pl)}, stop ${pln(x.stop)}.`, 2, 'white_check_mark');
    if (x.state !== 'UWAGA') { delete state['upd:' + p.id]; }
    if (r.price / x.stop - 1 >= 0.03) delete state['near:' + p.id];
    // kamienie milowe zysku: +20%, +50%, +100%...
    const ms = [0.2, 0.5, 1, 2].filter(m => x.plGross >= m).pop();
    if (ms) send('ms:' + p.id, String(ms), `${p.sym} ${pc(x.plGross)}`, `Zysk przekroczył ${pc(ms)}. Stop podciągnięty do ${pln(x.stop)}: nie oddasz już większości zysku.`, 3, 'moneybag');
  } catch (e) { console.warn(p.sym, e.message); }
}
// 2. wczesne ostrzeżenie o KUP (cena na żywo nad poziomem wybicia, rynek rośnie)
if (reg.now) for (const [s, name] of COINS) {
  try {
    if (positions.some(p => p.sym === s)) continue;
    const d = await get(s), r = E.analyze(d, reg, null), live = d[d.length - 1][4];
    const day = new Date(d[d.length - 1][0]).toISOString().slice(0, 10);
    if (r.state === 'KUP') send('kup:' + s, day, `KUP ${s}`, `${name}: sygnał potwierdzony na zamknięciu dnia. Cena ${pln(live)}, stop startowy ${pln(r.stopIfBuy)}.`, 4, 'chart_with_upwards_trend');
    else if (r.e200 < live && live >= r.trigger) send('pre:' + s, day, `Możliwy KUP ${s}`, `${name} jest teraz nad poziomem wybicia ${pln(r.trigger)} (cena ${pln(live)}). Jeśli utrzyma się do 01:00, będzie KUP. Możesz kupić wcześniej, z ryzykiem, że wybicie się cofnie.`, 3, 'eyes');
  } catch (e) { console.warn(s, e.message); }
}
// 3. zmiana kierunku rynku
send('regime', String(reg.now), reg.now ? 'Rynek odwrócił się w górę' : 'Rynek w trendzie spadkowym',
  reg.now ? 'Bitcoin wrócił nad rosnącą średnią 200-dniową. Sygnały KUP znowu aktywne.' : 'Bitcoin jest pod średnią 200-dniową. Nie otwieraj nowych pozycji.', 4, 'globe_with_meridians');
for (const k of Object.keys(state)) if (/^(pos|ms|upd|near):/.test(k)) if (!seen.has(k)) delete state[k]; // sprzedane pozycje
const ascii = s => s.replace(/[^\x20-\x7e]/g, c => ({ 'Ł': 'L', 'ł': 'l', 'ś': 's', 'Ś': 'S', 'ż': 'z', 'Ż': 'Z', 'ź': 'z', 'ą': 'a', 'ę': 'e', 'ó': 'o', 'ć': 'c', 'ń': 'n' }[c] || ''));
const first = !fs.existsSync(new URL('state.json', root));
console.log(first ? '(pierwsze uruchomienie: zapamiętuję stan bez wysyłania)' : '', msgs);
const APP = 'https://lewym90.github.io/sygnal/';
const { GONIEC_URL, GONIEC_KLUCZ } = process.env;
async function whatsapp(m) {
  if (!GONIEC_URL || !GONIEC_KLUCZ) return;
  const ikona = { rotating_light: '🚨', warning: '⚠️', white_check_mark: '✅', moneybag: '💰', chart_with_upwards_trend: '🟢', eyes: '👀', arrow_up: '📈', arrow_down: '📉', globe_with_meridians: '🌍' }[m.tags] || '🔔';
  try {
    const r = await fetch(GONIEC_URL.replace(/\/$/, '') + '/wyslij', { method: 'POST', headers: { authorization: 'Bearer ' + GONIEC_KLUCZ, 'content-type': 'application/json' },
      body: JSON.stringify({ tekst: `${ikona} *${m.title}*\n${m.body}\n${APP}` }) });
    console.log('WhatsApp', r.status);
  } catch (e) { console.warn('WhatsApp błąd', e.message); }
}
if (!first) for (const m of msgs) {
  await whatsapp(m);
  try { await fetch(`https://ntfy.sh/${ntfyTopic}`, { method: 'POST', body: m.body, headers: { Title: ascii(m.title), Priority: String(m.prio), Tags: m.tags, Click: APP + '#wallet' } }); } catch {}
}
fs.writeFileSync(new URL('state.json', root), JSON.stringify(state, null, 1));
