// Nagrywa publiczne ceny i transakcje z Revolut X, żeby nowe pomysły na bota sprawdzać na prawdziwym rynku od ręki.
// Same dane giełdowe, nic prywatnego. Trzyma 10 dni i najwyżej ok. 150 MB.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
const DNI = 10, MAKS = 150e6, WOLNE = 1.5e9;
export class Nagranie {
  constructor(kat) { this.kat = path.join(kat, 'nagrania'); this.b = []; this.o = {}; this.r = {}; this.id = new Set(); this.t0 = 0; try { fs.mkdirSync(this.kat, { recursive: true }); } catch {} }
  // [t, {para:[bid,ask,ukBid,ukAsk]}, {moneta:cenaUSD}, eurusd, [[t,para,cena,ile]], {para:obrót}?]: tylko zmiany od poprzedniego wiersza
  dodaj(t, pary, ref, eurusd, trans) {
    const caly = !this.b.length; if (caly) { this.o = {}; this.r = {}; this.t0 = t; }
    const p = {}, r = {}, ob = {}, mon = new Set(['BTC']);
    for (const [k, x] of Object.entries(pary)) { if (x.obrot < 25000) continue; mon.add(k.split('/')[0]); if (caly) ob[k] = Math.round(x.obrot);
      const w = [x.bid, x.ask, ...(x.uk || [])], s = w.join(); if (this.o[k] !== s) { this.o[k] = s; p[k] = w; } }
    for (const m of mon) { const c = +(+ref[m]).toPrecision(6); if (c > 0 && this.r[m] !== c) this.r[m] = r[m] = c; }
    const nowe = trans.filter(x => !this.id.has(x.id)); for (const x of nowe) this.id.add(x.id);
    if (this.id.size > 4000) this.id = new Set([...this.id].slice(-2000));
    this.b.push(JSON.stringify([t, p, r, +eurusd.toFixed(5), nowe.map(x => [x.t, x.para, x.cena, x.ile]), ...(caly ? [ob] : [])]));
    if (t - this.t0 > 5 * 60e3) this.zapisz(t);
  }
  zapisz(t) {
    const b = this.b; this.b = []; if (!b.length) return;
    try {
      const s = fs.statfsSync(this.kat); if (s.bavail * s.bsize < WOLNE) return; // mało miejsca na dysku: nie nagrywamy
      fs.appendFileSync(path.join(this.kat, new Date(t).toISOString().slice(0, 10) + '.gz'), zlib.gzipSync(b.join('\n') + '\n'));
      const l = fs.readdirSync(this.kat).filter(x => /^\d{4}-\d\d-\d\d\.gz$/.test(x)).sort().reverse(); let sum = 0;
      l.forEach((x, i) => { const f = path.join(this.kat, x); sum += fs.statSync(f).size; if (i && (i >= DNI || sum > MAKS)) fs.unlinkSync(f); });
    } catch (e) { console.warn('nagranie:', e.message); }
  }
}
