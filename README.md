# Sygnał

PWA, która mówi, kiedy kupić i kiedy sprzedać kryptowaluty dostępne w Revolucie. Sygnały wynikają z backtestu na 63 najpłynniejszych monetach z Revolut X, z opłatami Revoluta.

- **KUP**: Bitcoin nad rosnącą średnią 200-dniową, moneta nad swoją 200-dniówką i dzienne zamknięcie na 50-dniowym szczycie.
- **SPRZEDAJ**: zamknięcie pod stopem kroczącym (szczyt od zakupu minus 4×ATR; stop startowy: zakup minus 2,5×ATR).
- Dane: publiczne API Binance (`data-api.binance.vision`), kurs USD/PLN z CoinGecko.
- `tools/build-stats.mjs`: pełny backtest, zapisuje `stats.json` (co poniedziałek przez GitHub Actions).
- `serwer/`: serwer na VPS (Node 24, bez bibliotek). Przechowuje pozycje z aplikacji, pozycje sprawdza co minutę, rynek co 5 minut, a wiadomości wysyła na WhatsApp przez Gońca (kanał `sygnal`).
  Instalacja i aktualizacja: `curl -fsSL https://raw.githubusercontent.com/lewym90/sygnal/main/serwer/install.sh | sudo bash`

To nie jest porada inwestycyjna.
