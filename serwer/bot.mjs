// Boty na próbę: prawdziwe ceny i transakcje z Revolut X i Kraken Futures, WIRTUALNE pieniądze. Bez kluczy, bez prawdziwych zleceń.
// Osobna usługa (sygnal-bot): nawet gdy padnie, pilnowanie pozycji działa dalej.
import { synchronizuj, przesuniecie } from './zegar.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { Silnik, nowyWariant, podsumuj, dzienPL } from './bot-silnik.mjs';
import { Nagranie } from './nagranie.mjs';
import { Lowca, nowyLowca, zakres } from './bot-lowca.mjs';
import { instrumenty, ceny as cenyKraken, ksiega as ksiegaKraken, OPLATY_KRAKEN, wszystkieKontrakty, tickery, swieceK, tasma } from './kraken.mjs';
import { Oderwania, nowyOder, wartoscOder } from './bot-oder.mjs';
import { Pajeczyna, nowyPajak } from './bot-pajak.mjs';
import { Handel, nowyHandel, wartoscHandel } from './bot-handel.mjs';
import { dolek } from './dolek.mjs';
import { doplyw } from './doplyw.mjs';
import { panika } from './panika.mjs';
import { nowyPanika, zamiarP, krokPanika } from './bot-panika.mjs';
import { COINS } from '../coins.js';
import { nowyBtc, trendBtc, zamiar, krokBtc } from './bot-btc.mjs';
import { Szybki, nowySzybki, nowyTrend, nowyDuet, stawka, duetUstaw, DUZE, M5, kierunek, trendCena, trendUstaw } from './bot-szybki.mjs';

const DANE = process.env.SYGNAL_DANE || './dane';
const { GONIEC_URL, GONIEC_KLUCZ } = process.env;
fs.mkdirSync(DANE, { recursive: true });
const PLIK = path.join(DANE, 'bot.json');
const KAPITAL_PLN = 500, KWOTY = [500, 1000, 2000, 5000, 20000], CO_MS = 4000, GODZ_RAPORTU = 21, TYDZIEN = 7 * 864e5;
const NAZWY = { e10: 'Euro, częściej', e20: 'Euro, ostrożniej', u10: 'Dolar, częściej', u20: 'Dolar, ostrożniej', e10d: 'Euro, duże monety', u10d: 'Dolar, duże monety', e10s: 'Euro, częściej (surowo)', e20s: 'Euro, ostrożniej (surowo)', l5: 'Łowca, ostrożniej', l4: 'Łowca, częściej', s2: 'Szybki łowca, 2 naraz', s1: 'Szybki łowca, całość', tr: 'Trend BTC i ETH', dp: 'Duet, po połowie', dc: 'Duet, na całość', kp: 'Duet Kraken, po połowie', kc: 'Duet Kraken, na całość', bd: 'BTC w dołku', bs: 'BTC na sygnał', ko: 'Łowca Kraken, częściej', kg: 'Łowca Kraken, ostrożniej', pa: 'Panika, 2 dni', px: 'Pajęczyna, po połowie', pz: 'Pajęczyna, na całość', hz: 'Handlarz', h4: 'Handlarz, do 4 godzin' };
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
const SERIA = 6;
if (stan && stan.seria !== SERIA) { try { fs.writeFileSync(path.join(DANE, `bot-seria${stan.seria || 1}.json`), JSON.stringify(stan)); } catch (e) { console.warn('archiwum:', e.message); } stan = null; }
const nowy = !stan;
if (nowy) naStart(null);
while (!stan) {
  try {
    const k = await kursy(), t = Date.now(), boty = {};
    // każda kwota to osobne konto: id bota i kwota po znaku @ (500 zł bez dopisku)
    const dodaj = (grupa, id, waluta, nowyBot) => { for (const z of KWOTY) (boty[grupa] ??= []).push(nowyBot(id + (z === KAPITAL_PLN ? '' : '@' + z), z / k[waluta])); };
    for (const [id, w, p, d] of [['e10', 'EUR', 10], ['e20', 'EUR', 20], ['u10', 'USD', 10], ['u20', 'USD', 20], ['e10d', 'EUR', 10, 1], ['u10d', 'USD', 10, 1]]) dodaj('posrednik', id, w, (i, z) => ({ ...nowyWariant(i, w, p, z, t), ...(d ? { tylko: DUZE } : {}) })); // „duże monety”: małe potrafią spaść 25% w dobę
    for (const [id, p] of [['e10s', 10], ['e20s', 20]]) dodaj('surowy', id, 'EUR', (i, z) => nowyWariant(i, 'EUR', p, z, t));
    for (const [id, K, o] of [['l5', 5, 20e6], ['l4', 4, 5e6]]) dodaj('lowca', id, 'USD', (i, z) => nowyLowca(i, K, o, z, t));
    for (const [id, m] of [['s2', 2], ['s1', 1]]) dodaj('szybki', id, 'USD', (i, z) => nowySzybki(i, m, z, t));
    dodaj('trend', 'tr', 'USD', (i, z) => nowyTrend(i, z, t));
    for (const [id, c] of [['dp', 0.5], ['dc', 1]]) dodaj('duet', id, 'USD', (i, z) => nowyDuet(i, c, z, t));
    for (const [id, c] of [['kp', 0.5], ['kc', 1]]) dodaj('kraken', id, 'USD', (i, z) => nowyDuet(i, c, z, t));
    for (const [id, K] of [['ko', 12], ['kg', 16]]) dodaj('oderw', id, 'USD', (i, z) => nowyOder(i, K, z, t));
    dodaj('panika', 'pa', 'USD', (i, z) => nowyPanika(i, z, t));
    for (const [id, d] of [['bd', true], ['bs', false]]) dodaj('btc', id, 'USD', (i, z) => nowyBtc(i, d, z, t));
    stan = { seria: SERIA, start: t, kurs: k, boty, przerwy: [], tygodnie: [], raport: null };
  } catch (e) { console.warn('start:', opis(e)); naStart(opis(e)); await spij(15000); }
}
// bot dołożony w trakcie: własny start, reszta gra dalej na swoich kontach
const PAJAKI = [['px', 0.5], ['pz', 1]], dolozony = !stan.boty.pajak;
if (dolozony) stan.boty.pajak = PAJAKI.flatMap(([id, c]) => KWOTY.map(z => nowyPajak(id + (z === KAPITAL_PLN ? '' : '@' + z), c, z / stan.kurs.USD, Date.now())));
const HANDLARZE = [['hz', { m: 0.005, ma: 0.002, cap: 0.2, ryz: 0.005 }], ['h4', { m: 0.005, ma: 0.002, cap: 0.2, ryz: 0.005, maksH: 4, spadek: 0.05 }]], dolozonyH = !stan.boty.handel;
if (dolozonyH) stan.boty.handel = HANDLARZE.flatMap(([id, o]) => KWOTY.map(z => nowyHandel(id + (z === KAPITAL_PLN ? '' : '@' + z), o, z / stan.kurs.USD, Date.now())));
const B = stan.boty, widoczne = Object.values(B).flat(), RODZAJ = new Map(Object.entries(B).flatMap(([r, l]) => l.map(v => [v, r]))), baza = v => v.id.split('@')[0], podstawowe = widoczne.filter(v => !v.id.includes('@'));
// zmiana zasady trendu bez zerowania kont: kierunek liczymy od razu jeszcze raz, a otwartym pozycjom dopisujemy cenę wejścia
if (stan.zasada !== 2) { for (const v of [...B.trend, ...B.duet, ...B.kraken]) { v.dzienSygn = 0; for (const [s, p] of Object.entries(v.fut || {})) if (p.ile && p.we == null) { const r = v.ostatnie.findLast(x => x[1] === s && 'WD'.includes(x[2])); p.we = r?.[3] ?? p.cena; p.od = r?.[0] ?? p.t; p.wyn = p.ile * (p.cena - p.we) - Math.abs(p.ile) * p.we * (B.kraken.includes(v) ? 0.0005 : 0.0006); } } stan.zasada = 2; }
// przerwy w pracy (serwer stał) nie liczą się do czasu działania ani do średnich
const przerwa = (a, b) => { if (b - a > 30 * 60e3) { stan.przerwy.push([a, b]); if (stan.przerwy.length > 50) stan.przerwy.shift(); } };
const stal = v => stan.przerwy.reduce((s, [a, b]) => s + Math.max(0, b - Math.max(a, v.start)), 0);
if (!nowy) przerwa(widoczne[0].punkty.at(-1)[0], Date.now()); // punkty są co 10 minut: większa dziura = serwer stał
const nagranie = new Nagranie(DANE);
const silnik = new Silnik(B.posrednik);
// „surowo”: reaguje po 3 sekundach zamiast po 1 i łapie najwyżej 10% transakcji zamiast 30%
const silnikS = new Silnik(B.surowy, { opoznienie: 3000, udzial: 0.1 });
const lowca = new Lowca(silnik, B.lowca), szybki = new Szybki(silnik, [...B.szybki, ...B.duet]);
// Kraken Futures: osobny silnik, bo inna giełda, inne ceny i opłaty
const silnikK = new Silnik([], OPLATY_KRAKEN), szybkiK = new Szybki(silnikK, B.kraken);
const silnikO = { wartosc: wartoscOder };
const silnikOd = v => ({ surowy: silnikS, kraken: silnikK, oderw: silnikO, pajak: silnikO, handel: { wartosc: wartoscHandel } })[RODZAJ.get(v)] || silnik, wartosc = v => silnikOd(v).wartosc(v);
const rzadko = (p, ile) => { const n = Math.ceil(p.length / ile); return n < 2 ? p : p.filter((_, i) => i % n === 0 || i === p.length - 1); };
// koniec n-tego tygodnia pracy (przestoje serwera się nie liczą)
const koniecTygodnia = n => stan.start + n * TYDZIEN + stal(stan);
const dniGry = v => v.dni.filter(x => Math.abs(x.r) > 1e-7); // dni, w których bot nic nie robił, nie liczą się ani na plus, ani na minus
// co bot trzyma teraz: [moneta, K kupione / W na wzrost / D na spadek, cena wejścia, cena teraz, kwota zł, wynik zł, od kiedy, waluta ceny]
const trzyma = (v, k) => [
  ...Object.entries(v.fut || {}).filter(([, p]) => p.ile).map(([s, p]) => [s, p.ile > 0 ? 'W' : 'D', p.we ?? p.cena, p.cena, Math.abs(p.ile) * p.cena * k, (p.wyn || 0) * k, p.od ?? p.t, 'USD']),
  ...(v.otw || []).map(p => [p.m, p.zn > 0 ? 'W' : 'D', p.cena, p.mark ?? p.cena, p.ile * p.cena * k, (p.zn * p.ile * ((p.mark ?? p.cena) - p.cena) - (p.op || 0)) * k, p.t, 'USD']),
  ...Object.entries(v.poz || {}).filter(([, p]) => p.ile > 0).map(([m, p]) => { const c = p.ostCena || p.koszt / p.ile; return [m.split('/')[0], 'K', p.koszt / p.ile, c, p.koszt * k, (p.ile * c - p.koszt) * k, p.od || 0, v.waluta]; }),
].sort((a, b) => b[4] - a[4]);
const zapisz = () => {
  const widok = { start: stan.start, kapital: KAPITAL_PLN, seria: SERIA, czas: ost.czas, blad: ost.blad, zegar: przesuniecie(), kwoty: KWOTY, tydzien: stan.tygodnie.length + 1, podsumowanie: koniecTygodnia(stan.tygodnie.length + 1), kraken: { czas: ostK.czas, blad: ostK.blad }, warianty: widoczne.map(v => {
    const k = stan.kurs[v.waluta], w = wartosc(v), p = podsumuj(v, w), rodzaj = RODZAJ.get(v);
    return { id: v.id, baza: baza(v), nazwa: NAZWY[baza(v)], kapital: Math.round(v.kapital * k), rodzaj, raty: rodzaj === 'btc' ? { w: v.wDolku, n: v.rat, sygnal: v.sygnal } : undefined, tyg: stan.tygodnie.map(x => +(x.zysk[v.id] ?? 0).toFixed(2)), kier: v.fut && Object.entries(v.fut).map(([s, p]) => [s, p.w]), start: v.start, przerwa: stal(v), otwarte: v.otw?.map(p => [p.m, p.zn]), gra: trzyma(v, k).slice(0, 8), graIle: trzyma(v, k).length, czeka: v.han ? handel.ile : v.czesc && v.otw ? pajak.obserwuje || 0 : v.otw ? oder.obserwuje || 0 : v.K ? lowca.czeka(v) : v.miejsca ? Object.keys((rodzaj === 'kraken' ? szybkiK : szybki).poziomy).length : undefined, wartosc: w * k, zysk: p.zysk * k, pct: p.pct, dzis: (w / v.dzien.od - 1), bezNajlepszej: p.bezNajlepszej * k,
      najlepsza: p.najlepsza && [p.najlepsza[0], p.najlepsza[1] * k], najgorsza: p.najgorsza && [p.najgorsza[0], p.najgorsza[1] * k], kupna: v.kupna, sprzedaze: v.sprzedaze, awaryjne: v.awaryjne, obrot: v.obrot * k,
      dolek: v.dolek, wMonetach: p.wMonetach, pauza: !!v.stopDnia, monety: v.prog && !v.id.includes('@') ? Object.entries(v.monety).map(([m, x]) => [m, +(x.wynik * k).toFixed(2), x.n]).sort((a, b) => b[1] - a[1]) : undefined, dniPlus: v.dni.filter(x => x.r > 0).length, dniRazem: dniGry(v).length, punkty: rzadko(v.punkty, v.id.includes('@') ? 100 : 250).map(([t, x]) => [t, +(x * k).toFixed(2)]), ostatnie: v.ostatnie.slice(-12).reverse().map(([t, m, r, c, kw, z]) => [t, m, r, c, kw * k, z * k]) };
  }) };
  fs.writeFileSync(PLIK + '.tmp', JSON.stringify(stan)); fs.renameSync(PLIK + '.tmp', PLIK);
  const W = path.join(DANE, 'bot-widok.json'); fs.writeFileSync(W + '.tmp', JSON.stringify(widok)); fs.renameSync(W + '.tmp', W);
};
const ost = { czas: 0, blad: null, awaria: false }, ostK = { czas: 0, blad: null, od: Date.now(), awaria: false };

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
  const b = Math.floor(Date.now() / M5); if (s5Trwa || s5 === b || Date.now() % M5 < 800 || ![silnik, silnikK].some(x => x.obserwacje['BTC/USD'] >= 25)) return;
  s5Trwa = true;
  try {
    const l = [...DUZE]; let bl = 0;
    await Promise.all(Array.from({ length: 6 }, async () => { for (let s; (s = l.pop());) try { { const sw = (await pobierz(BN + `klines?symbol=${s}USDT&interval=5m&limit=${szybki.brak(s, Date.now())}`)).filter(z => z[6] < Date.now()); szybki.swiece(s, sw); szybkiK.swiece(s, sw); } } catch { bl++; } }));
    if (Math.floor(Date.now() / M5) === b) { szybki.ustaw(usdc, Date.now()); szybkiK.ustaw(usdc, Date.now()); if (bl < 6) s5 = b; }
  } finally { s5Trwa = false; }
}
// raz na dobę (po zamknięciu dnia, 1:00) kierunek BTC i ETH
let stawki = null, stTrwa = 0;
async function stawkiDnia() {
  const d = Math.floor(Date.now() / 864e5); if (stawki?.d === d) return stawki; if (Date.now() - stTrwa < 60e3) return null; stTrwa = Date.now();
  const k = {}, st = {}; for (const s of ['BTC', 'ETH']) { const z = (await pobierz(BN + `klines?symbol=${s}USDT&interval=1d&limit=130`)).filter(x => x[6] < Date.now()); if (z.at(-1)[0] !== (d - 1) * 864e5) return null; const c = z.map(x => +x[4]); k[s] = kierunek(c.slice(-70)); st[s] = stawka(c); if (k[s] == null || st[s] == null) return null; }
  return stawki = { d, k, st };
}
// boty na samym BTC: trend raz na dobę, średnia cena zakupu co kilka godzin (dolek.mjs)
let trB = null, trBT = 0;
async function trendDnia() {
  const d = Math.floor(Date.now() / 864e5); if (trB?.d === d || Date.now() - trBT < 60e3) return trB; trBT = Date.now();
  const z = (await pobierz(BN + 'klines?symbol=BTCUSDT&interval=1d&limit=1000')).filter(x => x[6] < Date.now()); if (z.at(-1)[0] !== (d - 1) * 864e5) return trB;
  return trB = trendBtc(z.map(x => +x[4]), d);
}
const NA_RX = new Set(COINS.map(c => c[0]));
async function botyBtc(pary) {
  const p = pary['BTC/USD']; if (!p || p.duch) return;
  const [tr, d, dop] = await Promise.all([trendDnia(), dolek(), doplyw()]), dane = { t: Date.now(), cena: p.ask, tr, srednia: d?.srednia || 0, dop: dop?.ok };
  let k = null; if (B.btc.some(v => zamiar(v, dane))) k = silnik.ksiega['BTC/USD'] || await ksiegaRx('BTC/USD');
  for (const v of B.btc) krokBtc(silnik, v, dane, k);
  // panika całego rynku: raz na kilka minut sprawdzamy, ile dużych monet leci naraz
  const pan = await panika(NA_RX), t = Date.now(), par = new Set(B.panika.flatMap(v => zamiarP(v, pan, pary, t)?.pary || [])), ks = {};
  for (const x of par) try { ks[x] = await ksiegaRx(x); } catch (e) { console.warn('księga', x, e.message); }
  if (par.size && Object.keys(ks).length < par.size / 2) return; // za mało ksiąg: spróbuje za chwilę
  for (const v of B.panika) krokPanika(silnik, v, pan, pary, Date.now(), ks);
}
async function dobowe(ref) {
  const lista = [...B.trend, ...B.duet], d = Math.floor(Date.now() / 864e5); if (lista.every(v => v.dzienSygn === d)) return; const x = await stawkiDnia(); if (x?.d !== d) return;
  const z = (v, r) => silnik.zapisz(v, r), t = Date.now();
  for (const v of lista) if (v.dzienSygn !== d) { if (v.czesc) duetUstaw(v, x.st, ref, wartosc(v), t, z); else trendUstaw(v, x.k, ref, t, z); v.dzienSygn = d; }
}
const bookTicker = async lista => { const b = Object.fromEntries((await pobierz(BN + 'ticker/bookTicker?symbols=' + encodeURIComponent(JSON.stringify(lista)))).map(x => [x.symbol, (+x.bidPrice + +x.askPrice) / 2])); if (!(b.USDCUSDT > 0.9 && b.EURUSDT > 0.5 && b.BTCUSDT > 0)) throw new Error('brak kursów odniesienia'); return b; };
const wUSD = b => Object.fromEntries(Object.keys(b).filter(s => b[s] > 0).map(s => [s.slice(0, -4), b[s] / b.USDCUSDT]));
// Kraken Futures chodzi własnym rytmem: jego awaria nie zatrzymuje reszty i odwrotnie
let instr = null, instrT = 0;
async function krokKraken() {
  if (!instr || Date.now() - instrT > 12 * 3600e3) { try { instr = await instrumenty(DUZE); instrT = Date.now(); silnikK.loty = Object.fromEntries(Object.entries(instr).map(([k, x]) => [k, x.miejsc])); } catch (e) { if (!instr) throw e; instrT = Date.now() - 11 * 3600e3; } }
  const [{ pary, fund, mark }, bn] = await Promise.all([cenyKraken(instr), bookTicker([...DUZE.map(s => s + 'USDT'), 'EURUSDT', 'USDCUSDT'])]), t = Date.now(), ref = wUSD(bn);
  if (!mark.BTC || !mark.ETH) throw new Error('Kraken: brak ceny BTC albo ETH');
  silnikK.krok({ t, pary, ref, eurusd: bn.EURUSDT / bn.USDCUSDT }, []);
  silnikK.ksiega = {};
  for (const k of [...szybkiK.potrzebne(pary, t)].slice(0, 6)) try { silnikK.ksiega[k] = await ksiegaKraken(k); } catch (e) { console.warn('księga Kraken', k, e.message); }
  for (const v of B.kraken) trendCena(v, mark, t, fund);
  szybkiK.krok(pary, t);
  const d = Math.floor(t / 864e5);
  if (silnikK.obserwacje['BTC/USD'] >= 20 && B.kraken.some(v => v.dzienSygn !== d)) { const x = await stawkiDnia(); if (x?.d === d) {
    const ksiega = {}; for (const s of ['BTC', 'ETH']) ksiega[s] = await ksiegaKraken(s + '/USD');
    for (const v of B.kraken) if (v.dzienSygn !== d) { duetUstaw(v, x.st, mark, wartosc(v), t, (a, b) => silnikK.zapisz(a, b), { prow: OPLATY_KRAKEN.prowizjaRynek, loty: silnikK.loty, ksiega }); v.dzienSygn = d; }
  } }
  piecMinut(bn.USDCUSDT).catch(e => console.warn('szybki:', e.message));
}
// Łowca Kraken: własna pętla, rozliczenie co 5 minut na prawdziwych transakcjach giełdy
let kontr = null, kontrT = 0, naBinance = null;
const oder = new Oderwania(B.oderw, {
  tickery: async () => { const w = await tickery(kontr); for (const m in w) if (!naBinance.has(m)) delete w[m]; return w; }, swieceK, tasma,
  swieceB: async (m, ile, doo) => (await pobierz(BN + `klines?symbol=${m}USDT&interval=5m&limit=${ile}&endTime=${doo - 1}`)).map(x => [x[0], +x[2], +x[3], +x[4]]),
}, stan.oder ??= {}, (v, r) => silnik.zapisz(v, r));
async function petlaOder() {
  for (let bl = 0; ;) {
    const t0 = Date.now();
    try {
      if (!kontr || t0 - kontrT > 6 * 3600e3) { const nowe = await wszystkieKontrakty(), b = new Set((await pobierz(BN + 'ticker/price')).filter(x => x.symbol.endsWith('USDT')).map(x => x.symbol.slice(0, -4))); kontr = nowe; naBinance = b; kontrT = t0; oder.loty = nowe; }
      const w = await oder.krok(Date.now()); if (w?.bl) console.warn('łowca Kraken, błędów:', w.bl, oder.blad); bl = 0;
    } catch (e) { bl++; if (bl % 20 === 1) console.warn('łowca Kraken:', opis(e)); }
    await spij(Math.max(1000, Math.min(120e3, 20e3 * 2 ** Math.min(bl, 3)) - (Date.now() - t0)));
  }
}
// Pajęczyna: osobna pętla, żeby jej kłopoty nie ruszały innych botów
const pajak = new Pajeczyna(B.pajak, { ...oder.z, sekundy: async (m, od, doo) => (await pobierz(BN + `klines?symbol=${m}USDT&interval=1s&startTime=${od}&endTime=${doo - 1}&limit=1000`)).map(x => [x[0], +x[2], +x[3], +x[4]]) }, stan.pajak ??= {}, (v, r) => silnik.zapisz(v, r));
async function petlaPajak() {
  for (let bl = 0; ;) {
    const t0 = Date.now();
    try { if (kontr) { pajak.loty = kontr; const w = await pajak.krok(Date.now()); if (w?.bl) console.warn('pajęczyna, błędów:', w.bl, pajak.blad); } bl = 0; }
    catch (e) { bl++; if (bl % 10 === 1) console.warn('pajęczyna:', opis(e)); }
    await spij(Math.max(1000, Math.min(120e3, 20e3 * 2 ** Math.min(bl, 3)) - (Date.now() - t0)));
  }
}
// Handlarz: własna pętla; ceny bierze z ostatniej migawki, a transakcje z listy z podaną księgą i stroną
let mig = null; const zak = new Set();
const handel = new Handel(B.handel, (v, r) => silnik.zapisz(v, r), async m => {
  const [a, c] = await Promise.all([pobierz(BN + `klines?symbol=${m}USDT&interval=1m&limit=65`), pobierz(BN + `klines?symbol=${m}USDT&interval=5m&limit=75`)]);
  return { min: a.map(x => [x[0] / 60e3, +x[4]]), kw: c.map(x => [x[0] / 60e3, +x[4]]) };
});
async function transakcjeUE() { // od najnowszych, aż dojdziemy do już znanych (najwyżej 6 stron)
  const w = []; let c = '';
  for (let i = 0; i < 6; i++) { const x = await pobierz(RX + 'trades/all?region=EEA&limit=100' + (c && '&cursor=' + encodeURIComponent(c))), l = x.data || []; let stare = 0;
    for (const y of l) { if (zak.has(y.id)) stare++; else { zak.add(y.id); if (y.region === 'EEA') w.push({ id: y.id, t: +y.timestamp, para: y.symbol, cena: +y.price, ile: +y.quantity, kupuje: y.side === 'buy' }); } }
    c = x.metadata?.next_cursor; if (stare || !c || zak.size <= 100 || l.length < 100) break; await spij(600); }
  if (zak.size > 30000) { const l = [...zak].slice(-15000); zak.clear(); l.forEach(x => zak.add(x)); }
  return w;
}
const PLIK_H = path.join(DANE, 'handel-ruch.json'); // ruch z ostatnich 3 godzin, żeby po restarcie serwera nie zaczynać od zera
try { const x = JSON.parse(fs.readFileSync(PLIK_H, 'utf8')), od = Date.now() - 3 * 3600e3; for (const [k, l] of Object.entries(x)) handel.pop[k] = l.filter(y => y[0] > od); } catch {}
async function petlaHandel() {
  let ostT = 0, zapisano = Date.now();
  for (let bl = 0; ;) {
    const t0 = Date.now();
    try { if (mig && mig.t !== ostT) { ostT = mig.t; const m = mig, tr = await transakcjeUE(); const mon = handel.krok(m, tr, t0 - 1500); handel.uzupelnij([...new Set(mon)], m.t).catch(() => {});
      if (t0 - zapisano > 5 * 60e3) { zapisano = t0; fs.writeFileSync(PLIK_H + '.tmp', JSON.stringify(handel.pop)); fs.renameSync(PLIK_H + '.tmp', PLIK_H); } } bl = 0; }
    catch (e) { bl++; if (bl % 20 === 1) console.warn('handlarz:', opis(e)); }
    await spij(Math.max(800, Math.min(60e3, CO_MS * 2 ** Math.min(bl, 4)) - (Date.now() - t0)));
  }
}
async function petlaKraken() {
  for (let bl = 0; ;) {
    const t0 = Date.now();
    try { await krokKraken(); bl = 0; ostK.czas = ostK.od = Date.now(); ostK.blad = null; if (ostK.awaria) { ostK.awaria = false; await wyslij('🤖 Boty na Krakenie znów mają dane i działają.'); } }
    catch (e) { bl++; ostK.blad = opis(e); if (bl % 20 === 1) console.warn('Kraken:', ostK.blad); if (t0 - ostK.od > 3600e3 && !ostK.awaria && !ost.awaria) { ostK.awaria = true; await wyslij('🤖 Boty na Krakenie od godziny nie mają danych. Reszta działa normalnie. Spróbują wrócić same.'); } }
    await spij(Math.max(500, Math.min(60000, CO_MS * 2 ** Math.min(bl, 4)) - (Date.now() - t0)));
  }
}
const ksiegaRx = async k => { const o = (await rx(`order-book/${k.replace('/', '-')}?region=EEA`)).data, l = (x, zn) => x.map(y => [+y.p, +y.q]).filter(y => y[0] > 0 && y[1] > 0).sort((a, b) => zn * (a[0] - b[0])); return { asks: l(o.asks, 1), bids: l(o.bids, -1) }; };
let btcTrwa = false;
async function migawka() {
  if (Date.now() - konf > 12 * 3600e3) { try { await konfiguracja(); } catch (e) { if (!konf) throw e; konf = Date.now() - 11 * 3600e3; } }
  if (++nr % 2 || !ukCache) ukCache = await rx('tickers?region=UK'); // co drugi raz: mniej transferu
  const uk = ukCache, tr = await rx('last-trades?region=EEA');
  // ceny na końcu i razem z Binance, żeby były z tej samej chwili
  const [ue, bn] = await Promise.all([rx('tickers?region=EEA'), bookTicker(symbole)]);
  const t = Date.now(), usdc = bn.USDCUSDT, ref = wUSD(bn), eurusd = bn.EURUSDT / usdc;
  const UK = Object.fromEntries(uk.data.map(x => [x.symbol, [+x.bid, +x.ask]])), pary = {};
  for (const x of ue.data) if (krokCeny[x.symbol] && +x.bid > 0 && +x.ask > 0) pary[x.symbol] = { bid: +x.bid, ask: +x.ask, obrot: +x.quote_volume_24h, krok: krokCeny[x.symbol], uk: UK[x.symbol] || null };
  const trans = tr.data.map(x => ({ id: x.tid, t: Date.parse(x.tdt), para: x.aid + '/' + x.pc, cena: +x.p, ile: +x.q }));
  // transakcje „z przyszłości” = zegar serwera się spóźnia
  if (Math.max(...trans.map(x => x.t)) > Date.now() + 10000) { await synchronizuj(); throw new Error('zły zegar serwera'); }
  mig = { t, pary, ref };
  nagranie.dodaj(t, pary, ref, eurusd, trans);
  silnik.krok({ t, pary, ref, eurusd }, trans); silnikS.krok({ t, pary, ref, eurusd }, trans);
  // gdy łowca kupuje albo wychodzi: sprawdź, ile naprawdę stoi na giełdzie (najwyżej 4 monety naraz, żeby nie zgubić rytmu)
  silnik.ksiega = {};
  for (const k of [...new Set([...szybki.potrzebne(pary, t), ...lowca.potrzebne(pary, t)])].slice(0, 4)) {
    try { silnik.ksiega[k] = await ksiegaRx(k); } catch (e) { console.warn('księga', k, e.message); }
  }
  lowca.krok(pary, t); for (const v of [...B.duet, ...B.trend]) trendCena(v, ref, t); szybki.krok(pary, t); if (!btcTrwa) { btcTrwa = true; botyBtc(pary).catch(e => console.warn('BTC:', e.message)).finally(() => { btcTrwa = false; }); } piecMinut(usdc).catch(e => console.warn('szybki:', e.message)); dobowe(ref).catch(e => console.warn('trend:', e.message)); godzinowe(usdc).catch(e => console.warn('łowca:', e.message));
}

const kurs = v => stan.kurs[v.waluta], kwota = v => +(v.id.split('@')[1] || KAPITAL_PLN), konto = (id, z) => widoczne.find(v => baza(v) === id && kwota(v) === z);
const wynikZl = v => (wartosc(v) - v.kapital) * kurs(v), masz = v => kwota(v) + wynikZl(v);
const lista = f => [...podstawowe].sort((a, b) => wynikZl(b) - wynikZl(a)).map(f).join('\n');
// próba zaliczona: zysk, zysk także bez najlepszej monety i co najmniej 60% dni na plusie
const zalicza = v => { const p = podsumuj(v, wartosc(v)); return p.zysk > 0 && (p.bezNajlepszej > 0 || RODZAJ.get(v) === 'btc') && dniGry(v).length > 0 && v.dni.filter(x => x.r > 0).length >= dniGry(v).length * 0.6; };
async function raporty() {
  const t = Date.now(), d = dzienPL(t), g = +new Date(t).toLocaleString('en-GB', { timeZone: 'Europe/Warsaw', hour: '2-digit', hour12: false });
  for (const v of [...B.posrednik, ...B.surowy]) if (v.alarm) { v.alarm = null; if (!v.id.includes('@')) await wyslij(`🤖 Bot (na niby)\n${NAZWY[v.id]}: strata 5% w jeden dzień. Hamulec zadziałał, dziś już nic nie kupuje.`); }
  if (!silnik.poprz || !silnikK.poprz && t - ostK.od < 600e3) return;
  // podsumowanie po każdym tygodniu; boty grają dalej na tych samych kontach
  if (t >= koniecTygodnia(stan.tygodnie.length + 1)) {
    const nr = stan.tygodnie.length + 1, przed = id => stan.tygodnie.reduce((s, x) => s + (x.zysk[id] || 0), 0);
    stan.tygodnie.push({ t, zysk: Object.fromEntries(widoczne.map(v => [v.id, wynikZl(v) - przed(v.id)])) }); zapisz();
    const w = stan.tygodnie.at(-1).zysk, dobre = podstawowe.filter(zalicza);
    await wyslij(`🤖 Podsumowanie: tydzień ${nr}\nTyle miałbyś teraz na koncie:\n\n${lista(v => { const x = konto(baza(v), 20000); return `*${NAZWY[v.id]}*\nz 500 zł: ${zl(masz(v))} (${nr > 1 ? 'w tym tygodniu ' : ''}${zn(w[v.id])})\nz 20 tys.: ${zl(masz(x))} (${nr > 1 ? 'w tym tygodniu ' : ''}${zn(w[x.id])})`; })}\n\n${dobre.length ? `Warunki spełnia: ${dobre.map(v => NAZWY[v.id]).join('; ')}.` : 'Warunków nie spełnia na razie żaden bot.'}\n(zysk, zysk także bez najlepszej monety i co najmniej 60% dni gry na plusie, liczone od początku na koncie 500 zł)\n\nBoty grają dalej. Następne podsumowanie za tydzień.`);
    stan.raport = d; return;
  }
  if (g < GODZ_RAPORTU || stan.raport === d) return;
  stan.raport = d; const dzien = Math.max(1, Math.ceil((t - stan.start - stal(stan)) / 864e5));
  await wyslij(`🤖 Boty na niby, dzień ${dzien}\nTyle miałbyś teraz, wpłacając 500 zł do jednego bota:\n\n${lista(v => `${NAZWY[v.id]}: ${zl(masz(v))} (dziś ${zn((wartosc(v) - v.dzien.od) * kurs(v))})`)}\n\nInne kwoty są w aplikacji.`);
}

if (nowy) await wyslij(`🤖 Boty wystartowały od zera\nWszystkie i na wszystkich kwotach (500 zł, 1, 2, 5 i 20 tys.) ruszyły w tej samej chwili. Doszedł nowy: „Panika, 2 dni”. Kupuje 10 największych monet, gdy leci cały rynek naraz, i sprzedaje je po 48 godzinach.\nPieniądze są wirtualne, ceny prawdziwe. Wynik przyjdzie codziennie po ${GODZ_RAPORTU}:00, a podsumowanie co tydzień. Boty grają bez końca.`);
if (dolozony && !nowy) await wyslij('🤖 Doszły dwa boty: „Pajęczyna, po połowie” i „Pajęczyna, na całość”\nGdy ktoś jednym dużym zleceniem zepchnie cenę na Krakenie, a na Binance kurs stoi, kupują tanio i sprzedają, gdy cena wróci. Zdarza się to co kilka dni.\nPozostałe boty grają dalej bez zmian. Pieniądze są na niby.');
if (dolozonyH && !nowy) await wyslij('🤖 Doszły dwa boty: „Handlarz” oraz „Handlarz, do 4 godzin”\nNa Revolut X wielu ludzi sprzedaje mniejsze monety za tanio i kupuje za drogo. Handlarz kupuje od pierwszych i sprzedaje drugim, przez całą dobę. W testach wyszło niewiele, więc to próba, a nie pewny zysk.\nPozostałe boty grają dalej bez zmian. Pieniądze są na niby.');
petlaKraken(); petlaOder(); petlaPajak(); petlaHandel();
let nrPunktu = 0, bledy = 0, zapis = 0, punkt = widoczne[0].punkty.at(-1)[0], ok = Date.now();
for (;;) {
  const t0 = Date.now();
  try { await migawka(); bledy = 0; przerwa(ok, Date.now()); ok = ost.czas = Date.now(); ost.blad = null; if (ost.awaria) { ost.awaria = false; await wyslij('🤖 Bot znów ma dane i działa.'); } }
  catch (e) { bledy++; ost.blad = opis(e); if (bledy % 20 === 1) console.warn('migawka:', ost.blad); if (!silnik.poprz) naStart(ost.blad); }
  if (t0 - ok > 3600e3 && !ost.awaria) { ost.awaria = true; await wyslij('🤖 Bot od godziny nie ma danych z giełdy. Czeka i spróbuje sam wrócić.'); }
  if (silnik.poprz && t0 - punkt >= 10 * 60e3) { punkt = t0; nrPunktu++; for (const v of widoczne) { if (nrPunktu % 3 && v.id.includes('@')) continue; v.punkty.push([t0, wartosc(v)]); if (v.punkty.length > 2000) v.punkty = v.punkty.filter((_, i) => i >= 1000 || i % 2 === 0); /* starsza połowa rzadziej, żeby wykres sięgał od startu */ } }
  if (silnik.poprz && t0 - zapis > 30e3) { zapis = t0; try { await raporty(); zapisz(); } catch (e) { console.warn('zapis:', e.message); } }
  await spij(Math.max(500, (bledy ? Math.min(60000, CO_MS * 2 ** Math.min(bledy, 5)) : CO_MS) - (Date.now() - t0)));
}
