// Zegar odporny na zły czas serwera (np. po zamrożeniu maszyny): czas z giełdy + zegar monotoniczny.
// Gdy zegar systemu różni się o ponad 3 s, Date.now() w całej usłudze zwraca czas giełdy.
const systemowy = Date.now.bind(Date);
let baza = null, trwa = null, ostrzezenie = false;
const prawdziwy = () => baza ? baza.t + performance.now() - baza.p : systemowy();
export const przesuniecie = () => { const d = prawdziwy() - systemowy(); return Math.abs(d) > 3000 ? Math.round(d) : 0; };
Date.now = () => { const s = systemowy(), p = prawdziwy(); return Math.abs(p - s) > 3000 ? Math.round(p) : s; };
export function synchronizuj() {
  return trwa ??= (async () => {
    try {
      const a = performance.now(), r = await fetch('https://data-api.binance.vision/api/v3/time', { signal: AbortSignal.timeout(8000) }), t = (await r.json()).serverTime, b = performance.now();
      if (t > 1.7e12 && b - a < 5000) baza = { t: t + (b - a) / 2, p: b };
      const d = przesuniecie(); if (!!d !== ostrzezenie) { ostrzezenie = !!d; console.warn(d ? `zegar serwera przesunięty o ${(d / 3600e3).toFixed(2)} h, używam czasu z giełdy` : 'zegar serwera znów poprawny'); }
    } catch (e) { console.warn('zegar:', e.message); } finally { trwa = null; }
  })();
}
await synchronizuj();
setInterval(synchronizuj, 30e3).unref();
