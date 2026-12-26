// Łowca zrzutów (symulacja): zlecenie kupna czeka głęboko pod ceną (K × średni godzinny zakres monety).
// Gdy cena nagle runie i odbije, sprzedaje z zyskiem jednego zakresu; jeśli nie odbije, wychodzi po 6 godzinach.
import { nowyWariant, dzienPL, kupione, sprzedane } from './bot-silnik.mjs';
export const LOWCA = { miejsca: 8, godzin: 6, maksRozjazd: 0.03 };
const G = 3600e3;

// świece godzinowe [t,o,h,l,c,v,...,obrót] z Binance, tylko zamknięte -> { c, R, obrot }
export function zakres(sw) {
  if (sw.length < 200) return null; let R = null, q = null;
  for (const x of sw) { const h = +x[2], l = +x[3], c = +x[4], o = +x[7], r = (h - l) / c; R = R == null ? r : R + (r - R) / 24; q = q == null ? o : q + (o - q) / 336; }
  return { c: +sw.at(-1)[4], R, obrot: q * 24, t: +sw.at(-1)[0] };
}
export const nowyLowca = (id, K, minObrot, kapital, t) => ({ ...nowyWariant(id, 'USD', 0, kapital, t), K, minObrot });

export class Lowca {
  constructor(silnik, w) { this.s = silnik; this.w = w; this.poziomy = {}; this.godz = 0; }
  // raz na godzinę: nowe poziomy. dane: { BTC: {c,R,obrot} }, usdc: kurs USDC/USDT
  ustaw(dane, usdc, t) {
    this.godz = Math.floor(t / G); this.poziomy = {};
    for (const [s, d] of Object.entries(dane)) {
      const k = s + '/USD', b = this.s.baza[k]; if (!d || b == null || Math.abs(b) > LOWCA.maksRozjazd || (this.s.obserwacje[k] || 0) < 20) continue;
      this.poziomy[k] = { c: d.c / usdc * (1 + b), R: d.R, obrot: d.obrot };
    }
  }
  czeka(v) { return Object.values(this.poziomy).filter(x => x.obrot >= v.minObrot).length; }
  krok(pary, t) {
    const g = Math.floor(t / G);
    for (const v of this.w) {
      const wart = this.s.wartosc(v), d = dzienPL(t);
      if (v.dzien.d !== d) { v.dni.push({ d: v.dzien.d, r: wart / v.dzien.od - 1 }); v.dzien = { d, od: wart }; }
      v.szczyt = Math.max(v.szczyt, wart); v.dolek = Math.min(v.dolek, wart / v.szczyt - 1);
      for (const [k, p] of Object.entries(v.poz)) {
        const c = pary[k]; if (!c) continue; if (!c.duch) p.ostCena = c.bid;
        if (sprzedane(this.s, k, c, p.cel)) this.s.sprzedaj(v, k, p.ile, p.cel, t, false);
        else if (g > p.godz + LOWCA.godzin && !c.duch) this.s.sprzedaj(v, k, p.ile, c.bid, t, true);
      }
      if (g !== this.godz) continue; // poziomy z poprzedniej godziny są nieaktualne
      const kand = Object.entries(this.poziomy).filter(([k, x]) => x.obrot >= v.minObrot && pary[k] && !v.poz[k] && (v.przerwa?.[k] || 0) <= g && kupione(this.s, k, pary[k], x.c * (1 - v.K * x.R)) > 0);
      for (const [k, x] of kand) {
        if (Object.keys(v.poz).length >= LOWCA.miejsca) break;
        const cena = x.c * (1 - v.K * x.R), kw = Math.min(wart / LOWCA.miejsca, v.gotowka, kupione(this.s, k, pary[k], cena)); if (!(kw > 1)) continue;
        v.poz[k] = { ile: kw / cena, koszt: kw, od: t, godz: g, cel: cena * (1 + x.R), ostCena: pary[k].bid };
        v.gotowka -= kw; v.kupna++; v.obrot += kw; (v.monety[k] ??= { wynik: 0, n: 0 }).n++; (v.przerwa ??= {})[k] = g + LOWCA.godzin + 1;
        this.s.zapisz(v, [t, k, 'K', cena, kw, 0]);
      }
    }
  }
}
