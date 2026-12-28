// Pajęczyna: gdy ktoś jednym dużym zleceniem zepchnie cenę na Kraken Futures, a kurs na Binance stoi, kupujemy tanio (albo sprzedajemy drogo) i wychodzimy, gdy cena wróci do kursu z Binance.
// Uczciwa cena = Binance sprzed 2 s × zwykła różnica między giełdami (mediana z 2 godzin). Zlecenie staje 3 s po tym, jak cena odejdzie o połowę drogi (2,5%), na poziomie 5% od uczciwej ceny.
// Gdy sam Binance ruszył się w ostatniej minucie o ponad 5%, to nie jest odskok, tylko wiadomość albo krach: nie gramy.
// Test 2023–2026 na zapisie transakcji Krakena, wszystkie kontrakty razem z wycofanymi: tools/badania/pajeczyna.
import { nowyWariant } from './bot-silnik.mjs';
import { dzien } from './bot-szybki.mjs';
import { wartoscOder } from './bot-oder.mjs';
export const M5 = 300e3, PAJ = { x: 0.05, spozn: 2000, czekaj: 3000, okno: 30e3, trzymaj: 3600e3, zakres: 0.05, swiezy: 0.01, minObrot: 5e4, L: 2, maker: 0.0002, taker: 0.0005, poslizg: 0.001 };
export const nowyPajak = (id, czesc, kapital, t) => ({ ...nowyWariant(id, 'USD', 0, kapital, t), czesc, otw: [] });
const e6 = 1e-6;

// sek: [[początek sekundy ms, max, min, zamknięcie]] rosnąco. Zwraca cenę Binance znaną w chwili t (ostatnia zakończona sekunda) i rozrzut z minuty przed t
export function binance(sek) {
  const ost = t => { let a = 0, b = sek.length; while (a < b) { const s = (a + b) >> 1; if (sek[s][0] + 1000 <= t) a = s + 1; else b = s; } return a - 1; };
  return { cena: t => sek[Math.max(0, ost(t))]?.[3], zakres: t => { let h = -Infinity, l = Infinity; for (let i = ost(t); i >= 0 && sek[i][0] >= t - 60e3; i--) { h = Math.max(h, sek[i][1]); l = Math.min(l, sek[i][2]); } return h > 0 ? h / l - 1 : Infinity; } };
}
// tasma: [{ t, p, q, s }] rosnąco; s = strona biorącego. Zwraca { t, cena, ile, op } albo null. chce = kwota zlecenia w dolarach
export function wejsciePaj(tasma, tb, zn, bn, bs, chce) {
  const P = PAJ, kon = tb + M5, U = t => bn.cena(t - P.spozn) * bs, za = (x, u) => zn * (x.p / u - 1) < 0;
  const h = tasma.find(x => x.t >= tb && x.t < kon && za(x, U(x.t) * (1 - zn * P.x / 2))); if (!h) return null;
  const L = x => U(x.t) * (1 - zn * P.x), bierze = x => x.s === -zn && zn * (x.p / L(x) - 1) < -e6;
  const w = tasma.find(x => x.t >= Math.max(tb, h.t + P.czekaj) && x.t < kon && bierze(x) && bn.zakres(x.t - P.spozn) <= P.zakres); if (!w) return null;
  const cena = L(w), usd = tasma.filter(x => x.t >= w.t && x.t < Math.min(kon, w.t + P.okno) && bierze(x)).reduce((a, x) => a + x.q * x.p, 0);
  return { t: w.t, cena, ile: Math.min(chce, usd) / cena, op: P.maker };
}
// czy pozycja zamknęła się do chwili H; tasma i kurs muszą obejmować (p.od, H]. Zwraca { t, zysk, cena } albo null i przesuwa p.od, p.zb
export function wyjsciePaj(p, tasma, bn, H) {
  const P = PAJ, zn = p.zn, kn = p.t + P.trzymaj;
  for (const x of tasma) { if (x.t <= p.od || x.t <= p.t + 1000 || x.t >= kn || x.t > H || x.s !== zn) continue;
    const u = bn.cena(x.t - P.spozn) * p.bs; if (zn * (x.p / u - 1) > e6) { p.zb += x.q; if (p.zb >= p.ile * (1 - 1e-9)) return { t: x.t, cena: u, zysk: p.ile * (zn * (u - p.cena) - u * P.maker) }; } }
  const o = tasma.filter(x => x.t > p.od && x.t < kn && x.t <= H).at(-1); if (o) p.osta = o.p; p.od = Math.max(p.od, H); if (kn > H) return null;
  const c = (p.osta ?? p.mark ?? p.cena) * (1 - zn * P.poslizg); return { t: kn, cena: c, zysk: p.ile * (zn * (c - p.cena) - c * P.taker), czas: true };
}
// świece 5 min jednego kontraktu: k i b = Map(początek świecy -> [max, min, zamknięcie]). Zwraca { bs, zn: [strony do sprawdzenia] } dla świecy tb albo null
export function podejrzana(k, b, tb) {
  const r = []; for (let t = tb - 24 * M5; t < tb; t += M5) if (k.has(t) && b.has(t)) r.push(k.get(t)[2] / b.get(t)[2]);
  const s = k.get(tb), n = b.get(tb), pc = b.get(tb - M5)?.[2]; if (r.length < 8 || !s || !n || !pc) return null;
  r.sort((x, y) => x - y); const m = r.length >> 1, bs = r.length % 2 ? r[m] : (r[m - 1] + r[m]) / 2;
  let o = null; for (let t = tb - M5; t >= tb - 24 * M5 && !o; t -= M5) if (k.has(t) && b.has(t)) o = k.get(t)[2] / (b.get(t)[2] * bs) - 1; if (o === null || Math.abs(o) >= PAJ.swiezy) return null; // kontrakt już wcześniej odjechał od Binance
  const zn = [1, -1].filter(z => z * (1 - (z > 0 ? s[1] : s[0]) / ((z > 0 ? Math.max(n[0], pc) : Math.min(n[1], pc)) * bs)) > PAJ.x); return zn.length ? { bs, zn } : null;
}

export class Pajeczyna {
  // zr: { tickery() -> {m:{obrot,mark}}, swieceB(m, ile, do) -> [[t,h,l,c]], swieceK(m, od, do) -> [{t,h,l,c,v}], tasma(m, od, do), sekundy(m, od, do) -> [[t,h,l,c]] }
  constructor(w, zr, stan, zapisz) { this.w = w; this.z = zr; this.st = stan; this.zapisz = zapisz; this.K = {}; this.B = {}; this.loty = {}; }
  zaokr(m, ile) { const k = this.loty[m]; return k == null ? ile : Math.floor(ile * 10 ** k + e6) / 10 ** k; }
  async pula(lista, ile, f) { const l = [...lista]; let bl = 0; await Promise.all(Array.from({ length: ile }, async () => { for (let x; (x = l.pop()) !== undefined;) try { await f(x); } catch (e) { bl++; this.blad = e.message; } })); return bl; }
  async dane(m, tb) { // świece z ostatnich 2 godzin; po pierwszym razie dociąga tylko brakujące
    const k = this.K[m] ??= new Map(), b = this.B[m] ??= new Map(), od = tb - 24 * M5, ost = b.size ? Math.max(...b.keys()) : 0, p = Math.max(od, ost + M5);
    if (!b.has(tb)) { const [x, y] = await Promise.all([this.z.swieceK(m, p, tb + M5), this.z.swieceB(m, Math.round((tb - p) / M5) + 1, tb + M5)]);
      for (const c of x) if (c.v > 0) k.set(c.t, [c.h, c.l, c.c]); for (const [t, h, l, c] of y) b.set(t, [h, l, c]); }
    for (const q of [k, b]) for (const t of q.keys()) if (t < od) q.delete(t);
    return podejrzana(k, b, tb);
  }
  async swieca(tb) {
    const H = tb + M5, zd = [], T = {}, S = {}, otw = new Map(); for (const v of this.w) for (const p of v.otw) otw.set(p.m, Math.min(otw.get(p.m) ?? Infinity, p.od));
    const bl = await this.pula(new Set([...(this.st.listy?.[tb] || [])]), 6, async m => { const d = await this.dane(m, tb); if (d) zd.push({ m, ...d }); });
    // taśma Krakena i kurs Binance co sekundę: dla podejrzanych świec i otwartych pozycji (po przerwie serwera za cały ten czas)
    const bl2 = await this.pula(new Set([...zd.map(x => x.m), ...otw.keys()]), 3, async m => {
      const od = Math.min(tb, otw.get(m) ?? tb), doo = Math.min(H, Math.max(H, od)), s = []; for (let a = od - 70e3; a < doo; a += 1000e3) s.push(...await this.z.sekundy(m, a, Math.min(doo, a + 1000e3)));
      if (!s.length) throw new Error('Binance: brak kursu ' + m); const t = await this.z.tasma(m, od - 10e3, H + 60e3); S[m] = binance(s); T[m] = t; });
    if (bl2) throw new Error('Pajęczyna: brak danych (' + this.blad + ')');
    for (const v of this.w) {
      const zamknij = doo => { for (const [p, x] of v.otw.filter(p => T[p.m]).map(p => [p, wyjsciePaj(p, T[p.m], S[p.m], doo)]).filter(x => x[1]).sort((a, b) => a[1].t - b[1].t)) {
        v.otw.splice(v.otw.indexOf(p), 1); v.gotowka += x.zysk; const kw = p.ile * x.cena, m = v.monety[p.m] ??= { wynik: 0, n: 0 }; m.wynik += x.zysk; m.n++; v.obrot += kw; if (x.czas) v.awaryjne++; else v.sprzedaze++; this.zapisz(v, [x.t, p.m, 'Z', x.cena, kw, x.zysk - p.op]); } };
      const l = []; for (const { m, bs, zn } of zd) for (const z of zn) { const q = wejsciePaj(T[m], tb, z, S[m], bs, wartoscOder(v) * v.czesc); if (q?.ile > 0) l.push({ m, zn: z, bs, ...q }); }
      for (const q of l.sort((a, b) => a.t - b.t)) {
        zamknij(q.t); const w = wartoscOder(v), zajete = v.otw.filter(p => p.t <= q.t - PAJ.spozn).reduce((a, p) => a + p.ile * p.cena, 0); if (zajete >= PAJ.L * w || v.otw.some(p => p.m === q.m)) continue;
        const ile = this.zaokr(q.m, q.ile); if (!(ile * q.cena > 1)) continue;
        const op = ile * q.cena * q.op; v.gotowka -= op; (v.monety[q.m] ??= { wynik: 0, n: 0 }).wynik -= op; v.monety[q.m].n++; v.kupna++; v.obrot += ile * q.cena;
        v.otw.push({ m: q.m, zn: q.zn, ile, cena: q.cena, bs: q.bs, t: q.t, od: q.t, zb: 0, op }); this.zapisz(v, [q.t, q.m, q.zn > 0 ? 'W' : 'D', q.cena, ile * q.cena, 0]);
      }
      zamknij(H);
    }
    return { zd: zd.length, bl };
  }
  wycen(marki, t) { for (const v of this.w) { for (const p of v.otw) if (marki[p.m]?.mark > 0) p.mark = marki[p.m].mark; dzien(v, wartoscOder(v), t); } }
  async krok(t) {
    const tick = await this.z.tickery(); this.wycen(tick, t); const b = Math.floor(t / M5) * M5, L = this.st.listy ??= {};
    if (!L[b]) L[b] = Object.keys(tick).filter(m => tick[m].obrot >= PAJ.minObrot); for (const k in L) if (+k < b - 12 * M5) delete L[k]; this.obserwuje = L[b].length;
    // świece po kolei: gdy giełda chwilę nie odpowiadała, zaległe rozliczamy później na tych samych transakcjach
    if (t - b < 65e3) return null; let w = null;
    for (let n = Math.max((this.st.bar ?? b - 2 * M5) + M5, b - 12 * M5); n < b; n += M5) { w = await this.swieca(n); this.st.bar = n; }
    return w;
  }
}
