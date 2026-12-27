// Szybki łowca: to samo co łowca, ale na świecach 5-minutowych i tylko na dużych, starych monetach.
// Trend: raz dziennie ustawia BTC i ETH na wzrost albo na spadek (jak kontrakty futures bez dźwigni).
import { nowyWariant, dzienPL, kupione, kup, wyjdz, czyWyjscie } from './bot-silnik.mjs';
export const DUZE = ['BTC', 'ETH', 'SOL', 'XRP', 'BNB', 'DOGE', 'ADA', 'LINK', 'AVAX', 'LTC', 'TRX', 'SUI', 'NEAR', 'UNI', 'HBAR', 'XLM', 'BCH', 'DOT', 'AAVE'];
export const M5 = 300e3, K = 8, CEL = 0.3, SWIEC = 12, PROW_FUT = 0.0006, FUNDING = 0.05;
export const nowySzybki = (id, miejsca, kapital, t) => ({ ...nowyWariant(id, 'USD', 0, kapital, t), miejsca });
export const nowyTrend = (id, kapital, t) => ({ ...nowyWariant(id, 'USD', 0, kapital, t), fut: {}, dzienSygn: 0 });

// Duet: szybki łowca i trend na jednym koncie. czesc = jaka część pieniędzy pracuje w każdym z nich (0,5 albo 1)
export const nowyDuet = (id, czesc, kapital, t) => ({ ...nowyWariant(id, 'USD', 0, kapital, t), miejsca: 1, czesc, fut: {}, dzienSygn: 0 });

export function dzien(v, wart, t) {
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
      for (const [k, p] of Object.entries(v.poz)) if (pary[k]) wyjdz(this.s, v, k, pary[k], t, b > p.swieca + SWIEC);
      if (b - this.wazne > 1) continue; // poziomy najwyżej z poprzedniej świecy (chwila na pobranie nowych)
      for (const [k, x] of this.okazje(v, pary, b)) {
        if (!v.poz[k] && Object.keys(v.poz).length >= v.miejsca) continue;
        if (kup(this.s, v, k, pary[k], x.cena, wart * (v.czesc || 1) / v.miejsca, t, { swieca: b, cel: x.cena * (1 + CEL * x.d) })) (v.ostKup ??= {})[k] = b;
      }
    }
  }
  okazje(v, pary, b) { return Object.entries(this.poziomy).filter(([k, x]) => pary[k] && (v.poz[k] ? v.poz[k].swieca === b && !v.poz[k].czesciowo : v.ostKup?.[k] !== b) && kupione(this.s, k, pary[k], x.cena) > 0); }
  potrzebne(pary, t) {
    const b = Math.floor(t / M5), z = new Set();
    for (const v of this.w) { for (const [k, p] of Object.entries(v.poz)) if (pary[k] && czyWyjscie(this.s, v, k, pary[k], b > p.swieca + SWIEC)) z.add(k); if (b - this.wazne <= 1) for (const [k] of this.okazje(v, pary, b)) z.add(k); }
    return z;
  }
}

// kierunek −1..1 z zamknięć dziennych: cena wobec tej sprzed 14, 28 i 60 dni
// bez gry pod prąd: gdy cena jest wyżej niż 14 dni temu, na spadek nie gramy. W teście 2018–2026 ta gra dawała okrągłe zero (BTC 271 dni średnio 0,00%, ETH 256 dni −0,03%)
const podPrad = (z, k) => k < 0 && z.at(-1) > z.at(-15) ? 0 : k;
export const kierunek = z => z.length < 61 ? null : podPrad(z, [14, 28, 60].reduce((a, L) => a + Math.sign(z.at(-1) - z.at(-1 - L)), 0) / 3);
// pozycja p zmienia wielkość na cel po cenie c: pamiętamy cenę i chwilę wejścia oraz wynik od wejścia; zwraca [strona, kwota, wynik] do historii
function zmianaFut(v, s, p, cel, c, t, koszt, zapisz) {
  const a = Math.sign(p.ile), b = Math.sign(cel); p.wyn = (p.wyn || 0) - (a === b ? koszt : a ? koszt * Math.abs(p.ile) / Math.abs(cel - p.ile) : 0);
  if (a && a !== b) zapisz(v, [t, s, 'Z', c, Math.abs(p.ile) * c, p.wyn]);
  if (b && a !== b) { p.we = c; p.od = t; p.wyn = -koszt * Math.abs(cel) / Math.abs(cel - p.ile); } else if (b && Math.abs(cel) > Math.abs(p.ile)) p.we = ((p.we ?? c) * p.ile + c * (cel - p.ile)) / cel;
  if (b) zapisz(v, [t, s, b > 0 ? 'W' : 'D', c, Math.abs(cel) * c, 0]);
}
// fund: prawdziwa opłata giełdy za trzymanie pozycji (na godzinę, płaci strona zgodna ze znakiem); bez niej zakładamy 5% rocznie od pozycji na wzrost
export function trendCena(v, ref, t, fund) { // wycena na bieżąco
  for (const [s, p] of Object.entries(v.fut)) { const c = ref[s]; if (!(c > 0)) continue;
    const dt = Math.max(0, Math.min(864e5, t - p.t)), z = p.ile * (c - p.cena) - (fund ? p.ile * c * (fund[s] || 0) * dt / 36e5 : Math.max(0, p.ile * c) * FUNDING * dt / (365 * 864e5)); v.gotowka += z; (v.monety[s] ??= { wynik: 0, n: 0 }).wynik += z; p.wyn = (p.wyn || 0) + z; p.cena = c; p.t = t; }
  if (!v.miejsca) dzien(v, v.gotowka, t); // Duet rozlicza dzień razem z monetami łowcy
}
export function trendUstaw(v, kier, ref, t, zapisz) {
  for (const [s, w] of Object.entries(kier)) { const c = ref[s], p = v.fut[s] ??= { ile: 0, cena: c, t, w: 0 }, cel = w * 0.5 * v.gotowka / c, zm = Math.abs(cel - p.ile) * c;
    if (p.w === w && zm < 0.1 * v.gotowka) continue; // sam dryf ceny: bez zbędnych zleceń
    const m = v.monety[s] ??= { wynik: 0, n: 0 }; m.wynik -= zm * PROW_FUT; m.n++; v.gotowka -= zm * PROW_FUT; v.obrot += zm; if (cel > p.ile) v.kupna++; else v.sprzedaze++;
    zmianaFut(v, s, p, cel, c, t, zm * PROW_FUT, zapisz); p.ile = cel; p.w = w; p.cena = c; p.t = t; }
}

// Duet: stawka na monetę wg kierunku (20/60/120 dni) i zmienności: im spokojniejszy rynek, tym większa pozycja, najwyżej 2x
export function stawka(z) {
  if (z.length < 121) return null;
  const c = z.at(-1), kier = [20, 60, 120].reduce((a, L) => a + Math.sign(c - z.at(-1 - L)), 0) / 3, r = z.slice(-61).map((x, i, a) => i ? x / a[i - 1] - 1 : 0).slice(1), m = r.reduce((a, x) => a + x, 0) / 60;
  const zm = Math.sqrt(r.reduce((a, x) => a + (x - m) ** 2, 0) / 60 * 365); return zm > 0 ? Math.max(-2, Math.min(2, podPrad(z, kier) * 0.2 / zm)) : null;
}
// g (prawdziwa giełda kontraktów): { prow, loty, ksiega } = opłata, dozwolona dokładność wielkości i księga, po której wchodzi zlecenie
export function duetUstaw(v, stawki, ref, wart, t, zapisz, g) {
  for (const [s, w0] of Object.entries(stawki)) { const c = ref[s], p = v.fut[s] ??= { ile: 0, cena: c, t, w: 0 }, w1 = w0 * v.czesc / Math.SQRT2, m0 = g ? 10 ** g.loty[s + '/USD'] : 0, cel = g ? Math.trunc(w1 * wart / c * m0 + Math.sign(w1) * 1e-6) / m0 : w1 * wart / c, w = g ? cel * c / wart : w1, zm = Math.abs(cel - p.ile) * c;
    if (!(c > 0) || zm === 0 || zm < 0.1 * Math.max(0.05 * wart, Math.abs(p.ile * c))) continue;
    // koszt wejścia: opłata, a na prawdziwej giełdzie też różnica między ceną z księgi a wyceną
    let koszt = zm * (g ? g.prow : PROW_FUT); if (g) { const d = cel - p.ile, sr = sredniaZKsiegi(d > 0 ? g.ksiega[s].asks : g.ksiega[s].bids, Math.abs(d)); if (!(sr > 0)) continue; koszt += d * (sr - c); }
    const m = v.monety[s] ??= { wynik: 0, n: 0 }; m.wynik -= koszt; m.n++; v.gotowka -= koszt; v.obrot += zm; if (cel > p.ile) v.kupna++; else v.sprzedaze++;
    zmianaFut(v, s, p, cel, c, t, koszt, zapisz); p.ile = cel; p.w = w; p.cena = c; p.t = t; }
}
// średnia cena, po jakiej duże zlecenie przejdzie przez księgę; null, gdy księga za płytka
export function sredniaZKsiegi(poziomy, ile) { let z = ile, w = 0; for (const [c, q] of poziomy) { const x = Math.min(q, z); w += x * c; z -= x; if (z <= ile * 1e-9) return w / ile; } return null; }
