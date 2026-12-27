// Bot-pośrednik na próbę: prawdziwe ceny i transakcje z Revolut X, WIRTUALNE 500 zł. Bez kluczy, bez prawdziwych zleceń.
// Osobna usługa (sygnal-bot): nawet gdy padnie, pilnowanie pozycji działa dalej.
import { synchronizuj, przesuniecie } from './zegar.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { Silnik, nowyWariant, podsumuj, dzienPL } from './bot-silnik.mjs';
import { Nagranie } from './nagranie.mjs';
import { Lowca, nowyLowca, zakres } from './bot-lowca.mjs';
import { Szybki, nowySzybki, nowyTrend, nowyDuet, stawka, duetUstaw, DUZE, M5, kierunek, trendCena, trendUstaw } from './bot-szybki.mjs';

const DANE = process.env.SYGNAL_DANE || './dane';
const { GONIEC_URL, GONIEC_KLUCZ } = process.env;
fs.mkdirSync(DANE, { recursive: true });
const PLIK = path.join(DANE, 'bot.json');
const KAPITAL_PLN = 500, CO_MS = 4000, GODZ_RAPORTU = 21, DNI_PROBY = 7, DNI_LOWCY = 30;
const NAZWY = { e10: 'Euro, częściej', e20: 'Euro, ostrożniej', u10: 'Dolar, częściej', u20: 'Dolar, ostrożniej', e10d: 'Euro, duże monety', u10d: 'Dolar, duże monety', l5: 'Łowca, ostrożniej', l4: 'Łowca, częściej', s2: 'Szybki, 2 naraz', s1: 'Szybki, całość', tr: 'BTC i ETH, w obie strony', dp: 'Duet, po połowie', dc: 'Duet, na całość' };
const RX = 'https://revx.revolut.com/api/1.0/public/', BN = 'https://data-api.binance.vision/api/v3/';
const spij = ms => new Promise(r => setTimeout(r, ms));
const pobierz = async u => { const r = await fetch(u, { headers: { 'user-agent': 'sygnal-bot/1.0', accept: 'application/json' }, signal: AbortSignal.timeout(10000) }); if (!r.ok) { const e = new Error(new URL(u).hostname + ' ' + r.status); e.kod = r.status; e.czekaj = +r.headers.get('retry-after') || 0; throw e; } return r.json(); };
const zl = x => (Object.is(x, -0) || Math.abs(x) < 0.005 ? 0 : x).toLocaleString('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace('-', '−') + ' zł';
const zn = x => (x >= 0.005 ? '+' : '') + zl(x);

// Revolut X: zapytania po kolei, co najmniej 1,2 s odstępu (limit to ok. 1 na sekundę); po 429 czeka tyle, ile każe giełda (podaje ms)
let nastepne = 0;
async function rx(sciezka) {
  for (let i = 0; ; i++) {
    const za = nastepne - Date.now(); if (za > 0) await spij(za);
    nastepne = Date.now() + 1200;
    try { return await pobierz(RX + sciezka); }
    catch (e) { if (e.kod !== 429 || i >= 2) throw e; nastepne = Date.now() + Math.min(10000, Math.max(1200, e.czekaj + 300)); }
  }
}

async function wyslij(tekst) {
  if (!GONIEC_URL || !GONIEC_KLUCZ) { console.log('[bez Gońca]', tekst); return; }
  try {
    const r = await fetch(GONIEC_URL.replace(/\/$/, '') + '/wyslij', { method: 'POST', signal: AbortSignal.timeout(15000),
      headers: { authorization: 'Bearer ' + GONIEC_KLUCZ, 'content-type': 'application/json' }, body: JSON.stringify({ tekst }) });
    if (!r.ok) console.warn('Goniec', r.status);
  } catch (e) { console.warn('Goniec błąd', e.message); }
}
async function kursy() {
  try { const t = (await pobierz('https://api.coingecko.com/api/v3/simple/price?ids=usd-coin&vs_currencies=pln,eur'))['usd-coin']; if (t.pln > 1 && t.eur > 0.3) return { USD: t.pln, EUR: t.pln / t.eur }; } catch {}
  const f = (await pobierz('https://api.frankfurter.dev/v1/latest?base=EUR&symbols=PLN,USD')).rates; return { EUR: f.PLN, USD: f.PLN / f.USD };
}

// dopóki bot nie ruszy, aplikacja ma pokazać powód, a nie pusty ekran
const naStart = blad => { try { const W = path.join(DANE, 'bot-widok.json'); fs.writeFileSync(W + '.tmp', JSON.stringify({ brak: true, startuje: true, czas: Date.now(), blad })); fs.renameSync(W + '.tmp', W); } catch (e) { console.warn('widok:', e.message); } };
const opis = e => e.message + (e.cause?.code ? ' (' + e.cause.code + ')' : '');
let stan = null; try { stan = JSON.parse(fs.readFileSync(PLIK, 'utf8')); } catch {}
// nowa seria: wszystkie boty i kwoty startują od zera w tej samej chwili (stary wynik zostaje w pliku)
const SERIA = 2;
if (stan && stan.seria !== SERIA) { try { fs.writeFileSync(path.join(DANE, `bot-seria${stan.seria || 1}.json`), JSON.stringify(stan)); } catch (e) { console.warn('archiwum:', e.message); } stan = null; }
const nowy = !stan;
if (nowy) naStart(null);
while (!stan) {
  try {
    const k = await kursy(), t = Date.now();
    stan = { seria: SERIA, start: t, kurs: k, warianty: [['e10', 'EUR', 10], ['e20', 'EUR', 20], ['u10', 'USD', 10], ['u20', 'USD', 20]].map(([id, w, p]) => nowyWariant(id, w, p, KAPITAL_PLN / k[w], t)), raport: null, werdykt: false };
  } catch (e) { console.warn('start:', opis(e)); naStart(opis(e)); await spij(15000); }
}
// pośrednik na większych kwotach: osobne symulacje, bo giełda może nie przyjąć tak dużych zleceń.
const KWOTY = [1000, 2000, 5000, 20000];
stan.wieksze ??= []; stan.wieksze2 ??= []; // wieksze2: łowcy, trend i Duet na większych kwotach, każdy z własnym kontem
// od 26.12: „częściej”, ale tylko na 19 dużych monetach (małe potrafią spaść 25% w dobę)
const DOLOZONE = [['e10d', 'EUR'], ['u10d', 'USD']].filter(([id]) => !stan.warianty.some(v => v.id === id));
for (const [id, w] of DOLOZONE) stan.warianty.push({ ...nowyWariant(id, w, 10, KAPITAL_PLN / stan.kurs[w], Date.now()), tylko: DUZE });
// 26.12: łowcy „kupili” po cenach, które giełda pokazała tylko na sekundę i po których nikt nie handlował. Kasujemy te wyniki.
let skasowane = false;
if (!stan.bezDuchow) { stan.bezDuchow = true; for (const v of [...(stan.lowcy || []), ...(stan.szybcy || [])]) { if (v.kupna) skasowane = true; const { K, minObrot, miejsca } = v; for (const x of ['przerwa', 'ostKup']) delete v[x]; Object.assign(v, nowyWariant(v.id, 'USD', 0, v.kapital, v.start)); if (K) Object.assign(v, { K, minObrot }); if (miejsca) v.miejsca = miejsca; } }
// przerwy w pracy (serwer stał) nie liczą się do czasu działania ani do średnich
stan.przerwy ??= [];
const przerwa = (a, b) => { if (b - a > 30 * 60e3) { stan.przerwy.push([a, b]); if (stan.przerwy.length > 50) stan.przerwy.shift(); } };
const stal = v => stan.przerwy.reduce((s, [a, b]) => s + Math.max(0, b - Math.max(a, v.start)), 0);
if (!nowy) { // punkty są co 10 minut: większa dziura = serwer stał (pierwszy odstęp pomijamy, bo stare punkty są przycinane)
  const p = [...stan.warianty[0].punkty.map(x => x[0]), Date.now()];
  for (let i = p.length > 1900 ? 2 : 1; i < p.length; i++) if (!stan.przerwy.some(([a, b]) => a < p[i] && b > p[i - 1])) przerwa(p[i - 1], p[i]);
}
const nagranie = new Nagranie(DANE);
const silnik = new Silnik([...stan.warianty]);
for (const v of stan.warianty) for (const z of KWOTY) { const id = v.id + '@' + z; if (!stan.wieksze.some(x => x.id === id)) stan.wieksze.push(nowyWariant(id, v.waluta, v.prog, z / stan.kurs[v.waluta], v.start)); const y = stan.wieksze.find(x => x.id === id); if (v.tylko) y.tylko = v.tylko; }
silnik.w.push(...stan.wieksze);
const rzadko = (p, ile) => { const n = Math.ceil(p.length / ile); return n < 2 ? p : p.filter((_, i) => i % n === 0 || i === p.length - 1); };
stan.lowcy ??= [['l5', 5, 20e6], ['l4', 4, 5e6]].map(([id, K, o]) => nowyLowca(id, K, o, KAPITAL_PLN / stan.kurs.USD, stan.start));
const szybcy = stan.szybcy ??= [['s2', 2], ['s1', 1]].map(([id, m]) => nowySzybki(id, m, KAPITAL_PLN / stan.kurs.USD, stan.start)),
  trend = stan.trend ??= nowyTrend('tr', KAPITAL_PLN / stan.kurs.USD, stan.start),
  duety = stan.duety ??= [['dp', 0.5], ['dc', 1]].map(([id, c]) => nowyDuet(id, c, KAPITAL_PLN / stan.kurs.USD, Date.now())),
  wszystkie = [...stan.warianty, ...stan.lowcy, ...szybcy, trend, ...duety];
// większa kwota zaczyna od przeskalowanego stanu bota 500 zł (ten sam start), a dalej gra już sama
function powieksz(v, z) {
  const m = z / KAPITAL_PLN, x = JSON.parse(JSON.stringify(v)); x.id = v.id + '@' + z;
  for (const k of ['kapital', 'gotowka', 'obrot', 'szczyt']) x[k] *= m;
  x.dzien.od *= m; for (const p of Object.values(x.poz)) { p.ile *= m; p.koszt *= m; } for (const p of Object.values(x.fut || {})) p.ile *= m;
  for (const k of Object.values(x.monety)) k.wynik *= m; x.punkty = x.punkty.map(([t, w]) => [t, w * m]).filter((_, i) => i % 3 === 0); x.ostatnie = x.ostatnie.map(([t, k, r, c, kw, zy]) => [t, k, r, c, kw * m, zy * m]); return x;
}
for (const v of [...stan.lowcy, ...szybcy, trend, ...duety]) for (const z of KWOTY) if (!stan.wieksze2.some(x => x.id === v.id + '@' + z)) stan.wieksze2.push(powieksz(v, z));
const zKwotami = l => [...l, ...stan.wieksze2.filter(x => l.some(v => v.id === x.id.split('@')[0]))];
const lowca = new Lowca(silnik, zKwotami(stan.lowcy)), szybki = new Szybki(silnik, zKwotami([...szybcy, ...duety])), trendy = zKwotami([trend]), duetyW = zKwotami(duety), widoczne = [...wszystkie, ...stan.wieksze, ...stan.wieksze2];
const zapisz = () => {
  const widok = { start: stan.start, kapital: KAPITAL_PLN, dniProby: DNI_PROBY, czas: ost.czas, blad: ost.blad, dniLowcy: DNI_LOWCY, zegar: przesuniecie(), kwoty: [KAPITAL_PLN, ...KWOTY], warianty: widoczne.map(v => {
    const k = stan.kurs[v.waluta], w = silnik.wartosc(v), p = podsumuj(v, w);
    return { id: v.id, baza: v.id.split('@')[0], nazwa: NAZWY[v.id.split('@')[0]], kapital: Math.round(v.kapital * k), lowca: !!v.K, rodzaj: v.czesc ? 'duet' : v.fut ? 'trend' : v.miejsca ? 'szybki' : v.K ? 'lowca' : 'posrednik', kier: v.fut && Object.entries(v.fut).map(([s, p]) => [s, p.w]), start: v.start, przerwa: stal(v), czeka: v.K ? lowca.czeka(v) : v.miejsca ? Object.keys(szybki.poziomy).length : undefined, wartosc: w * k, zysk: p.zysk * k, pct: p.pct, dzis: (w / v.dzien.od - 1), bezNajlepszej: p.bezNajlepszej * k,
      najlepsza: p.najlepsza && [p.najlepsza[0], p.najlepsza[1] * k], najgorsza: p.najgorsza && [p.najgorsza[0], p.najgorsza[1] * k], kupna: v.kupna, sprzedaze: v.sprzedaze, awaryjne: v.awaryjne, obrot: v.obrot * k,
      dolek: v.dolek, wMonetach: p.wMonetach, pauza: !!v.stopDnia, monety: v.prog && !v.id.includes('@') ? Object.entries(v.monety).map(([m, x]) => [m, +(x.wynik * k).toFixed(2), x.n]).sort((a, b) => b[1] - a[1]) : undefined, dni: v.dni.slice(-30), punkty: rzadko(v.punkty, v.id.includes('@') ? 100 : 250).map(([t, x]) => [t, +(x * k).toFixed(2)]), ostatnie: v.ostatnie.slice(-12).reverse().map(([t, m, r, c, kw, z]) => [t, m, r, c, kw * k, z * k]) };
  }) };
  fs.writeFileSync(PLIK + '.tmp', JSON.stringify(stan)); fs.renameSync(PLIK + '.tmp', PLIK);
  const W = path.join(DANE, 'bot-widok.json'); fs.writeFileSync(W + '.tmp', JSON.stringify(widok)); fs.renameSync(W + '.tmp', W);
};
const ost = { czas: 0, blad: null, awaria: false };

let krokCeny = {}, symbole = [], konf = 0, ukCache = null, nr = 0;
async function konfiguracja() {
  const d = await rx('configuration/pairs?region=EEA'), p = d.data || d, bn = new Set((await pobierz(BN + 'ticker/price')).map(x => x.symbol));
  const kc = {}, s = new Set(['BTC']);
  for (const [k, x] of Object.entries(p)) { const [b, q] = k.split('/'); if ((q === 'EUR' || q === 'USD') && x.status === 'active' && +x.quote_step > 0 && bn.has(b + 'USDT')) { kc[k] = +x.quote_step; s.add(b); } }
  if (Object.keys(kc).length < 20) throw new Error('mało par');
  krokCeny = kc; symbole = [...new Set([...s].map(x => x + 'USDT').concat('EURUSDT', 'USDCUSDT'))]; konf = Date.now();
}
// raz na godzinę: godzinowe świece z Binance dla łowcy
let swGodz = 0, swTrwa = false;
async function godzinowe(usdc) {
  const g = Math.floor(Date.now() / 3600e3); if (swTrwa || swGodz === g || Date.now() % 3600e3 < 5000 || (silnik.obserwacje['BTC/USD'] || 0) < 25) return;
  swTrwa = true;
  try {
    const lista = Object.keys(krokCeny).filter(k => k.endsWith('/USD') && !/^(USD|EUR|GBP|DAI|PYUSD|RLUSD|FDUSD|TUSD|PAXG|XAUT)/.test(k)).map(k => k.split('/')[0]), dane = {}; let bl = 0;
    const praca = async () => { for (let s; (s = lista.pop());) try { const x = zakres((await pobierz(BN + `klines?symbol=${s}USDT&interval=1h&limit=500`)).filter(z => z[6] < Date.now())); if (x && x.t === (g - 1) * 3600e3) dane[s] = x; } catch { bl++; } };
    await Promise.all(Array.from({ length: 6 }, praca));
    if (Object.keys(dane).length > 20 && Math.floor(Date.now() / 3600e3) === g) { lowca.ustaw(dane, usdc, Date.now()); swGodz = g; }
    if (bl) console.warn('świece godzinowe, błędów:', bl);
  } finally { swTrwa = false; }
}
// co 5 minut: nowe poziomy szybkiego łowcy
let s5 = 0, s5Trwa = false;
async function piecMinut(usdc) {
  const b = Math.floor(Date.now() / M5); if (s5Trwa || s5 === b || Date.now() % M5 < 800 || (silnik.obserwacje['BTC/USD'] || 0) < 25) return;
  s5Trwa = true;
  try {
    const l = [...DUZE]; let bl = 0;
    await Promise.all(Array.from({ length: 6 }, async () => { for (let s; (s = l.pop());) try { szybki.swiece(s, (await pobierz(BN + `klines?symbol=${s}USDT&interval=5m&limit=${szybki.brak(s, Date.now())}`)).filter(z => z[6] < Date.now())); } catch { bl++; } }));
    if (Math.floor(Date.now() / M5) === b) { szybki.ustaw(usdc, Date.now()); if (bl < 6) s5 = b; }
  } finally { s5Trwa = false; }
}
// raz na dobę (po zamknięciu dnia, 1:00) kierunek BTC i ETH
let trTrwa = 0;
async function dobowe(ref) {
  const d = Math.floor(Date.now() / 864e5); if ([...trendy, ...duetyW].every(v => v.dzienSygn === d) || Date.now() - trTrwa < 60e3) return; trTrwa = Date.now();
  const k = {}, st = {}; for (const s of ['BTC', 'ETH']) { const z = (await pobierz(BN + `klines?symbol=${s}USDT&interval=1d&limit=130`)).filter(x => x[6] < Date.now()); if (z.at(-1)[0] !== (d - 1) * 864e5) return; const c = z.map(x => +x[4]); k[s] = kierunek(c.slice(-70)); st[s] = stawka(c); if (k[s] == null || st[s] == null) return; }
  const z = (v, r) => silnik.zapisz(v, r), t = Date.now();
  for (const v of trendy) if (v.dzienSygn !== d) { trendUstaw(v, k, ref, t, z); v.dzienSygn = d; }
  for (const v of duetyW) if (v.dzienSygn !== d) { duetUstaw(v, st, ref, silnik.wartosc(v), t, z); v.dzienSygn = d; }
}
async function migawka() {
  if (Date.now() - konf > 12 * 3600e3) { try { await konfiguracja(); } catch (e) { if (!konf) throw e; konf = Date.now() - 11 * 3600e3; } }
  if (++nr % 2 || !ukCache) ukCache = await rx('tickers?region=UK'); // co drugi raz: mniej transferu
  const uk = ukCache, tr = await rx('last-trades?region=EEA');
  // ceny na końcu i razem z Binance, żeby były z tej samej chwili
  const [ue, bn] = await Promise.all([rx('tickers?region=EEA'), pobierz(BN + 'ticker/bookTicker?symbols=' + encodeURIComponent(JSON.stringify(symbole)))]);
  const t = Date.now(), B = Object.fromEntries(bn.map(x => [x.symbol, (+x.bidPrice + +x.askPrice) / 2])), usdc = B.USDCUSDT, ref = {};
  if (!(usdc > 0.9 && B.EURUSDT > 0.5 && B.BTCUSDT > 0)) throw new Error('brak kursów odniesienia');
  for (const s in B) if (B[s] > 0) ref[s.slice(0, -4)] = B[s] / usdc;
  const UK = Object.fromEntries(uk.data.map(x => [x.symbol, [+x.bid, +x.ask]])), pary = {};
  for (const x of ue.data) if (krokCeny[x.symbol] && +x.bid > 0 && +x.ask > 0) pary[x.symbol] = { bid: +x.bid, ask: +x.ask, obrot: +x.quote_volume_24h, krok: krokCeny[x.symbol], uk: UK[x.symbol] || null };
  const trans = tr.data.map(x => ({ id: x.tid, t: Date.parse(x.tdt), para: x.aid + '/' + x.pc, cena: +x.p, ile: +x.q }));
  // transakcje „z przyszłości” = zegar serwera się spóźnia
  if (Math.max(...trans.map(x => x.t)) > Date.now() + 10000) { await synchronizuj(); throw new Error('zły zegar serwera'); }
  nagranie.dodaj(t, pary, ref, B.EURUSDT / usdc, trans);
  silnik.krok({ t, pary, ref, eurusd: B.EURUSDT / usdc }, trans);
  // gdy łowca kupuje albo wychodzi: sprawdź, ile naprawdę stoi na giełdzie (najwyżej 4 monety naraz, żeby nie zgubić rytmu)
  silnik.ksiega = {};
  for (const k of [...new Set([...szybki.potrzebne(pary, t), ...lowca.potrzebne(pary, t)])].slice(0, 4)) {
    try { const o = (await rx(`order-book/${k.replace('/', '-')}?region=EEA`)).data, l = (x, zn) => x.map(y => [+y.p, +y.q]).filter(y => y[0] > 0 && y[1] > 0).sort((a, b) => zn * (a[0] - b[0])); silnik.ksiega[k] = { asks: l(o.asks, 1), bids: l(o.bids, -1) }; } catch (e) { console.warn('księga', k, e.message); }
  }
  lowca.krok(pary, t); for (const v of [...duetyW, ...trendy]) trendCena(v, ref, t); szybki.krok(pary, t); piecMinut(usdc).catch(e => console.warn('szybki:', e.message)); dobowe(ref).catch(e => console.warn('trend:', e.message)); godzinowe(usdc).catch(e => console.warn('łowca:', e.message));
}

const wiersze = f => wszystkie.map(v => `${NAZWY[v.id]}: ${f(v)}`).join('\n');
const wynikZl = v => podsumuj(v, silnik.wartosc(v)).zysk * stan.kurs[v.waluta];
async function raporty() {
  const t = Date.now(), d = dzienPL(t), g = +new Date(t).toLocaleString('en-GB', { timeZone: 'Europe/Warsaw', hour: '2-digit', hour12: false });
  for (const v of stan.warianty) if (v.alarm) { v.alarm = null; await wyslij(`🤖 Bot (na niby)\n${NAZWY[v.id]}: strata 5% w jeden dzień. Hamulec zadziałał, dziś już nic nie kupuje.`); }
  if (g < GODZ_RAPORTU || stan.raport === d || !silnik.poprz) return;
  stan.raport = d; const dzien = Math.max(1, Math.round((t - stan.start - stal(stan)) / 864e5));
  await wyslij(`🤖 Boty na niby, dzień ${dzien}\n(każdy zaczął z 500 zł; „duże monety” i Duet dołączyły później)\n\n${wiersze(v => `${zn(wynikZl(v))} (${(podsumuj(v, silnik.wartosc(v)).pct * 100).toFixed(1).replace('.', ',')}%) łącznie, dziś ${zn((silnik.wartosc(v) - v.dzien.od) * stan.kurs[v.waluta])}`)}\n\nNa większych kwotach:\n${[...stan.warianty, ...szybcy, ...duety].map(v => `${NAZWY[v.id]}: ` + [...stan.wieksze, ...stan.wieksze2].filter(x => x.id.startsWith(v.id + '@')).map(x => `${+x.id.split('@')[1] / 1000} tys. ${zn(wynikZl(x))}`).join(', ')).join('\n')}`);
  const oceniane = stan.warianty.filter(v => !v.werdykt && t - v.start - stal(v) > DNI_PROBY * 864e5 - 6 * 3600e3);
  if (oceniane.length) {
    for (const v of oceniane) v.werdykt = true;
    const ok = oceniane.filter(v => { const p = podsumuj(v, silnik.wartosc(v)); return p.zysk > 0 && p.bezNajlepszej > 0 && v.dni.filter(x => x.r > 0).length >= v.dni.length * 0.6; });
    await wyslij(ok.length ? `🤖 Koniec tygodnia próby pośrednika\nWarunki spełnił: ${ok.map(v => `${NAZWY[v.id]} (${zn(wynikZl(v))})`).join(', ')}.\nWarunki: zysk, zysk także bez najlepszej monety i większość dni na plusie. Napisz do Claude, zdecydujecie co dalej.`
      : `🤖 Koniec tygodnia próby\nWarunków (zysk, zysk także bez najlepszej monety, większość dni na plusie) nie spełnił żaden z: ${oceniane.map(v => NAZWY[v.id]).join(', ')}. Nie wkładaj w to prawdziwych pieniędzy.`);
  }  if (!stan.werdyktLowcy && t - stan.lowcy[0].start - stal(stan.lowcy[0]) > DNI_LOWCY * 864e5 - 6 * 3600e3) {
    stan.werdyktLowcy = true;
    await wyslij(`🤖 Koniec miesiąca próby łowców, trendu i Duetu\n${[...stan.lowcy, ...szybcy, trend, ...duety].map(v => { const p = podsumuj(v, silnik.wartosc(v)); return `${NAZWY[v.id]}: ${zn(wynikZl(v))}, bez najlepszej monety ${zn(p.bezNajlepszej * stan.kurs.USD)}, kupna: ${v.kupna}`; }).join('\n')}\nNapisz do Claude, ocenicie to razem.`);
  }

}

if (nowy) await wyslij(`🤖 Boty wystartowały od zera\nWszystkie i na wszystkich kwotach (500 zł, 1, 2, 5 i 20 tys.) ruszyły w tej samej chwili, na wirtualnych pieniądzach i prawdziwych cenach. Zysk pracuje dalej. Twoich pieniędzy nie ruszają. Wynik przyjdzie codziennie po ${GODZ_RAPORTU}:00.`);
else if (skasowane) await wyslij('🤖 Poprawka botów\nWyniki łowców wróciły do zera: ich transakcje opierały się na błędnej cenie, którą giełda pokazała tylko na sekundę. Pośrednik i trend liczą dalej bez zmian. Doszły dwa boty handlujące tylko dużymi monetami.');
let nrPunktu = 0, bledy = 0, zapis = 0, punkt = stan.warianty[0].punkty.at(-1)[0], ok = Date.now();
for (;;) {
  const t0 = Date.now();
  try { await migawka(); bledy = 0; przerwa(ok, Date.now()); ok = ost.czas = Date.now(); ost.blad = null; if (ost.awaria) { ost.awaria = false; await wyslij('🤖 Bot znów ma dane i działa.'); } }
  catch (e) { bledy++; ost.blad = opis(e); if (bledy % 20 === 1) console.warn('migawka:', ost.blad); if (!silnik.poprz) naStart(ost.blad); }
  if (t0 - ok > 3600e3 && !ost.awaria) { ost.awaria = true; await wyslij('🤖 Bot od godziny nie ma danych z giełdy. Czeka i spróbuje sam wrócić.'); }
  if (silnik.poprz && t0 - punkt >= 10 * 60e3) { punkt = t0; nrPunktu++; for (const v of widoczne) { if (nrPunktu % 3 && v.id.includes('@')) continue; v.punkty.push([t0, silnik.wartosc(v)]); if (v.punkty.length > 2100) v.punkty.splice(1, v.punkty.length - 2000); } }
  if (silnik.poprz && t0 - zapis > 30e3) { zapis = t0; try { await raporty(); zapisz(); } catch (e) { console.warn('zapis:', e.message); } }
  await spij(Math.max(500, (bledy ? Math.min(60000, CO_MS * 2 ** Math.min(bledy, 5)) : CO_MS) - (Date.now() - t0)));
}
