// Średnia cena, po której kupili swoje bitcoiny wszyscy posiadacze (Coin Metrics, dane z sieci Bitcoina: cena / MVRV).
// Gdy BTC kosztuje mniej, jest w „strefie dołka”. Test 2011–2026: raty kupowane tylko wtedy ani razu na 7 spadków nie wyszły gorzej niż czekanie na sygnał KUP.
export const RAT = 20, CO_DNI = 7;
export function policz(dane) { // [{time, PriceUSD, CapMVRVCur}] -> { srednia, dzien, seria: [[dzień, średnia cena]] }
  const seria = dane.map(x => [Date.parse(x.time.slice(0, 10) + 'T00:00:00Z'), +x.PriceUSD / +x.CapMVRVCur]).filter(x => x[0] > 0 && x[1] > 100 && x[1] < 1e7).map(([t, v]) => [t, Math.round(v)]);
  return seria.length ? { srednia: seria.at(-1)[1], dzien: seria.at(-1)[0], seria } : null;
}
let ost = null, kiedy = 0;
export async function dolek() {
  if (Date.now() - kiedy > (ost ? 3 * 3600e3 : 10 * 60e3)) {
    kiedy = Date.now();
    try {
      const od = new Date(Date.now() - 1100 * 864e5).toISOString().slice(0, 10), r = await fetch('https://community-api.coinmetrics.io/v4/timeseries/asset-metrics?assets=btc&metrics=PriceUSD,CapMVRVCur&frequency=1d&page_size=2000&start_time=' + od, { signal: AbortSignal.timeout(20000) });
      if (r.ok) ost = policz((await r.json()).data || []) || ost; else console.warn('dołek', r.status);
    } catch (e) { console.warn('dołek:', e.message); }
  }
  return ost && Date.now() - ost.dzien < 6 * 864e5 ? ost : null; // brak świeżych danych = nie podpowiadamy
}
