// Bot „Panika”: kupuje 10 największych monet, gdy leci cały rynek, i sprzedaje po 48 godzinach. Realizacja po prawdziwej księdze Revolut X.
import { nowyWariant } from './bot-silnik.mjs';
import { sredniaZKsiegi, dzien } from './bot-szybki.mjs';
import { PANIKA } from './panika.mjs';
export const nowyPanika = (id, kapital, t) => ({ ...nowyWariant(id, 'USD', 0, kapital, t), od: 0 });
// co bot chce zrobić i na jakich parach
export function zamiarP(v, p, pary, t) {
  const mam = Object.keys(v.poz); if (mam.length) return t - v.od >= PANIKA.trzymaj ? { co: 'sprzedaj', pary: mam } : null;
  if (!p?.jest || t - v.od < PANIKA.trzymaj) return null; const l = p.monety.map(x => x.s + '/USD').filter(k => pary[k] && !pary[k].duch); return l.length >= 5 ? { co: 'kup', pary: l } : null;
}
export function krokPanika(s, v, p, pary, t, ksiegi) {
  for (const k in v.poz) if (s.ceny[k]) v.poz[k].ostCena = s.ceny[k]; const wart = s.wartosc(v), z = zamiarP(v, p, pary, t), pro = s.u.prowizjaRynek; dzien(v, wart, t); if (!z) return;
  if (z.co === 'sprzedaj') { for (const k of z.pary) { const b = ksiegi[k]?.bids; if (!b?.length) continue; const ile = v.poz[k].ile; s.sprzedaj(v, k, ile, sredniaZKsiegi(b, ile) || b.at(-1)[0] * 0.99, t, true); } return; }
  const cz = v.gotowka / z.pary.length; let n = 0;
  for (const k of z.pary) { const a = ksiegi[k]?.asks, c = a?.length && sredniaZKsiegi(a, cz / a[0][0]); if (!c || cz < 0.2) continue;
    v.poz[k] = { ile: cz * (1 - pro) / c, koszt: cz, od: t, ostCena: ksiegi[k].bids[0]?.[0] || c }; v.gotowka -= cz; v.kupna++; v.obrot += cz; (v.monety[k] ??= { wynik: 0, n: 0 }).n++; s.zapisz(v, [t, k, 'K', c, cz, 0]); n++; }
  if (n) v.od = t;
}
