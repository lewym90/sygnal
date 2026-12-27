// Panika całego rynku: co najmniej 25% z 40 największych monet spadło w dobę o ponad 15%.
// Kupno 10 największych i sprzedaż po 48 h. Test 2023–2026 (z upadłymi monetami, po kosztach): 26 razy, średnio +2,9%, 19 na plusie, najgorzej −7%; w samym 2025 tylko +0,3%.
// Lata 2019–2022, nieużyte przy wyborze (świece dzienne): 16 razy, średnio +4,5%, 62% na plusie, najgorzej −15%, rok 2022 na minusie. Spadek pojedynczej monety nic takiego nie daje.
export const PANIKA = { spadek: 0.15, udzial: 0.25, minObrot: 3e6, najw: 40, minMonet: 30, ile: 10, trzymaj: 48 * 3600e3 };
const POMIN = /^(USDC|USDT|EUR|EURI|EURC|DAI|PYUSD|RLUSD|USDG|USDS|FDUSD|TUSD|USD1|USDE|XUSD|BFUSD|USDP|AEUR|GBP|AUD|TRY|PAXG|XAUT|WBTC|WBETH|BNSOL)$|(UP|DOWN|BULL|BEAR)$/;
export function policzPanike(t24, naRevolucie, t = Date.now()) {
  const m = t24.filter(x => x.symbol.endsWith('USDT') && t - x.closeTime < 3600e3 && +x.quoteVolume > PANIKA.minObrot && +x.lastPrice > 0).map(x => ({ s: x.symbol.slice(0, -4), cena: +x.lastPrice, zm: +x.priceChangePercent / 100, obrot: +x.quoteVolume })).filter(x => !POMIN.test(x.s) || x.s === 'JUP').sort((a, b) => b.obrot - a.obrot), n = m.slice(0, PANIKA.najw);
  const udzial = n.length >= PANIKA.minMonet ? n.filter(x => x.zm < -PANIKA.spadek).length / n.length : 0;
  return { t, n: n.length, udzial, jest: udzial >= PANIKA.udzial, monety: m.filter(x => naRevolucie.has(x.s)).slice(0, PANIKA.ile), ceny: Object.fromEntries(m.map(x => [x.s, x.cena])) };
}
let ost = null, kiedy = 0;
export async function panika(naRevolucie) { // null, gdy brak świeżych danych
  if (Date.now() - kiedy > 4 * 60e3) {
    kiedy = Date.now();
    try { const r = await fetch('https://data-api.binance.vision/api/v3/ticker/24hr?type=FULL', { signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error('Binance ' + r.status); ost = policzPanike(await r.json(), naRevolucie); } catch (e) { console.warn('panika:', e.message); }
  }
  return ost && Date.now() - ost.t < 15 * 60e3 ? ost : null;
}
