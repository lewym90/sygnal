// Logika pilnowania: rynek (KUP od razu przy wybiciu, kierunek rynku) i pozycje (Pilnuję / UWAGA / SPRZEDAJ).
// Zwraca listę wiadomości; stan (co już wysłano) trzyma obiekt `state`.
import * as E from '../engine.js';
import { COINS as COINS0 } from '../coins.js';
import { doplyw } from './doplyw.mjs';
import { dolek, RAT, CO_DNI } from './dolek.mjs';
import { trendBtc } from './bot-btc.mjs';
import { panika, PANIKA } from './panika.mjs';
// lista monet odświeżana co tydzień na GitHubie; serwer pobiera ją raz na dobę
let COINS = COINS0, coinsAt = 0;
async function refreshCoins() {
  if (Date.now() - coinsAt < 24 * 3600e3) return; coinsAt = Date.now();
  try { const l = await (await fetch('https://lewym90.github.io/sygnal/coins.json', { cache: 'no-store' })).json(); if (Array.isArray(l) && l.length >= 30) COINS = l; } catch {}
}

const API = 'https://data-api.binance.vision/api/v3';
export const APP = 'https://lewym90.github.io/sygnal/';
const IKONY = { sell: '🚨', warn: '⚠️', ok: '✅', money: '💰', buy: '🟢', up: '📈', down: '📉', market: '🌍' };

const cache = {}; // sym -> {t, d}
async function klines(sym) {
  const c = cache[sym];
  if (c && Date.now() - c.t < 5 * 60e3) return c.d;
  const r = await fetch(`${API}/klines?symbol=${sym}USDT&interval=1d&limit=1000`);
  if (!r.ok) throw new Error(sym + ' ' + r.status);
  const d = (await r.json()).map(x => [x[0], +x[1], +x[2], +x[3], +x[4], +x[7]]);
  cache[sym] = { t: Date.now(), d }; return d;
}
// świeże ceny co minutę: podmienia zamknięcie bieżącej świecy
async function livePrices(syms) {
  let list = [];
  try {
    const r = await fetch(`${API}/ticker/price?symbols=${encodeURIComponent(JSON.stringify(syms.map(s => s + 'USDT')))}`);
    if (r.ok) list = await r.json();
    else for (const s of syms) { try { const q = await fetch(`${API}/ticker/price?symbol=${s}USDT`); if (q.ok) list.push(await q.json()); } catch {} }
  } catch { return; }
  for (const { symbol, price } of list) {
    const d = cache[symbol.replace(/USDT$/, '')]?.d; const last = d?.[d.length - 1]; if (!last) continue;
    const v = +price;
    if (last[0] + 864e5 <= Date.now()) { d.push([last[0] + 864e5, v, v, v, v, 0]); continue; } // nowy dzień: nie nadpisuj zamkniętej świecy
    last[4] = v; last[2] = Math.max(last[2], v); last[3] = Math.min(last[3], v);
  }
}
// cena w chwili decyzji (9:00): otwarcie świecy 1-minutowej
async function priceAt(sym, t) {
  try { const r = await fetch(`${API}/klines?symbol=${sym}USDT&interval=1m&startTime=${t}&limit=1`); const k = (await r.json())[0]; return k ? +k[1] : null; } catch { return null; }
}
let rate = { v: 4, t: 0 };
async function plnRate() {
  if (Date.now() - rate.t < 30 * 60e3) return rate.v;
  try { const v = (await (await fetch('https://api.coingecko.com/api/v3/simple/price?ids=tether&vs_currencies=pln')).json()).tether.pln; if (v > 1) rate = { v, t: Date.now() }; } catch {}
  return rate.v;
}
const closed = d => d[d.length - 1][0] + 864e5 > Date.now() ? d.slice(0, -1) : d;

// positions: [{id, sym, date, priceUsd}], state: obiekt (zapisywany przez wywołującego), full: czy skanować cały rynek
export async function check(positions, state, { full = true } = {}) {
  await refreshCoins();
  const R = await plnRate();
  const pln = v => (v * R).toLocaleString('pl-PL', { maximumSignificantDigits: 5 }) + ' zł';
  const pc = x => (x > 0 ? '+' : '') + (x * 100).toFixed(1).replace('.', ',') + '%';
  const msgs = [], seen = new Set();
  const out = (ik, title, body) => msgs.push(`${IKONY[ik]} *${title}*\n${body}`);
  const send = (key, val, ik, title, body) => { seen.add(key); if (state[key] === val) return; state[key] = val; out(ik, title, body); };

  const btc = await klines('BTC');
  const reg = E.zDoplywem(E.btcRegime(closed(btc)), await doplyw());
  const syms = [...new Set([...(full ? COINS.map(c => c[0]) : []), ...positions.map(p => p.sym), 'BTC'])];
  for (const s of syms) { try { await klines(s); } catch (e) { console.warn(e.message); } }
  await livePrices(syms.filter(s => cache[s]));
  const nameOf = s => (COINS.find(c => c[0] === s) || [s, s])[1];

  // 1. pozycje
  for (const p of positions) {
    try {
      const d = cache[p.sym]?.d; if (!d || d.length < 250) continue;
      const o = { ...E.DEFAULTS, feePct: p.feePct ?? 1.75 }, dk = 'dec:' + p.id;
      let r = E.analyze(d, reg, { date: p.date, price: p.priceUsd, decision: state[dk] }, o);
      if (r.pos.phase === 'czekam') { const dp = await priceAt(p.sym, r.pos.decT); if (dp) { state[dk] = { t: r.pos.decT, price: dp }; r = E.analyze(d, reg, { date: p.date, price: p.priceUsd, decision: state[dk] }, o); } }
      if (state[dk]) seen.add(dk);
      const x = r.pos, k = 'pos:' + p.id, day = new Date(x.closeDay).toISOString().slice(0, 10);
      const prev = state[k];
      if (x.phase === 'noc') send(k, 'NOC:' + day, 'warn', x.stopBased ? `${p.sym}: dzień zamknął się pod stopem` : `${p.sym}: do sprzedaży rano`,
        x.stopBased ? `Nic nie rób w nocy. *O 9:00 napiszę jasno: sprzedać czy trzymać.*\nTeraz ${pln(r.price)}, stop ${pln(x.stop)}, wynik ${pc(x.pl)}.`
          : `${x.reasons.join('; ')}.\nNic nie rób w nocy, o 9:00 przypomnę o sprzedaży.\nTeraz ${pln(r.price)}, wynik ${pc(x.pl)}.`);
      else if (x.phase === 'trzymaj' && !x.liveBelowStop) send(k, 'TRZYMAJ9:' + day, 'ok', `${p.sym}: TRZYMAJ`,
        `O 9:00 cena była z powrotem nad stopem, więc trzymasz dalej.\nTeraz ${pln(r.price)}, stop ${pln(x.stop)}, wynik ${pc(x.pl)}.`);
      else if (x.state === 'SPRZEDAJ') send(k, 'SPRZEDAJ:' + day, 'sell', `SPRZEDAJ ${p.sym} teraz`,
        `Powód: ${x.reasons.join('; ')}.\nTeraz ${pln(r.price)}, wynik *${pc(x.pl)}* po opłatach.\nPo sprzedaży kliknij „Sprzedałem” w aplikacji.`);
      else if (x.state === 'UWAGA') {
        send(k, x.liveBelowStop ? 'UWAGA-stop' : 'UWAGA', 'warn', `UWAGA ${p.sym}`, `${x.reasons.join('; ')}.\nTeraz ${pln(r.price)}, wynik ${pc(x.pl)}, stop ${pln(x.stop)} (${pc(x.stop / r.price - 1)}).\nOd teraz piszę częściej.`);
        const uk = 'upd:' + p.id; seen.add(uk);
        const u = state[uk] || (state[uk] = { price: r.price, t: Date.now() });
        const move = r.price / u.price - 1;
        if (Math.abs(move) >= 0.02 && Date.now() - u.t > 30 * 60e3) {
          out(move > 0 ? 'up' : 'down', `${p.sym} ${pc(move)}`, `Teraz ${pln(r.price)}, wynik ${pc(x.pl)}. Do stopu ${pln(x.stop)} zostało ${pc(r.price / x.stop - 1)}.`);
          state[uk] = { price: r.price, t: Date.now() };
        }
        if (r.price / x.stop - 1 < 0.015 && !x.liveBelowStop) send('near:' + p.id, '1', 'warn', `${p.sym} tuż nad stopem`, `Cena ${pln(r.price)}, stop ${pln(x.stop)}. Liczy się zamknięcie dnia o 01:00.`);
      } else {
        if (prev?.startsWith('TRZYMAJ9')) { state[k] = 'TRZYMAJ'; seen.add(k); } else
        send(k, 'TRZYMAJ', 'ok', prev?.startsWith('UWAGA') ? `${p.sym} wraca do TRZYMAJ` : prev ? `${p.sym}: TRZYMAJ` : `Pilnuję ${nameOf(p.sym)}`,
          `${prev?.startsWith('UWAGA') ? 'Zagrożenie minęło, trend trwa.' : 'Pozycja przyjęta. Sprawdzam ją co minutę i napiszę, gdy coś się zmieni.'}\nTeraz ${pln(r.price)}, wynik ${pc(x.pl)}, stop ${pln(x.stop)}.`);
      }
      if (x.state !== 'UWAGA') delete state['upd:' + p.id];
      if (r.price / x.stop - 1 >= 0.03) delete state['near:' + p.id]; else if (state['near:' + p.id]) seen.add('near:' + p.id);
      const ms = [0.2, 0.5, 1, 2, 3, 5].filter(m => x.plGross >= m).pop();
      if (ms && ms > (+state['ms:' + p.id] || 0)) send('ms:' + p.id, String(ms), 'money', `${p.sym} ${pc(x.plGross)}`, `Zysk przekroczył ${pc(ms)}. Trzymaj dalej.\nStop jest teraz na ${pln(x.stop)}: sprzedaż na nim dałaby wynik ${pc((x.stop / p.priceUsd) * (1 - (p.feePct ?? 1.75) / 100) / (1 + (p.feePct ?? 1.75) / 100) - 1)}.`);
      if (state['ms:' + p.id]) seen.add('ms:' + p.id);
    } catch (e) { console.warn(p.sym, e.message); }
  }
  // 2. rynek: KUP od razu, gdy cena przebije poziom wybicia
  if (full) {
    // test portfela zakładał najwyżej 6 pozycji naraz: przy 6 otwartych nowe KUP nie przychodzą
    if (reg.now && positions.length < 6) for (const [s, name, ranga] of COINS) {
      try {
        if (ranga === null || ranga > E.NAJWIEKSZE) continue; // poza 20 największymi: tylko OBSERWUJ w aplikacji
        if (positions.some(p => p.sym === s)) continue;
        const d = cache[s]?.d; if (!d || d.length < 250) continue;
        const r = E.analyze(d, reg, null), live = d[d.length - 1][4];
        // ta sama moneta najwyżej raz na 10 dni (trend trwa, nie przypominaj codziennie)
        const lastKup = +state['kup:' + s] || 0;
        if (r.state === 'KUP' && r.day - lastKup >= 10 * 864e5) send('kup:' + s, String(r.day), 'buy', `KUP ${s}`, `${name} przebił najwyższy poziom z 50 dni, a cały rynek rośnie. *Kupuj teraz* (cena ${pln(live)}).\nStop startowy: ${pln(r.stopIfBuy)}. Ile kupić, pokaże aplikacja. Masz pozycji: ${positions.length}/6.\nPo zakupie kliknij „Kupiłem” w aplikacji.\nJeśli czytasz to rano, a w aplikacji nadal jest KUP, możesz kupić.`);
      } catch (e) { console.warn(s, e.message); }
    }
    for (const k of Object.keys(state)) if (/^(kup|pre):/.test(k)) seen.add(k);
    // zbliżanie się do odwrócenia: wiadomość, gdy BTC dojdzie na 20%, 10% i 5% od średniej 200-dniowej
    if (!(reg.trend ?? reg.now)) {
      const liveBtc = cache.BTC.d[cache.BTC.d.length - 1][4], gap = reg.e200 / liveBtc - 1;
      const lvl = [0.2, 0.1, 0.05].filter(x => gap <= x).pop();
      if (lvl && (state.gap ?? 1) > lvl) { state.gap = lvl; out('market', `BTC coraz bliżej odwrócenia`, gap > 0
        ? `Do średniej 200-dniowej (${Math.round(reg.e200).toLocaleString('pl-PL')} $) brakuje już tylko ${pc(gap).replace('+', '')}. Cena ${Math.round(liveBtc).toLocaleString('pl-PL')} $.${reg.rising ? '' : ' Potem średnia musi jeszcze zacząć rosnąć.'}`
        : `Bitcoin (${Math.round(liveBtc).toLocaleString('pl-PL')} $) jest już nad średnią 200-dniową. Brakuje tylko, żeby średnia zaczęła rosnąć.`); }
      if (gap > 0.3) delete state.gap;
      seen.add('gap');
    }
    // strefa dołka: BTC tańszy, niż średnio zapłacili za niego wszyscy. Rata raz w tygodniu, póki trend się nie odwróci;
    // potem raty trzymamy do złamania nowego trendu (jak bot „BTC w dołku”)
    const zb = closed(btc), trb = trendBtc(zb.map(x => x[4]), zb.at(-1)[0]), dol = await dolek(), cBtc = cache.BTC.d.at(-1)[4], rata = state.dolek || { n: 0, t: 0 };
    if (rata.n && !rata.sygnal && trb?.kup) state.dolek = { ...rata, sygnal: true };
    else if (rata.n && rata.sygnal && trb?.koniec) {
      delete state.dolek; out('sell', 'SPRZEDAJ raty BTC', `Trend wzrostowy bitcoina się złamał. Jeśli kupowałeś raty w dołku, sprzedaj je teraz (cena ${pln(cBtc)}).`);
    } else if (!rata.sygnal && !(reg.trend ?? reg.now) && dol && cBtc < dol.srednia && cBtc < reg.e200 && rata.n < RAT && Date.now() - rata.t >= CO_DNI * 864e5) {
      state.dolek = { n: rata.n + 1, t: Date.now() };
      out('buy', `BTC w strefie dołka: rata ${rata.n + 1} z ${RAT}`, `Bitcoin kosztuje ${pln(cBtc)}, czyli mniej, niż średnio zapłacili za niego wszyscy (${pln(dol.srednia)}).\nKup za *1/${RAT} kwoty*, którą przeznaczasz na BTC. Następna rata najwcześniej za tydzień.\nTo nie znaczy, że spadek się skończył: może być jeszcze dużo taniej, dlatego kupuj w ratach i tylko za pieniądze, których długo nie ruszysz.\nRaty nie zapisuj przez „Kupiłem”. Napiszę osobno, kiedy ją sprzedać.`);
    }
    seen.add('dolek');
    // panika całego rynku: kup dziś, sprzedaj pojutrze (niezależnie od trendu)
    const pan = await panika(new Set(COINS.map(c => c[0]))), kiedyPL = t => new Date(t).toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
    if (state.panika && Date.now() >= state.panika.doo && pan) {
      const z = state.panika.monety.filter(([s]) => pan.ceny[s]).map(([s, c]) => pan.ceny[s] / c - 1), sr = z.length ? z.reduce((a, x) => a + x, 0) / z.length : null;
      out('sell', 'SPRZEDAJ monety kupione w panice', `Minęły 2 dni.${sr === null ? '' : ` Te monety są średnio ${pc(sr)} od mojej wiadomości o kupnie.`}\nSprzedaj: ${state.panika.monety.map(([s]) => s).join(', ')}.`); delete state.panika;
    } else if (!state.panika && pan?.jest && pan.monety.length >= 5) {
      const doo = Date.now() + PANIKA.trzymaj; state.panika = { t: Date.now(), doo, monety: pan.monety.map(x => [x.s, x.cena]) };
      out('buy', 'PANIKA: kup dziś, sprzedaj pojutrze', `W ostatnią dobę ${Math.round(pan.udzial * 100)}% dużych monet spadło o ponad 15%. Po takich chwilach rynek zwykle odbija.\n*Kup po równo na Revolut X:* ${pan.monety.map(x => x.s).join(', ')}.\n*Sprzedaj:* ${kiedyPL(doo)}. Napiszę wtedy.\nOd 2023 roku zdarzyło się to 26 razy: średnio +2,9%, 19 razy na plusie, najgorzej −7%. Wcześniej zdarzało się i −15%, więc nie stawiaj wszystkiego.\nW zwykłym Revolucie prowizja zjadłaby cały zysk. Nie zapisuj tego przez „Kupiłem”.`);
    }
    seen.add('panika');
    const first = !('regime' in state);
    send('regime', String(reg.now), 'market', reg.now ? 'Rynek odwrócił się w górę' : reg.trend ? 'Wstrzymuję sygnały KUP' : 'Rynek w trendzie spadkowym',
      reg.now ? 'Bitcoin jest nad rosnącą średnią 200-dniową, a na rynek dopływają dolary. Sygnały KUP są aktywne.' : reg.trend ? 'Trend Bitcoina jest wzrostowy, ale z rynku krypto odpływają dolary (stablecoiny z 30 dni na minusie). Nie otwieraj nowych pozycji, dam znać, gdy się odwróci.' : 'Bitcoin jest pod średnią 200-dniową albo ta średnia spada. Nie otwieraj nowych pozycji, czekam na odwrócenie.');
    if (first) msgs.pop(); // przy pierwszym uruchomieniu bez komunikatu o rynku
  } else for (const k of Object.keys(state)) if (!/^(pos|ms|upd|near):/.test(k)) seen.add(k);
  for (const k of Object.keys(state)) if (!seen.has(k)) delete state[k]; // sprzedane pozycje, stare dni
  return msgs.map(m => m + `\n${APP}`);
}
