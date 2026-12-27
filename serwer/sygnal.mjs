// Serwer Sygnału: przechowuje pozycje z aplikacji i pilnuje ich co minutę, rynek co 5 minut.
// Wiadomości idą na WhatsApp przez Gońca (kanał „sygnal”). Node 24, bez bibliotek.
import { przesuniecie } from './zegar.mjs';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { check } from './monitor.mjs';
import { doplyw } from './doplyw.mjs';
import { dolek } from './dolek.mjs';

const PORT = +process.env.PORT || 18960;
const DANE = process.env.SYGNAL_DANE || './dane';
const { GONIEC_URL, GONIEC_KLUCZ } = process.env;
const ORIGINS = ['https://lewym90.github.io'];
fs.mkdirSync(DANE, { recursive: true });
const plik = n => path.join(DANE, n);
const czytaj = (n, d) => { try { return JSON.parse(fs.readFileSync(plik(n), 'utf8')); } catch { return d; } };
const zapisz = (n, v) => { fs.writeFileSync(plik(n) + '.tmp', JSON.stringify(v, null, 1)); fs.renameSync(plik(n) + '.tmp', plik(n)); };

let pozycje = czytaj('pozycje.json', []);
const stan = czytaj('stan.json', {});
let ostatnio = { czas: 0, blad: null, wyslane: 0 };

async function wyslij(tekst) {
  if (!GONIEC_URL || !GONIEC_KLUCZ) { console.log('[bez Gońca]', tekst); return; }
  try {
    const r = await fetch(GONIEC_URL.replace(/\/$/, '') + '/wyslij', { method: 'POST',
      headers: { authorization: 'Bearer ' + GONIEC_KLUCZ, 'content-type': 'application/json' }, body: JSON.stringify({ tekst }) });
    if (!r.ok) console.warn('Goniec', r.status, await r.text()); else ostatnio.wyslane++;
  } catch (e) { console.warn('Goniec błąd', e.message); }
}

let trwa = false, licznik = 0;
async function sprawdz(full) {
  if (trwa) return; trwa = true;
  try {
    // serwer stał albo był zamrożony: powiedz, że przez ten czas nikt nie pilnował
    const teraz = Date.now(), cisza = teraz - (stan.tetno || teraz); stan.tetno = teraz;
    if (cisza > 30 * 60e3) await wyslij(`⚠️ Serwer miał przerwę\nPrzez ${cisza > 7200e3 ? Math.round(cisza / 3600e3) + ' godz.' : Math.round(cisza / 60e3) + ' min'} nie działał, więc nie pilnowałem pozycji ani sygnałów. Teraz już pilnuję.`);
    const msgs = await check(pozycje, stan, { full });
    zapisz('stan.json', stan);
    for (const m of msgs) await wyslij(m);
    ostatnio = { ...ostatnio, czas: Date.now(), blad: null };
  } catch (e) { ostatnio.blad = e.message; console.warn('sprawdzanie:', e.message); }
  trwa = false;
}
// czy Goniec ma połączenie z WhatsAppem (aplikacja pokazuje pasek, bo sam WhatsApp wtedy o tym nie powie)
let whatsapp = null; // null = jeszcze nie wiadomo
async function sprawdzWhatsApp() {
  if (!GONIEC_URL || !GONIEC_KLUCZ) return;
  let powod = null;
  try { const r = await fetch(GONIEC_URL.replace(/\/$/, '') + '/zdrowie', { signal: AbortSignal.timeout(10000) }); if (!r.ok || !(await r.json()).polaczony) powod = 'rozlaczony'; }
  catch { powod = 'goniec'; }
  const od = powod ? stan.waOd || Date.now() : null;
  if ((stan.waOd || null) !== od) { stan.waOd = od; zapisz('stan.json', stan); }
  whatsapp = { ok: !powod, powod, od };
}
setInterval(sprawdzWhatsApp, 60e3); sprawdzWhatsApp();
// co minutę pozycje, co 5 minut cały rynek
setInterval(() => sprawdz(++licznik % 5 === 0), 60e3);
setTimeout(() => sprawdz(true), 3000);

function poprawne(lista) {
  if (!Array.isArray(lista) || lista.length > 30) return null;
  const out = [];
  for (const p of lista) {
    if (!p || typeof p.id !== 'string' || p.id.length > 30 || !/^[A-Z0-9]{2,12}$/.test(p.sym) || !(p.priceUsd > 0) || !(p.date > 1.5e12 && p.date < Date.now() + 864e5)) return null;
    out.push({ id: p.id, sym: p.sym, date: +p.date, priceUsd: +p.priceUsd, feePct: p.feePct >= 0 && p.feePct <= 5 ? +p.feePct : 1.75 });
  }
  return out;
}
const limity = new Map();
http.createServer((req, res) => {
  const o = req.headers.origin;
  if (ORIGINS.includes(o)) { res.setHeader('access-control-allow-origin', o); res.setHeader('vary', 'origin'); }
  res.setHeader('access-control-allow-methods', 'GET, PUT, OPTIONS'); res.setHeader('access-control-allow-headers', 'content-type, x-sygnal');
  const odp = (k, v) => { res.writeHead(k, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(v)); };
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  const p = new URL(req.url, 'http://x').pathname;
  if (req.method === 'GET' && p === '/doplyw') return doplyw().then(d => odp(200, d || { brak: true }));
  if (req.method === 'GET' && p === '/dolek') return dolek().then(d => odp(200, d || { brak: true }));
  if (req.method === 'GET' && p === '/panika') return odp(200, stan.panika || { brak: true });
  if (req.method === 'GET' && p === '/zdrowie') return odp(200, { ok: true, pozycje: pozycje.length, goniec: !!(GONIEC_URL && GONIEC_KLUCZ), whatsapp, ostatnio, zegar: przesuniecie() });
  if (req.method === 'GET' && p === '/pozycje') return odp(200, pozycje);
  if (req.method === 'GET' && p.startsWith('/nagranie')) { // publiczne ceny z giełdy, do testowania pomysłów
    const kat = path.join(DANE, 'nagrania'), n = p.slice(10);
    try {
      if (!n) return odp(200, fs.readdirSync(kat).map(x => [x, fs.statSync(path.join(kat, x)).size]));
      if (!/^\d{4}-\d\d-\d\d\.gz$/.test(n)) return odp(404, { blad: 'brak' });
      const f = path.join(kat, n), r = fs.statSync(f).size; res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': r }); return fs.createReadStream(f, { end: r - 1 }).pipe(res);
    } catch { return odp(404, { blad: 'brak' }); }
  }
  if (req.method === 'GET' && p === '/bot') return odp(200, czytaj('bot-widok.json', { brak: true }));
  if (req.method === 'PUT' && p === '/pozycje') {
    if (req.headers['x-sygnal'] !== '1') return odp(403, { ok: false });
    const ip = req.headers['x-forwarded-for'] || req.socket.remoteAddress, t = Date.now();
    const l = (limity.get(ip) || []).filter(x => t - x < 60e3); if (l.length >= 20) return odp(429, { ok: false }); l.push(t); limity.set(ip, l);
    let b = ''; req.on('data', c => { b += c; if (b.length > 20000) req.destroy(); });
    req.on('end', () => {
      let lista; try { lista = poprawne(JSON.parse(b)); } catch {}
      if (!lista) return odp(400, { ok: false, blad: 'Złe dane' });
      pozycje = lista; zapisz('pozycje.json', pozycje); odp(200, { ok: true, pozycje: pozycje.length });
      sprawdz(false); // od razu: potwierdzenie „Pilnuję…”
    });
    return;
  }
  odp(404, { ok: false });
}).listen(PORT, '127.0.0.1', () => console.log('Sygnał: port', PORT, GONIEC_KLUCZ ? '(Goniec OK)' : '(bez Gońca)'));
