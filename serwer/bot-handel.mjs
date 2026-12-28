// Handlarz: na Revolut X ludzie kupują i sprzedają mniejsze monety po cenach gorszych niż na Binance, a zlecenia czekające nie mają tam prowizji.
// Bot trzyma zlecenie kupna trochę poniżej kursu z Binance i zlecenie sprzedaży trochę powyżej. Zarabia na tych, którzy się spieszą.
// Kupuje tylko monety, które w ostatnich 3 godzinach ktoś odkupywał po naszej cenie sprzedaży (inaczej zostaje z towarem).
// Nie kupuje monet, których cena na Revolut X od dawna odbiega od Binance.
// Druga wersja (maksH, spadek): czego nie sprzeda w 4 godziny, oddaje od ręki po cenie kupujących (prowizja 0,09%) i nie kupuje monet, które w 6 godzin spadły o ponad 5%.
// Czekające zlecenia blokują gotówkę, więc bot dzieli ją po równo najwyżej na 10 monet, w których ostatnio było najwięcej takich okazji.
// Rozliczenie: prawdziwe transakcje z unijnej księgi Revolut X (GET public/trades/all), najwyżej 30% każdej z nich. Test: tools/badania/handlarz.
import { nowyWariant } from './bot-silnik.mjs';
import { dzien } from './bot-szybki.mjs';
export const HAN = { opozn: 2000, udzial: 0.3, minZl: 5, maksZl: 300, roz: 0.012, prob: 10, okno: 30 * 60e3, prow: 0.0009, przerwa: 20000, minBazy: 200000, popyt: 200, popytZ: 3 * 3600e3, minObrot: 3000, naraz: 10 };
const POMIN = /^(USDC|USDT|EURC|EURI|DAI|PYUSD|RLUSD|USDG|USDS|FDUSD|TUSD|USD1|PAXG|XAUT|EURCV|USDE|BTC|ETH)$/;
// o: { m: margines kupna, ma: margines sprzedaży, cap: najwyżej tyle konta w jednej monecie, ryz: im mocniej moneta skacze, tym mniej na nią (ryz / wahnięcie z ostatniej godziny), maksH: po tylu godzinach oddaje resztę, spadek: omija monety, które w 6 h spadły mocniej }
export const nowyHandel = (id, o, kapital, t) => ({ ...nowyWariant(id, 'USD', 0, kapital, t), han: o });
export const wartoscHandel = v => { let s = v.gotowka; for (const p of Object.values(v.poz)) s += p.ile * p.ostCena * (1 - HAN.prow); return s; };
const med = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; }, wDol = (x, k) => Math.floor(x / k + 1e-7) * k, wGore = (x, k) => Math.ceil(x / k - 1e-7) * k;

export class Handel {
  // historia(m) -> { min: [[minuta, cena]...] z ostatniej godziny, kw: [[minuta, cena]...] co 5 minut z ok. 6 godzin }; ceny w dolarach
  constructor(w, zapisz, historia) { this.w = w; this.zapisz = zapisz; this.historia = historia; this.h = {}; this.r = {}; this.pop = {}; this.q = []; this.buf = []; this.id = new Set(); this.ile = 0; this.wczyt = false; }
  // brakująca historia kursów: po starcie i po dłuższej przerwie, po kilka monet naraz, w tle
  async uzupelnij(monety, t) {
    if (this.wczyt) return; const mi = Math.floor(t / 60e3), l = monety.filter(m => !this.h[m] || mi - (this.h[m].min.at(-1)?.[0] ?? 0) > 3); if (!l.length) return; this.wczyt = true;
    try { await Promise.all(Array.from({ length: 4 }, async () => { for (let m; (m = l.pop());) try { const x = await this.historia(m); this.h[m] = x; } catch { /* spróbuje później */ } })); } finally { this.wczyt = false; }
  }
  // różnica między najwyższą a najniższą ceną z ostatniej godziny; null, gdy brak historii
  wahniecie(m, c, t) { const h = this.h[m]; if (!h || h.min.length < 50 || t / 60e3 - h.min.at(-1)[0] > 6) return null; let g = c, d = c; for (const [k, x] of h.min) if (k >= t / 60e3 - 60) { if (x > g) g = x; if (x < d) d = x; } return g / d - 1; }
  // rynek: { t, pary: { 'A/USD': { bid, ask, obrot, krok } }, ref: { A: dolary } }, trans: [{ id, t, para, cena, ile, kupuje }], znane: do tej chwili znamy wszystkie transakcje
  krok({ t, pary, ref }, trans, znane) {
    for (const x of trans) if (!this.id.has(x.id)) { this.id.add(x.id); this.buf.push(x); } if (this.id.size > 20000) this.id = new Set([...this.id].slice(-10000));
    while (this.q.length >= 2 && this.q[1].t + HAN.opozn <= znane) {
      const q = this.q.shift(), od = q.t + HAN.opozn, doo = this.q[0].t + HAN.opozn, l = this.buf.filter(x => x.t >= od && x.t < doo).sort((a, b) => a.t - b.t); this.buf = this.buf.filter(x => x.t >= doo);
      if (doo - od < HAN.przerwa) { const juz = new Set(); for (const x of l) this.transakcja(q, x, juz); }
    }
    const mi = Math.floor(t / 60e3), F = {}, sp = {}, leci = {}, wah = {}, l = [], mam = new Set(this.w.flatMap(v => Object.keys(v.poz)));
    for (const [k, p] of Object.entries(pary)) { const [m, w] = k.split('/'); if (w === 'USD' && !POMIN.test(m) && ref[m] > 0 && p.ask > p.bid && p.bid > 0 && (p.obrot >= HAN.minObrot || mam.has(k))) l.push([k, m, p, (p.bid + p.ask) / 2 / ref[m]]); }
    const duze = l.filter(x => x[2].obrot >= HAN.minBazy).map(x => x[3]), bs = duze.length >= 5 ? med(duze) : 1; // wspólna różnica dolar–USDT
    for (const [k, m, p, r] of l) {
      const h = this.h[m]; if (h && h.min.length && mi > h.min.at(-1)[0] && mi - h.min.at(-1)[0] <= 3) { h.min.push([mi, ref[m]]); if (h.min.length > 75) h.min.shift(); if (mi - h.kw.at(-1)[0] >= 5) { h.kw.push([mi, ref[m]]); if (h.kw.length > 80) h.kw.shift(); } }
      const x = this.r[k] ??= []; if (!x.length || t - x.at(-1)[0] >= 55e3) x.push([t, r / bs]); while (x.length && t - x[0][0] > HAN.okno) x.shift();
      F[k] = ref[m] * bs; wah[k] = this.wahniecie(m, ref[m], t); sp[k] = p.obrot >= HAN.minObrot && wah[k] !== null && x.length >= HAN.prob && Math.abs(med(x.map(y => y[1])) - 1) <= HAN.roz;
      leci[k] = sp[k] ? ref[m] / (h.kw.find(y => y[0] >= mi - 360)?.[1] ?? ref[m]) - 1 : 0; // zmiana ceny w 6 godzin
      for (const v of this.w) { const z = v.poz[k]; if (!z || Math.abs(p.bid / F[k] - 1) >= 0.1) continue; z.ostCena = p.bid; if (v.han.maksH && t - z.sr > v.han.maksH * 36e5) this.oddaj(v, k, Math.min(p.bid, F[k] * 0.997), t); }
    }
    // na co idzie gotówka: monety z popytem, najpierw te z największym ruchem po obu stronach
    const zl = {}; let ile = 0;
    for (const v of this.w) {
      const o = v.han, wart = wartoscHandel(v), naj = HAN.maksZl * Math.max(1, v.kapital / 1370), min = Math.min(HAN.minZl, v.kapital * 0.02), kand = [];
      for (const k in sp) if (sp[k] && !(o.spadek && leci[k] < -o.spadek)) { const [kup, sprz] = this.ruch(k, o, t); if (kup < HAN.popyt) continue; const wolne = Math.min(naj, wart * Math.min(o.cap, o.ryz / Math.max(0.002, wah[k])) - (v.poz[k] ? v.poz[k].ile * F[k] : 0)); if (wolne >= min) kand.push([k, Math.min(kup, sprz), wolne]); }
      ile = Math.max(ile, kand.length); const wyb = kand.sort((a, b) => b[1] - a[1]).slice(0, HAN.naraz).sort((a, b) => a[2] - b[2]), z = zl[v.id] = {}; let g = v.gotowka, n = wyb.length;
      for (const [k, , wolne] of wyb) { const x = Math.min(wolne, g / n--); if (x >= min) { z[k] = x; g -= x; } }
    }
    this.ile = ile; this.q.push({ t, F, sp, pary, zl }); if (this.q.length > 50) this.q.splice(0, this.q.length - 50);
    for (const v of this.w) dzien(v, wartoscHandel(v), t);
    return l.map(x => x[1]);
  }
  oddaj(v, para, cena, t) {
    const z = v.poz[para], k = z.ile * cena * (1 - HAN.prow), zysk = k - z.koszt; delete v.poz[para]; v.gotowka += k; v.awaryjne++; v.obrot += k; const m = v.monety[para] ??= { wynik: 0, n: 0 }; m.wynik += zysk; m.n++; this.zapisz(v, [t, para, 'A', cena, k, zysk]);
  }
  // ile dolarów w ostatnich 3 godzinach kupiono drożej niż nasza sprzedaż i sprzedano taniej niż nasze kupno
  ruch(para, o, t) {
    const l = this.pop[para]; if (!l) return [0, 0]; let kup = 0, sprz = 0;
    for (const [c, r, usd, k] of l) if (c >= t - HAN.popytZ && (k ? r > 1 + o.ma : r < 1 - o.m)) k ? kup += usd : sprz += usd; return [kup, sprz];
  }
  transakcja(q, x, juz) {
    const f = q.F[x.para], p = q.pary[x.para]; if (!f) return; const kw = x.cena * x.ile * HAN.udzial;
    const l = this.pop[x.para] ??= []; l.push([x.t, x.cena / f, x.cena * x.ile, x.kupuje]); while (l[0][0] < x.t - HAN.popytZ) l.shift();
    for (const v of this.w) {
      const o = v.han, z = v.poz[x.para], kl = v.id + x.para + (x.kupuje ? 'S' : 'K'); if (juz.has(kl)) continue; // jedno wypełnienie na stronę między poprawkami zleceń
      if (!x.kupuje) {
        const wol = q.zl[v.id]?.[x.para]; if (!wol) continue; const cena = wDol(Math.min(f * (1 - o.m), p.ask - p.krok), p.krok); if (!(x.cena < cena * (1 - 1e-9))) continue;
        const k = Math.min(kw, wol, wartoscHandel(v) * o.cap - (z ? z.ile * f : 0), v.gotowka); if (!(k >= Math.min(HAN.minZl, v.kapital * 0.02))) continue; juz.add(kl);
        const n = v.poz[x.para] ??= { ile: 0, koszt: 0, od: x.t, sr: x.t, ostCena: Math.min(p.bid, cena) }; n.sr = (n.sr * n.ile + x.t * k / cena) / (n.ile + k / cena); n.ile += k / cena; n.koszt += k; v.gotowka -= k; v.kupna++; v.obrot += k; (v.monety[x.para] ??= { wynik: 0, n: 0 }).n++; this.zapisz(v, [x.t, x.para, 'K', cena, k, 0]);
      } else if (z) {
        const cena = wGore(Math.max(f * (1 + o.ma), p.bid + p.krok), p.krok); if (!(x.cena > cena * (1 + 1e-9))) continue; const mam = z.ile * cena; let k = Math.min(kw, mam); if (k < Math.min(HAN.minZl, mam)) continue; if (mam - k < 1) k = mam; juz.add(kl);
        const cz = k / mam, koszt = z.koszt * cz, zysk = k - koszt; z.ile -= z.ile * cz; z.koszt -= koszt; if (cz > 1 - 1e-9) delete v.poz[x.para]; v.gotowka += k; v.sprzedaze++; v.obrot += k; const m = v.monety[x.para] ??= { wynik: 0, n: 0 }; m.wynik += zysk; m.n++; this.zapisz(v, [x.t, x.para, 'S', cena, k, zysk]);
      }
    }
  }
}
