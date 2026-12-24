// Czy na rynek krypto dopływają dolary: łączna ilość stablecoinów (DefiLlama) dziś względem 30 dni temu.
// Test 2019–2026: KUP tylko przy dopływie dawał wyższy zysk i mniejszy najgłębszy spadek portfela.
export function policz(lista) { // [{date (s), totalCirculatingUSD:{peggedUSD}}], tylko pełne dni
  const m = new Map(lista.map(x => [Math.floor(x.date / 86400), x.totalCirculatingUSD?.peggedUSD || 0]));
  const d = Math.max(...m.keys()) - 1, a = m.get(d), b = m.get(d - 30);
  return a > 1e9 && b > 1e9 ? { ok: a / b > 1, zmiana: a / b - 1, dzien: d * 864e5 } : null;
}
let ost = null, kiedy = 0;
export async function doplyw() {
  if (Date.now() - kiedy > (ost ? 3 * 3600e3 : 10 * 60e3)) {
    kiedy = Date.now();
    try { const r = await fetch('https://stablecoins.llama.fi/stablecoincharts/all', { signal: AbortSignal.timeout(20000) }); if (r.ok) ost = policz(await r.json()) || ost; else console.warn('dopływ', r.status); } catch (e) { console.warn('dopływ:', e.message); }
  }
  return ost && Date.now() - ost.dzien < 7 * 864e5 ? ost : null; // brak świeżych danych = warunku nie sprawdzamy
}
