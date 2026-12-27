// Silnik bota-pośrednika (symulacja): wystawia zlecenia z limitem tuż przed najlepszą ceną na Revolut X
// i zarabia na różnicy kupno/sprzedaż. Tu nie ma żadnych kluczy ani prawdziwych zleceń.
export const USTAW = {
  opoznienie: 1000,      // ms, zanim zlecenie realnie znajdzie się w księdze
  udzial: 0.3,           // zakładamy, że łapiemy tylko 30% każdej transakcji
  naMonete: 0.12,        // najwyżej 12% kapitału w jednej monecie
  prowizjaRynek: 0.0009, // zlecenia natychmiastowe (awaryjne wyjście)
  prowizjaLimit: 0,      // zlecenia oczekujące: na Revolut X 0%
  stopMonety: 0.03, maksGodzin: 6, znizkaPoGodz: 1,
  stopDnia: 0.05,        // strata 5% w dniu = koniec kupowania do jutra
  minObrot: 50000, maksSpread: 0.03, maksRozjazd: 0.03,
};
const POMIN = /^(USDC|USDT|EURC|EURI|DAI|PYUSD|RLUSD|USDG|USDS|FDUSD|TUSD|USD1|PAXG|XAUT|EURCV|USDE)$/;
export const dzienPL = t => new Date(t).toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' });
const krokW = (x, k, gora) => { const n = x / k; return (gora ? Math.ceil(n - 1e-7) : Math.floor(n + 1e-7)) * k; };

const zUK = (p, c) => { if (!p.uk) return false; const bl = a => Math.min(Math.abs(c - a[0]), Math.abs(c - a[1])); return bl(p.uk) <= bl([p.bid, p.ask]); };
// ---------- ile giełda naprawdę przyjmie (łowcy i Duet) ----------
// s.ksiega[para] = { asks: [[cena, ile]...], bids: [...] }: 5 najlepszych poziomów z Revolut X, pobrane tuż przed decyzją
const ZAPAS = 500; // $: gdy księgi nie udało się pobrać
// najmniejsza wielkość zlecenia na giełdzie (s.loty[para] = liczba miejsc po przecinku); bez wpisu nie zaokrąglamy
const wDol = (s, k, ile) => { const m = s.loty?.[k]; return m == null ? ile : Math.floor(ile * 10 ** m + 1e-6) / 10 ** m; };
const DOLEW = 0.3; // kolejne porcje tego samego zlecenia: zakładamy, że odnowiło się 30% ofert
const druk = (s, k, f) => (s.nowe || []).reduce((a, x) => a + (x.para === k && f(x.cena) ? x.cena * x.ile : 0), 0) * s.u.udzial;
// zlecenie kupna czeka po `cena`: liczy się tylko, gdy cały rynek (Binance) spadł do tej ceny albo ktoś na Revolut X naprawdę po niej handlował
export function kupione(s, k, p, cena) {
  const d = druk(s, k, c => c < cena); if (!(p.ask <= cena && s.uczciwa?.[k] <= cena * 1.002)) return d;
  const a = s.ksiega?.[k]?.asks; if (!a?.length) return Math.max(d, ZAPAS);
  const do_ = Math.max(cena, a[0][0] * 1.001); return Math.max(d, a.reduce((x, [c, q]) => x + (c <= do_ ? c * q : 0), 0));
}
// zlecenie sprzedaży czeka po `cel`: ile $ zejdzie teraz
function sprzedane(s, k, p, cel) {
  const d = druk(s, k, c => c > cel); if (!(p.bid >= cel && !p.duch)) return d;
  const b = s.ksiega?.[k]?.bids; if (!b?.length) return Math.max(d, ZAPAS);
  const od = Math.min(cel, b[0][0] * 0.999); return Math.max(d, b.reduce((x, [c, q]) => x + (c >= od ? c * q : 0), 0));
}
// kupno (albo dokupienie reszty tego samego zlecenia); chce = docelowa kwota pozycji
export function kup(s, v, k, p, cena, chce, t, nowa) {
  const poz = v.poz[k], f = 1 + s.u.prowizjaLimit, moze = kupione(s, k, p, cena) * (poz ? DOLEW : 1) * f; let kw = Math.min(chce - (poz?.koszt || 0), v.gotowka, moze); if (!(kw > Math.max(0.3, poz ? chce * 0.01 : 0))) return false;
  const ile = wDol(s, k, kw / f / cena); if (!(ile > 0)) return false; kw = ile * cena * f; // koszt razem z opłatą
  const q = v.poz[k] ??= { ile: 0, koszt: 0, od: t, ostCena: p.bid, ...nowa }; q.ile += ile; q.koszt += kw; v.gotowka -= kw; v.kupna++; v.obrot += kw; (v.monety[k] ??= { wynik: 0, n: 0 }).n++;
  s.zapisz(v, [t, k, 'K', cena, kw, 0]); return true;
}
// wyjście: po cenie celu (tyle, ile rynek weźmie) albo po czasie w dół księgi, po coraz gorszych cenach
export function wyjdz(s, v, k, p, t, poCzasie) {
  const z = v.poz[k]; if (!p.duch) z.ostCena = p.bid;
  const kw = sprzedane(s, k, p, z.cel) * (z.czesciowo ? DOLEW : 1);
  if (kw > 0.2) { const ile = kw / z.cel >= z.ile ? z.ile : wDol(s, k, kw / z.cel); if (!(ile > 0)) return; z.czesciowo = true; s.sprzedaj(v, k, ile, z.cel, t, false); return; }
  if (!poCzasie || p.duch) return;
  const b = s.ksiega?.[k]?.bids; let ile = 0, za = 0;
  if (b?.length) for (const [c, q] of b) { const x = Math.min(q, z.ile - ile); ile += x; za += x * c; if (ile >= z.ile * (1 - 1e-9)) break; } else { ile = Math.min(z.ile, ZAPAS / p.bid); za = ile * p.bid; }
  const sr = za / ile; if (ile < z.ile * (1 - 1e-9)) ile = wDol(s, k, ile); if (ile > 0) s.sprzedaj(v, k, ile, sr, t, true);
}
// czy w tej chwili potrzebna jest księga (coś kupujemy albo z czegoś wychodzimy)
export const czyWyjscie = (s, v, k, p, poCzasie) => poCzasie || sprzedane(s, k, p, v.poz[k].cel) > 0;

export function nowyWariant(id, waluta, prog, kapital, t) {
  return { id, waluta, prog, start: t, kapital, gotowka: kapital, poz: {}, monety: {}, dzien: { d: dzienPL(t), od: kapital }, dni: [],
    kupna: 0, sprzedaze: 0, awaryjne: 0, obrot: 0, szczyt: kapital, dolek: 0, ostatnie: [], punkty: [[t, kapital]] };
}

export class Silnik {
  constructor(warianty, ust = {}) { this.w = warianty; this.u = { ...USTAW, ...ust }; this.baza = {}; this.kolejka = []; this.bufor = []; this.widziane = new Set(); this.ceny = {}; this.btc = []; this.obserwacje = {}; }

  // rynek: { t, pary: { 'BTC/EUR': { bid, ask, obrot, uk:[bid,ask]|null, krok } }, ref: { BTC: cenaUSD }, eurusd }
  // transakcje: [{ id, t, para, cena, ile }]
  krok(rynek, transakcje) {
    const { t } = rynek;
    this.nowe = []; // świeże transakcje z księgi europejskiej (dla łowców)
    for (const x of transakcje) if (!this.widziane.has(x.id)) { this.widziane.add(x.id); this.bufor.push(x); const p = rynek.pary[x.para]; if (p && !zUK(p, x.cena)) this.nowe.push(x); }
    if (this.widziane.size > 4000) this.widziane = new Set([...this.widziane].slice(-2000));
    // rozlicz okna, których transakcje już na pewno znamy
    while (this.kolejka.length >= 2 && this.kolejka[1].t + this.u.opoznienie <= t) {
      const q = this.kolejka.shift(), od = q.t + this.u.opoznienie, doo = this.kolejka[0].t + this.u.opoznienie;
      const okno = this.bufor.filter(x => x.t >= od && x.t < doo).sort((a, b) => a.t - b.t);
      this.bufor = this.bufor.filter(x => x.t >= doo);
      // przerwa w danych: starych zleceń nie rozliczamy
      if (doo - od < 20000) for (const x of okno) this.transakcja(q, x);
    }
    this.btc.push([t, rynek.ref.BTC]); while (this.btc.length && t - this.btc[0][0] > 30 * 60e3) this.btc.shift();
    const krach = rynek.ref.BTC / Math.max(...this.btc.map(x => x[1])) - 1 < -0.015;
    const dt = this.poprz ? Math.min(30000, t - this.poprz) : 0; this.poprz = t;
    const uczciwa = {};
    for (const [k, p] of Object.entries(rynek.pary)) {
      const [s, w] = k.split('/'), r = rynek.ref[s]; if (!r || !(p.bid > 0 && p.ask > p.bid)) continue;
      const r2 = w === 'EUR' ? r / rynek.eurusd : r, b = (p.bid + p.ask) / 2 / r2 - 1;
      const a = 1 - Math.exp(-dt / 90000); this.baza[k] = this.baza[k] == null ? b : this.baza[k] + (b - this.baza[k]) * a;
      this.obserwacje[k] = (this.obserwacje[k] || 0) + 1;
      uczciwa[k] = r2 * (1 + this.baza[k]);
    }
    this.uczciwa = uczciwa;
    // duch: giełda na chwilę pokazuje cenę oderwaną od rynku, po której nikt nie handluje. Nie wyceniamy po niej i nie sprzedajemy awaryjnie.
    const stare = this.ceny; this.ceny = {};
    for (const [k, p] of Object.entries(rynek.pary)) { p.duch = !!uczciwa[k] && this.obserwacje[k] >= 20 && Math.abs(p.bid / uczciwa[k] - 1) > 0.015 + (p.ask / p.bid - 1) / 2; this.ceny[k] = p.duch && stare[k] ? stare[k] : p.bid; }
    const zlec = this.w.map(v => this.wystaw(v, rynek, uczciwa, t, krach));
    this.kolejka.push({ t, zlec, pary: rynek.pary });
  }

  wartosc(v) { let s = v.gotowka; for (const [k, p] of Object.entries(v.poz)) s += p.ile * (this.ceny[k] || p.ostCena || p.koszt / p.ile) * (1 - this.u.prowizjaRynek); return s; }

  wystaw(v, rynek, uczciwa, t, krach) {
    const u = this.u, wart = this.wartosc(v), d = dzienPL(t);
    if (v.dzien.d !== d) { v.dni.push({ d: v.dzien.d, r: wart / v.dzien.od - 1 }); v.dzien = { d, od: wart }; v.stopDnia = false; }
    if (!v.stopDnia && wart < v.dzien.od * (1 - u.stopDnia)) { v.stopDnia = true; v.alarm = d; }
    v.szczyt = Math.max(v.szczyt, wart); v.dolek = Math.min(v.dolek, wart / v.szczyt - 1);
    const z = {};
    for (const [k, p] of Object.entries(rynek.pary)) {
      const [s, w] = k.split('/'); if (w !== v.waluta || POMIN.test(s)) continue;
      const poza = v.tylko && !v.tylko.includes(s);
      const f = uczciwa[k], poz = v.poz[k]; if (p.duch) continue; if (poz) poz.ostCena = p.bid;
      // awaryjne wyjście po cenie rynkowej
      if (poz && (p.bid * poz.ile < poz.koszt * (1 - u.stopMonety) || t - poz.od > u.maksGodzin * 3600e3)) { this.sprzedaj(v, k, poz.ile, p.bid, t, true); continue; }
      if (!f || this.obserwacje[k] < 20) continue;
      const e = v.prog / 1e4, o = {};
      const spread = p.ask / p.bid - 1;
      if (!poza && !krach && !v.stopDnia && p.obrot >= u.minObrot && spread < u.maksSpread && Math.abs(this.baza[k]) < u.maksRozjazd) {
        const b = krokW(Math.min(p.bid + p.krok, f * (1 - e)), p.krok, false);
        if (b >= p.bid && b < p.ask) o.kup = b; // tylko gdy bylibyśmy pierwsi albo na równi
      }
      if (poz) {
        const stara = t - poz.od > u.znizkaPoGodz * 3600e3;
        const a = krokW(Math.max(p.ask - p.krok, f * (1 + (stara ? 0 : e))), p.krok, true);
        if (a <= p.ask && a > p.bid) o.sprzedaj = a;
      }
      if (o.kup || o.sprzedaj) z[k] = o;
    }
    return z;
  }

  transakcja(q, x) {
    const p = q.pary[x.para]; if (!p) return;
    // lista transakcji miesza księgę UE i brytyjską: liczymy tylko te, które pasują do europejskiej
    if (zUK(p, x.cena)) return;
    this.w.forEach((v, i) => {
      const o = q.zlec[i][x.para]; if (!o) return;
      const kw = x.cena * x.ile * this.u.udzial;
      if (o.kup && x.cena < o.kup) {
        const poz = v.poz[x.para], lim = this.wartosc(v) * this.u.naMonete /* od bieżącej wartości: zysk pracuje dalej */ - (poz?.koszt || 0), k = Math.min(kw, lim, v.gotowka);
        if (k < 0.2) return;
        const n = v.poz[x.para] ??= { ile: 0, koszt: 0, od: x.t }; n.ile += k / o.kup; n.koszt += k; v.gotowka -= k; v.kupna++; v.obrot += k;
        (v.monety[x.para] ??= { wynik: 0, n: 0 }).n++;
        this.zapisz(v, [x.t, x.para, 'K', o.kup, k, 0]);
      } else if (o.sprzedaj && x.cena > o.sprzedaj && v.poz[x.para]) this.sprzedaj(v, x.para, Math.min(v.poz[x.para].ile, kw / o.sprzedaj), o.sprzedaj, x.t, false);
    });
  }

  sprzedaj(v, k, ile, cena, t, awar) {
    const p = v.poz[k]; if (!p) return;
    if ((p.ile - ile) * cena < 0.2) ile = p.ile;
    const kw = ile * cena * (1 - (awar ? this.u.prowizjaRynek : this.u.prowizjaLimit)), koszt = p.koszt * ile / p.ile, zysk = kw - koszt;
    p.ile -= ile; p.koszt -= koszt; if (p.ile <= 1e-12) delete v.poz[k];
    v.gotowka += kw; v.obrot += kw; if (awar) v.awaryjne++; else v.sprzedaze++;
    const m = v.monety[k] ??= { wynik: 0, n: 0 }; m.wynik += zysk; m.n++;
    this.zapisz(v, [t, k, awar ? 'A' : 'S', cena, kw, zysk]);
  }
  zapisz(v, r) { v.ostatnie.push(r); if (v.ostatnie.length > 60) v.ostatnie.shift(); }
}

export function podsumuj(v, wart) {
  const m = Object.entries(v.monety).map(([k, x]) => { const p = v.poz[k]; return [k, x.wynik + (p ? p.ile * (p.ostCena || 0) - p.koszt : 0), x.n]; }).sort((a, b) => b[1] - a[1]);
  const zysk = wart - v.kapital;
  return { zysk, pct: zysk / v.kapital, bezNajlepszej: zysk - Math.max(0, m[0]?.[1] || 0), najlepsza: m[0] || null, najgorsza: m.at(-1) || null, wMonetach: 1 - v.gotowka / wart, monet: m.length };
}
