#!/bin/sh
# Lend this Mac's knee reader to servers elsewhere, at a public HTTPS address (D-046). Safe to re-run.
#   sh mri/serve/setup.sh              reader, token, service, public address
#   sh mri/serve/setup.sh --no-funnel  everything but the public address (for another tunnel: README.md here)
# Needs node 20 or newer, uv, and for the address Tailscale signed in on this Mac.
set -eu
HERE=$(cd "$(dirname "$0")" && pwd)
MRI=$(dirname "$HERE")
ROOT=$(dirname "$MRI")
PORT=${MRI_READER_PORT:-8790}
LABEL=dev.bodyexplained.mri-reader
NODE=$(command -v node || true)
[ -n "$NODE" ] || { echo "setup.sh needs node (brew install node)" >&2; exit 1; }

sh "$MRI/knee/setup.sh"

# The token is this machine's own secret: written to the gitignored .env, never printed.
ENV=$ROOT/.env
if ! grep -q '^MRI_READER_TOKEN=.\{32,\}' "$ENV" 2>/dev/null; then
    touch "$ENV"; chmod 600 "$ENV"
    grep -v '^MRI_READER_TOKEN=' "$ENV" > "$ENV.part" || true
    printf 'MRI_READER_TOKEN=%s\n' "$(openssl rand -hex 32)" >> "$ENV.part"
    mv "$ENV.part" "$ENV"; chmod 600 "$ENV"
    echo "token written to $ENV" >&2
fi

# launchd keeps the service up across crashes and logins; caffeinate keeps the Mac awake while it runs.
PLIST=$HOME/Library/LaunchAgents/$LABEL.plist
mkdir -p "$HOME/Library/LaunchAgents" "$ROOT/logs"
cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array>
    <string>/usr/bin/caffeinate</string><string>-is</string>
    <string>$NODE</string><string>$HERE/server.mjs</string>
  </array>
  <key>WorkingDirectory</key><string>$ROOT</string>
  <key>EnvironmentVariables</key><dict><key>MRI_READER_PORT</key><string>$PORT</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>$ROOT/logs/mri-reader.log</string>
  <key>StandardErrorPath</key><string>$ROOT/logs/mri-reader.log</string>
</dict></plist>
EOF
ME=$(id -u)
launchctl bootout "gui/$ME/$LABEL" 2>/dev/null || launchctl bootout "user/$ME/$LABEL" 2>/dev/null || true
# Without a desktop session (a Mac reached only over ssh) there is no gui domain: the user domain runs it as well.
launchctl bootstrap "gui/$ME" "$PLIST" 2>/dev/null || launchctl bootstrap "user/$ME" "$PLIST"

i=0
until curl -sf "http://127.0.0.1:$PORT/api/health" >/dev/null; do
    i=$((i + 1))
    [ "$i" -lt 20 ] || { echo "the service did not start: see $ROOT/logs/mri-reader.log" >&2; exit 1; }
    sleep 0.5
done
echo "service up: http://127.0.0.1:$PORT (log: $ROOT/logs/mri-reader.log)" >&2

[ "${1:-}" != "--no-funnel" ] || exit 0
TS=$(command -v tailscale || true)
[ -n "$TS" ] || TS=/Applications/Tailscale.app/Contents/MacOS/Tailscale
[ -x "$TS" ] || { echo "no tailscale on this Mac: use another tunnel (README.md here)" >&2; exit 1; }
# The first time, Tailscale prints a link to allow Funnel for this machine and waits until it is opened.
"$TS" funnel --bg "$PORT"
"$TS" funnel status
echo "On the server that borrows the reader, set MRI_REMOTE_URL to the https address above and MRI_REMOTE_TOKEN to this machine's MRI_READER_TOKEN." >&2
