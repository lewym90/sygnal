// Dwa boty na samym BTC: „w dołku” (raty, gdy cena jest niższa od średniej ceny zakupu wszystkich, reszta na sygnale) i „na sygnał” (czeka na odwrócenie trendu).
import { nowyWariant } from './bot-silnik.mjs';
import { sredniaZKsiegi, dzien } from './bot-szybki.mjs';
import { RAT, CO_DNI } from './dolek.mjs';
export const nowyBtc = (id, wDolku, kapital, t) => ({ ...nowyWariant(id, 'USD', 0, kapital, t), wDolku, rat: 0, rata: 0, ostRata: 0, sygnal: false, dzienSygn: 0 });
const K = 'BTC/USD', ema = (z, n) => z.reduce((e, x) => e + (x - e) * 2 / (n + 1));
// zamknięcia dzienne (co najmniej 400) -> stan trendu na ostatni zamknięty dzień
export function trendBtc(z, d) {
  if (z.length < 400) return null; const c = z.at(-1), e20 = ema(z, 20), e50 = ema(z, 50), e200 = ema(z, 200);
  return { d, e200, kup: c > e200 && e200 > ema(z.slice(0, -20), 200) && c > Math.max(...z.slice(-51, -1)), koniec: c < e50 && e20 < e50 };
}
// co bot chce teraz zrobić: 'sprzedaj', 'kup' (za wszystko), 'rata' albo null
export function zamiar(v, { cena, tr, srednia, dop, t }) {
  if (!tr) return null;
  if (v.dzienSygn !== tr.d) { if (v.poz[K] && v.sygnal && tr.koniec) return 'sprzedaj'; if (tr.kup && dop !== false && v.gotowka > 0.02 * v.kapital) return 'kup'; }
  return v.wDolku && !v.sygnal && v.rat < RAT && srednia > 0 && cena < srednia && cena < tr.e200 && t - v.ostRata >= CO_DNI * 864e5 - 3600e3 ? 'rata' : null;
}
export function krokBtc(s, v, dane, ksiega) {
  const { t, tr } = dane, wart = s.wartosc(v), co = zamiar(v, dane), pro = s.u.prowizjaRynek; dzien(v, wart, t);
  if (v.poz[K]) v.poz[K].ostCena = s.ceny[K] || v.poz[K].ostCena;
  if (co && !ksiega) return false; // bez księgi nie zgadujemy ceny; spróbuje za chwilę
  if (co === 'sprzedaj') { const ile = v.poz[K].ile, c = sredniaZKsiegi(ksiega.bids, ile); if (!c) return false; s.sprzedaj(v, K, ile, c, t, true); v.sygnal = false; v.rat = 0; }
  else if (co) {
    if (co === 'rata' && !v.rat) v.rata = wart / RAT;
    const kw = co === 'kup' ? v.gotowka : Math.min(v.rata, v.gotowka), c = kw > 0.2 && sredniaZKsiegi(ksiega.asks, kw / ksiega.asks[0][0]); if (!c) return false;
    const p = v.poz[K] ??= { ile: 0, koszt: 0, od: t }; p.ile += kw * (1 - pro) / c; p.koszt += kw; p.ostCena = ksiega.bids[0][0]; v.gotowka -= kw; v.kupna++; v.obrot += kw; (v.monety[K] ??= { wynik: 0, n: 0 }).n++; s.zapisz(v, [t, K, 'K', c, kw, 0]);
    if (co === 'kup') v.sygnal = true; else { v.rat++; v.ostRata = t; }
  }
  if (tr) v.dzienSygn = tr.d; return true;
}
