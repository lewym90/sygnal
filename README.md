# Sygnał

PWA, która mówi, kiedy kupić i kiedy sprzedać kryptowaluty dostępne w Revolucie. Sygnały wynikają z backtestu na 28 monetach od 2018 roku, z opłatami Revoluta.

- **KUP**: Bitcoin nad rosnącą średnią 200-dniową, moneta nad swoją 200-dniówką i dzienne zamknięcie na 50-dniowym szczycie.
- **SPRZEDAJ**: zamknięcie pod stopem kroczącym (szczyt od zakupu minus 3×ATR; stop startowy: zakup minus 2,5×ATR).
- Dane: publiczne API Binance (`data-api.binance.vision`), kurs USD/PLN z CoinGecko.
- `tools/build-stats.mjs`: pełny backtest, zapisuje `stats.json` (co poniedziałek przez GitHub Actions).
- `tools/watch.mjs`: co ~10 min (GitHub Actions) pilnuje pozycji z `positions.json` i rynku, wysyła wiadomości na WhatsApp przez Gońca (sekrety `GONIEC_URL`, `GONIEC_KLUCZ`). Aplikacja zapisuje `positions.json` tokenem użytkownika.

To nie jest porada inwestycyjna.
