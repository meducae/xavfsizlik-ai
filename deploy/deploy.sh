#!/usr/bin/env bash
# Build the frontend and publish it to https://xray.86-106-181-114.sslip.io/
#   ./deploy/deploy.sh            build + upload + (re)start voqea-web
# Needs the SSH key that already reaches the server (no passwords).
set -euo pipefail

SERVER="${VOQEA_SERVER:-root@86.106.181.114}"
KEY="${VOQEA_SSH_KEY:-$HOME/.ssh/joshqin_deploy}"
REMOTE=/opt/voqea
URL="https://xray.86-106-181-114.sslip.io"
HERE="$(cd "$(dirname "$0")" && pwd)"
SSH=(ssh -i "$KEY" -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=10 "$SERVER")

(cd "$HERE/../frontend" && npm run build)

"${SSH[@]}" "mkdir -p $REMOTE && rm -rf $REMOTE/site.next && mkdir -p $REMOTE/site.next"
tar -C "$HERE/../frontend/dist" -czf - . | "${SSH[@]}" "tar -C $REMOTE/site.next -xzf -"
tar -C "$HERE" -czf - Caddyfile compose.yml | "${SSH[@]}" "tar -C $REMOTE -xzf -"

"${SSH[@]}" bash -s <<EOF
set -euo pipefail
cd $REMOTE
docker run --rm -v $REMOTE/Caddyfile:/etc/caddy/Caddyfile:ro caddy:2 caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null
rm -rf site.prev
[ -d site ] && mv site site.prev
mv site.next site
# the bind mount follows the old directory after the swap, so recreate
docker compose -f compose.yml up -d --force-recreate
EOF

code=$(curl -s -o /dev/null -w "%{http_code}" "$URL/command")
echo "$URL/command -> $code"
