#!/usr/bin/env bash
# Instaluje (albo aktualizuje) serwer Sygnału obok istniejących aplikacji.
# Dodaje tylko: /opt/sygnal (własny Node + kod), /var/lib/sygnal (pozycje i stan), /etc/sygnal.env,
# użytkownika systemowego sygnal, usługi sygnal i sygnal-bot oraz własną trasę /etc/caddy/conf.d/sygnal.caddy.
# Z Gońca korzysta tylko przez jego polecenie: zakłada kanał „sygnal” (grupa WhatsApp „Sygnał”). Gońca nie zmienia.
# Uruchomienie: curl -fsSL https://raw.githubusercontent.com/lewym90/sygnal/main/serwer/install.sh | sudo bash
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
DIR=/opt/sygnal
DANE=/var/lib/sygnal
ENVF=/etc/sygnal.env

[ "$(id -u)" -eq 0 ] || { echo "Uruchom jako root (sudo)."; exit 1; }
command -v caddy >/dev/null || { echo "STOP: ten skrypt wymaga działającego Caddy."; exit 2; }
CF=/etc/caddy/Caddyfile
grep -q 'conf.d' "$CF" || { echo "STOP: Caddyfile nie wczytuje conf.d. Nic nie zmieniam."; exit 2; }
IP=$(curl -4fsS https://api.ipify.org)
HOST="${IP//./-}.sslip.io"
mkdir -p "$DIR" "$DANE"

# --- port: raz wybrany zostaje w /etc/sygnal.env ---
if [ -f "$ENVF" ] && grep -q '^PORT=' "$ENVF"; then PORT=$(grep '^PORT=' "$ENVF" | cut -d= -f2)
else
  PORT=18960
  while ss -ltnH "( sport = :$PORT )" | grep -q .; do PORT=$((PORT+1)); done
fi

# --- własny Node 24 (nie dotyka systemowego ani innych aplikacji) ---
case "$(uname -m)" in x86_64) ARCH=x64 ;; aarch64|arm64) ARCH=arm64 ;; *) echo "STOP: nieznany procesor $(uname -m)"; exit 2 ;; esac
NODE="$DIR/node/bin/node"
if [ ! -x "$NODE" ] || [ "$("$NODE" -p 'process.versions.node.split(".")[0]')" -lt 24 ]; then
  echo "Pobieram Node.js 24 (tylko dla Sygnału)..."
  TMPN=$(mktemp -d)
  curl -fsSL https://nodejs.org/dist/latest-v24.x/SHASUMS256.txt -o "$TMPN/SUMS"
  FILE=$(grep -o "node-v[0-9.]*-linux-$ARCH.tar.xz" "$TMPN/SUMS" | head -1)
  curl -fsSL "https://nodejs.org/dist/latest-v24.x/$FILE" -o "$TMPN/$FILE"
  (cd "$TMPN" && grep " $FILE\$" SUMS | sha256sum -c - >/dev/null) || { echo "STOP: suma kontrolna Node się nie zgadza."; exit 2; }
  rm -rf "$DIR/node"; mkdir -p "$DIR/node"
  tar -xJf "$TMPN/$FILE" -C "$DIR/node" --strip-components=1
  rm -rf "$TMPN"
fi
echo "Node: $("$NODE" -v)"

# --- kod z GitHuba ---
echo "Pobieram najnowszą wersję z GitHuba..."
TMP=$(mktemp -d)
curl -fsSL https://codeload.github.com/lewym90/sygnal/tar.gz/main | tar -xz -C "$TMP"
rm -rf "$DIR/app"; mkdir -p "$DIR/app/serwer"
cp "$TMP"/sygnal-main/engine.js "$TMP"/sygnal-main/coins.js "$DIR/app/"
cp "$TMP"/sygnal-main/serwer/*.mjs "$TMP"/sygnal-main/serwer/install.sh "$DIR/app/serwer/"
echo '{"type":"module"}' > "$DIR/app/package.json"
rm -rf "$TMP"

# --- konto systemowe i dane ---
id sygnal >/dev/null 2>&1 || useradd --system --no-create-home --home-dir "$DANE" --shell /usr/sbin/nologin sygnal
chown -R sygnal:sygnal "$DANE"; chmod 750 "$DANE"

# --- kanał w Gońcu (tylko przez polecenie goniec; Gońca nie zmieniam) ---
GURL=""; GKLUCZ=""
[ -f "$ENVF" ] && { GURL=$(grep '^GONIEC_URL=' "$ENVF" | cut -d= -f2- || true); GKLUCZ=$(grep '^GONIEC_KLUCZ=' "$ENVF" | cut -d= -f2- || true); }
if [ -z "$GKLUCZ" ]; then
  if command -v goniec >/dev/null && [ -f /etc/goniec.env ]; then
    . /etc/goniec.env
    GURL="http://127.0.0.1:${GONIEC_PORT}"
    echo "Zakładam kanał „Sygnał” w Gońcu..."
    WYN=$(goniec kanal sygnal "Sygnał" 2>&1 || true)
    if echo "$WYN" | grep -q 'już istnieje'; then WYN=$(goniec klucz sygnal 2>&1 || true); fi
    GKLUCZ=$(printf '%s' "$WYN" | grep -o '"klucz": *"[^"]*"' | head -1 | sed 's/.*"klucz": *"\([^"]*\)"/\1/' || true)
    [ -n "$GKLUCZ" ] || echo "UWAGA: nie udało się założyć kanału w Gońcu ($WYN). Sygnał działa, ale bez WhatsAppa."
  else
    echo "UWAGA: nie widzę Gońca na tym serwerze. Sygnał działa, ale bez WhatsAppa."
  fi
fi
( umask 077; printf 'PORT=%s\nSYGNAL_DANE=%s\nGONIEC_URL=%s\nGONIEC_KLUCZ=%s\n' "$PORT" "$DANE" "$GURL" "$GKLUCZ" > "$ENVF" )

cat > /etc/systemd/system/sygnal.service <<EOF
[Unit]
Description=Sygnał — pilnowanie pozycji krypto i powiadomienia WhatsApp
After=network-online.target goniec.service
[Service]
User=sygnal
Group=sygnal
EnvironmentFile=$ENVF
WorkingDirectory=$DIR/app/serwer
ExecStart=$NODE --no-warnings $DIR/app/serwer/sygnal.mjs
Restart=always
RestartSec=5
NoNewPrivileges=true
ProtectSystem=strict
ReadWritePaths=$DANE
ProtectHome=true
PrivateTmp=true
MemoryMax=400M
[Install]
WantedBy=multi-user.target
EOF

# --- bot na próbę (osobna usługa, wirtualne pieniądze, bez kluczy do Revoluta) ---
cat > /etc/systemd/system/sygnal-bot.service <<EOF
[Unit]
Description=Sygnał — boty na próbę (wirtualne pieniądze)
After=network-online.target goniec.service
[Service]
User=sygnal
Group=sygnal
EnvironmentFile=$ENVF
WorkingDirectory=$DIR/app/serwer
ExecStart=$NODE --no-warnings $DIR/app/serwer/bot.mjs
Restart=always
RestartSec=15
NoNewPrivileges=true
ProtectSystem=strict
ReadWritePaths=$DANE
ProtectHome=true
PrivateTmp=true
MemoryMax=300M
CPUQuota=50%
[Install]
WantedBy=multi-user.target
EOF

# --- polecenie aktualizacji ---
cat > /usr/local/bin/sygnal-aktualizuj <<'EOF'
#!/usr/bin/env bash
curl -fsSL https://raw.githubusercontent.com/lewym90/sygnal/main/serwer/install.sh | bash
EOF
chmod 755 /usr/local/bin/sygnal-aktualizuj

# --- trasa w Caddy: tylko własny plik w conf.d ---
SC=/etc/caddy/conf.d/sygnal.caddy
printf 'handle_path /sygnal-api/* {\n\treverse_proxy 127.0.0.1:%s\n}\n' "$PORT" > "$SC"
chown --reference="$CF" "$SC"; chmod 644 "$SC"
if ! caddy validate --config "$CF" --adapter caddyfile >/dev/null 2>&1; then rm -f "$SC"; echo "STOP: Caddy nie przyjął trasy. Wycofałem ją, nic się nie zmieniło."; exit 2; fi

systemctl daemon-reload
systemctl enable sygnal >/dev/null 2>&1
systemctl restart sygnal
systemctl enable sygnal-bot >/dev/null 2>&1 || true
systemctl restart sygnal-bot || echo "UWAGA: bot na próbę nie wystartował (reszta działa). Dziennik: journalctl -u sygnal-bot -n 30"
if ! systemctl reload caddy; then
  rm -f "$SC"; systemctl reload caddy 2>/dev/null || true
  echo "STOP: Caddy nie przeładował konfiguracji. Wycofałem trasę Sygnału, Twoje aplikacje działają jak wcześniej."; exit 2
fi

sleep 4
echo
if curl -fsS --max-time 20 "https://$HOST/sygnal-api/zdrowie"; then
  echo; echo "Sygnał działa: https://$HOST/sygnal-api"
  if [ -n "$GKLUCZ" ]; then
    goniec test sygnal "✅ Sygnał podłączony. Tu będą przychodzić KUP, UWAGA i SPRZEDAJ." >/dev/null 2>&1 || true
    echo "W WhatsAppie powinna pojawić się grupa „Sygnał” z wiadomością próbną."
  fi
  echo "Aktualizacja w przyszłości: sudo sygnal-aktualizuj"
else
  echo "UWAGA: usługa nie odpowiada. Dziennik: journalctl -u sygnal -n 30"
fi
