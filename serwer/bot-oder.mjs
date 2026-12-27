// Łowca Kraken: zlecenie czeka daleko od ceny (K × typowy ruch świecy 5 min) po obu stronach rynku, na wszystkich płynnych kontraktach Kraken Futures.
// Gdy cena nagle tam dojdzie, wchodzimy PRZECIW ruchowi i wychodzimy po odbiciu o 80% drogi, najpóźniej po godzinie.
// Rozliczenie: co 5 minut, na prawdziwych transakcjach giełdy (ms, cena, ilość, strona), z 3 s opóźnienia i opłatami.
// Test 2023–2026 na transakcjach Krakena, razem z wycofanymi kontraktami: tools/badania/oderwania.
import { nowyWariant } from './bot-silnik.mjs';
import { dzien } from './bot-szybki.mjs';
export const M5 = 300e3, ODER = { cel: 0.8, trzymaj: 3600e3, opozn: 3000, pol: 0.5, miejsca: 5, minObrot: 5e5, maker: 0.0002, taker: 0.0005, poslizg: 0.0005 };
export const nowyOder = (id, K, kapital, t) => ({ ...nowyWariant(id, 'USD', 0, kapital, t), Kp: K, otw: [] });
const e6 = 1e-6;

// tasma: [{ t, p, q, s }] rosnąco; s = strona biorącego (1 kupuje, -1 sprzedaje). Zwraca { t, cena, ile, op } albo null
export function wejscie(tasma, tb, zn, C0, d, chce) {
  const lv = C0 * (1 - zn * d), kon = tb + M5, O = ODER;
  const h0 = tasma.find(x => x.t >= tb && x.t < kon && zn * (x.p / C0 - 1) < -O.pol * d); if (!h0) return null;
  const akt = h0.t + O.opozn; let przed = null; for (const x of tasma) { if (x.t >= akt) break; przed = x; }
  if (przed && zn * (przed.p / lv - 1) < -e6) { const x = tasma.find(y => y.t >= akt && y.t < kon && y.s === zn); if (x) return { t: x.t, cena: x.p * (1 + zn * O.poslizg), ile: chce / lv, op: O.taker }; }
  const w = tasma.filter(x => x.t >= akt && x.t < kon && x.s === -zn && zn * (x.p / lv - 1) < -e6); if (!w.length) return null;
  const t = w[0].t; return { t, cena: lv, ile: Math.min(chce / lv, w.filter(x => x.t < t + 60e3).reduce((a, x) => a + x.q, 0)), op: O.maker };
}
// czy pozycja p zamknęła się do chwili H; tasma musi obejmować (p.od, H + 60 s). Zwraca { t, zysk } albo null i przesuwa p.od, p.zb
export function wyjscie(p, tasma, H) {
  const O = ODER, zn = p.zn, kn = p.t + O.trzymaj;
  for (const x of tasma) { if (x.t <= p.od || x.t < p.t + 1000 || x.t >= kn || x.t > H) continue;
    if (x.s === zn && zn * (x.p / p.tp - 1) > e6) { p.zb += x.q; if (p.zb >= p.ile) return { t: x.t, zysk: p.ile * (zn * (p.tp - p.cena) - p.tp * O.maker), cena: p.tp }; } }
  p.od = Math.max(p.od, H); if (kn > H) return null;
  const x = tasma.find(y => y.t >= kn - 1 && y.s === -zn) || tasma.at(-1), c = (x?.p ?? p.mark ?? p.cena) * (1 - zn * O.poslizg), a = Math.min(p.zb, p.ile);
  return { t: kn, zysk: a * (zn * (p.tp - p.cena) - p.tp * O.maker) + (p.ile - a) * (zn * (c - p.cena) - c * O.taker), cena: c, czas: true };
}
export const wartoscOder = v => v.otw.reduce((s, p) => s + p.zn * p.ile * ((p.mark ?? p.cena) - p.cena), v.gotowka);

export class Oderwania {
  // zr: { tickery() -> {m:{obrot,mark}}, swieceB(m, limit) -> [[t,h,l,c]], swieceK(m, od, do) -> [{t,h,l,c,v}], tasma(m, od, do) }
  constructor(w, zr, stan, zapisz) { this.w = w; this.z = zr; this.st = stan; this.zapisz = zapisz; this.R = {}; this.loty = {}; }
  zaokr(m, ile) { const k = this.loty[m]; return k == null ? ile : Math.floor(ile * 10 ** k + e6) / 10 ** k; }
  // średni zakres świecy z 288 świec zamkniętych przed chwilą tb
  async zakres(m, tb) {
    const r = this.R[m] ??= new Map(), brak = !r.size || Math.max(...r.keys()) < tb - 280 * M5 ? 300 : Math.min(300, Math.round((tb - Math.max(...r.keys())) / M5) + 2);
    if (!r.has(tb - M5)) for (const [t, h, l, c] of await this.z.swieceB(m, brak, tb)) if (t < tb) r.set(t, (h - l) / c);
    for (const t of r.keys()) if (t < tb - 288 * M5) r.delete(t);
    let s = 0; for (const x of r.values()) s += x; return r.size > 200 && r.has(tb - M5) ? s / r.size : null;
  }
  async pula(lista, ile, f) { const l = [...lista]; let bl = 0; await Promise.all(Array.from({ length: ile }, async () => { for (let x; (x = l.pop()) !== undefined;) try { await f(x); } catch (e) { bl++; this.blad = e.message; } })); return bl; }
  // świeca [tb, tb + 5 min) już się skończyła (najlepiej od ponad minuty): wejścia i wyjścia w tej świecy
  async swieca(tb) {
    const H = tb + M5, zd = [], T = {}, Kmin = Math.min(...this.w.map(v => v.Kp)), lista = this.st.listy?.[tb] || [];
    const bl = await this.pula(lista, 6, async m => {
      const R = await this.zakres(m, tb); if (!R) return;
      const k = await this.z.swieceK(m, tb - 6 * M5, H), b = k.find(x => x.t === tb), C0 = k.filter(x => x.t < tb && x.v > 0).at(-1)?.c; if (!b || !(b.v > 0) || !(C0 > 0)) return;
      if (b.l < C0 * (1 - Kmin * R) || b.h > C0 * (1 + Kmin * R)) { T[m] = await this.z.tasma(m, tb - 2000, H + 60e3); zd.push({ m, R, C0 }); }
    });
    // taśmy dla otwartych pozycji (po przerwie serwera także za cały ten czas)
    const otw = new Map(); for (const v of this.w) for (const p of v.otw) otw.set(p.m, Math.min(otw.get(p.m) ?? Infinity, p.od));
    const bl2 = await this.pula(otw.keys(), 4, async m => { if (!T[m] || otw.get(m) < tb - 2000) T[m] = await this.z.tasma(m, Math.min(otw.get(m), tb - 2000), H + 60e3); });
    if (bl2) throw new Error('Kraken: brak taśmy otwartych pozycji');
    for (const v of this.w) {
      const zamknij = doo => { const l = v.otw.map(p => T[p.m] && [p, wyjscie(p, T[p.m], doo)]).filter(x => x?.[1]).sort((a, b) => a[1].t - b[1].t);
        for (const [p, x] of l) { v.otw.splice(v.otw.indexOf(p), 1); v.gotowka += x.zysk; const kw = p.ile * x.cena, m = v.monety[p.m] ??= { wynik: 0, n: 0 }; m.wynik += x.zysk; m.n++; v.obrot += kw; if (x.czas) v.awaryjne++; else v.sprzedaze++; this.zapisz(v, [x.t, p.m, 'Z', x.cena, kw, x.zysk - p.op]); } };
      const l = []; for (const { m, R, C0 } of zd) for (const zn of [1, -1]) { const d = v.Kp * R, q = d < 0.9 && wejscie(T[m], tb, zn, C0, d, wartoscOder(v) / ODER.miejsca); if (q && q.ile > 0) l.push({ m, zn, d, ...q }); }
      for (const q of l.sort((a, b) => a.t - b.t)) {
        zamknij(q.t); if (v.otw.length >= ODER.miejsca || v.otw.some(p => p.m === q.m)) continue;
        const ile = this.zaokr(q.m, q.ile); if (!(ile * q.cena > 1)) continue;
        const op = ile * q.cena * q.op; v.gotowka -= op; (v.monety[q.m] ??= { wynik: 0, n: 0 }).wynik -= op; v.monety[q.m].n++; v.kupna++; v.obrot += ile * q.cena;
        v.otw.push({ m: q.m, zn: q.zn, ile, cena: q.cena, tp: q.cena * (1 + q.zn * ODER.cel * q.d), t: q.t, od: q.t, zb: 0, op }); this.zapisz(v, [q.t, q.m, q.zn > 0 ? 'W' : 'D', q.cena, ile * q.cena, 0]);
      }
      zamknij(H);
    }
    return { zd: zd.length, bl };
  }
  wycen(marki, t) { for (const v of this.w) { for (const p of v.otw) if (marki[p.m]?.mark > 0) p.mark = marki[p.m].mark; dzien(v, wartoscOder(v), t); } }
  // jeden obrót: rozlicz ostatnią zamkniętą świecę i zapamiętaj, co obserwować w bieżącej
  async krok(t) {
    const tick = await this.z.tickery(); this.wycen(tick, t);
    const b = Math.floor(t / M5) * M5; // bieżąca świeca
    const L = this.st.listy ??= {}; if (!L[b]) L[b] = Object.keys(tick).filter(m => tick[m].obrot >= ODER.minObrot); // obrót z początku świecy, żeby nie zaglądać w przyszłość
    for (const k in L) if (+k < b - M5) delete L[k]; this.obserwuje = L[b].length;
    if (t - b < 65e3 || this.st.bar === b - M5) return null;
    const w = await this.swieca(b - M5); this.st.bar = b - M5; return w;
  }
}
