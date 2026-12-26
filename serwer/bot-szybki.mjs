// Szybki łowca: to samo co łowca, ale na świecach 5-minutowych i tylko na dużych, starych monetach.
// Trend: raz dziennie ustawia BTC i ETH na wzrost albo na spadek (jak kontrakty futures bez dźwigni).
import { nowyWariant, dzienPL, kupione, sprzedane } from './bot-silnik.mjs';
export const DUZE = ['BTC', 'ETH', 'SOL', 'XRP', 'BNB', 'DOGE', 'ADA', 'LINK', 'AVAX', 'LTC', 'TRX', 'SUI', 'NEAR', 'UNI', 'HBAR', 'XLM', 'BCH', 'DOT', 'AAVE'];
export const M5 = 300e3, K = 8, CEL = 0.3, SWIEC = 12, PROW_FUT = 0.0006, FUNDING = 0.05;
export const nowySzybki = (id, miejsca, kapital, t) => ({ ...nowyWariant(id, 'USD', 0, kapital, t), miejsca });
export const nowyTrend = (id, kapital, t) => ({ ...nowyWariant(id, 'USD', 0, kapital, t), fut: {}, dzienSygn: 0 });

function dzien(v, wart, t) {
  const d = dzienPL(t); if (v.dzien.d !== d) { v.dni.push({ d: v.dzien.d, r: wart / v.dzien.od - 1 }); v.dzien = { d, od: wart }; }
  v.szczyt = Math.max(v.szczyt, wart); v.dolek = Math.min(v.dolek, wart / v.szczyt - 1);
}

export class Szybki {
  constructor(silnik, w) { this.s = silnik; this.w = w; this.R = {}; this.ost = {}; this.poziomy = {}; this.wazne = 0; }
  // zamknięte świece 5 min z Binance; dokłada tylko nowe
  swiece(s, sw) {
    for (const x of sw) { const t = +x[0]; if (t <= (this.ost[s]?.t ?? -1)) continue; const c = +x[4], r = (+x[2] - +x[3]) / c;
      if (this.ost[s] && t - this.ost[s].t > 12 * M5) { this.R[s] = null; } // długa dziura: licz od nowa
      const p = this.R[s] ??= { n: 0, r: 0 }; p.n++; p.r += (r - p.r) / Math.min(p.n, 288); this.ost[s] = { t, c }; }
  }
  brak(s, t) { const o = this.ost[s]; return !o || !this.R[s] || t - o.t > 12 * M5 ? 400 : Math.min(400, Math.ceil((t - o.t) / M5) + 1); }
  ustaw(usdc, t) {
    const b = Math.floor(t / M5); this.poziomy = {}; this.wazne = b;
    for (const s of DUZE) { const k = s + '/USD', o = this.ost[s], z = this.s.baza[k]; if (!o || o.t !== (b - 1) * M5 || this.R[s].n < 280 || z == null || Math.abs(z) > 0.03 || (this.s.obserwacje[k] || 0) < 20) continue;
      const d = K * this.R[s].r; this.poziomy[k] = { cena: o.c / usdc * (1 + z) * (1 - d), d }; }
  }
  krok(pary, t) {
    const b = Math.floor(t / M5);
    for (const v of this.w) {
      const wart = this.s.wartosc(v); dzien(v, wart, t);
      for (const [k, p] of Object.entries(v.poz)) { const c = pary[k]; if (!c) continue; if (!c.duch) p.ostCena = c.bid;
        if (sprzedane(this.s, k, c, p.cel)) this.s.sprzedaj(v, k, p.ile, p.cel, t, false); else if (b > p.swieca + SWIEC && !c.duch) this.s.sprzedaj(v, k, p.ile, c.bid, t, true); }
      if (b - this.wazne > 1) continue; // poziomy najwyżej z poprzedniej świecy (chwila na pobranie nowych)
      for (const [k, x] of Object.entries(this.poziomy)) {
        if (Object.keys(v.poz).length >= v.miejsca) break;
        if (!pary[k] || v.poz[k] || v.ostKup?.[k] === b ) continue;
        const kw = Math.min(wart / v.miejsca, v.gotowka, kupione(this.s, k, pary[k], x.cena)); if (!(kw > 1)) continue;
        v.poz[k] = { ile: kw / x.cena, koszt: kw, od: t, swieca: b, cel: x.cena * (1 + CEL * x.d), ostCena: pary[k].bid };
        v.gotowka -= kw; v.kupna++; v.obrot += kw; (v.monety[k] ??= { wynik: 0, n: 0 }).n++; (v.ostKup ??= {})[k] = b; this.s.zapisz(v, [t, k, 'K', x.cena, kw, 0]);
      }
    }
  }
}

// kierunek −1..1 z zamknięć dziennych: cena wobec tej sprzed 14, 28 i 60 dni
export const kierunek = z => z.length < 61 ? null : [14, 28, 60].reduce((a, L) => a + Math.sign(z.at(-1) - z.at(-1 - L)), 0) / 3;
export function trendCena(v, ref, t) { // wycena na bieżąco
  for (const [s, p] of Object.entries(v.fut)) { const c = ref[s]; if (!(c > 0)) continue;
    const z = p.ile * (c - p.cena) - Math.max(0, p.ile * c) * FUNDING * Math.min(864e5, t - p.t) / (365 * 864e5); v.gotowka += z; (v.monety[s] ??= { wynik: 0, n: 0 }).wynik += z; p.cena = c; p.t = t; }
  dzien(v, v.gotowka, t);
}
export function trendUstaw(v, kier, ref, t, zapisz) {
  for (const [s, w] of Object.entries(kier)) { const c = ref[s], p = v.fut[s] ??= { ile: 0, cena: c, t, w: 0 }, cel = w * 0.5 * v.gotowka / c, zm = Math.abs(cel - p.ile) * c;
    if (p.w === w && zm < 0.1 * v.gotowka) continue; // sam dryf ceny: bez zbędnych zleceń
    const m = v.monety[s] ??= { wynik: 0, n: 0 }; m.wynik -= zm * PROW_FUT; m.n++; v.gotowka -= zm * PROW_FUT; v.obrot += zm; if (cel > p.ile) v.kupna++; else v.sprzedaze++;
    p.ile = cel; p.w = w; p.cena = c; p.t = t; zapisz(v, [t, s, w > 0 ? 'W' : 'D', c, Math.abs(cel) * c, 0]); }
}
