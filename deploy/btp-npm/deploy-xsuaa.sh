#!/usr/bin/env bash
# deploy-xsuaa.sh — deploy the npm wrapper to SAP BTP Cloud Foundry WITH XSUAA,
# in one command, from this folder. Idempotent: run it again to upgrade.
#
#   1. cf push --no-start         creates/updates the app and its route
#   2. redirect URI               derived from the app's first route, written to
#                                 a temporary copy of xs-security.json
#   3. XSUAA service              created, or updated if it already exists
#   4. binding                    app ⇄ service
#   5. DCR_SIGNING_SECRET         generated once, kept on later runs
#   6. cf start                   stages and starts with the binding in place
#
# Prerequisites: cf CLI v8+ (logged in, org/space targeted), node, openssl.
# Leave the `services:` block of manifest.yml commented: this script binds.
#
# Settings (environment variables):
#   APP_NAME       app name, must match manifest.yml        (default: rosa)
#   XSUAA_SERVICE  XSUAA service instance name               (default: rosa-xsuaa)
#   XSUAA_PLAN     XSUAA service plan                        (default: application)
#   PUBLIC_URL     public origin, if not the app's first route
#                  (e.g. a custom domain: https://rosa.company.com)

set -euo pipefail
cd "$(dirname "$0")"

APP_NAME="${APP_NAME:-rosa}"
XSUAA_SERVICE="${XSUAA_SERVICE:-rosa-xsuaa}"
XSUAA_PLAN="${XSUAA_PLAN:-application}"

for bin in cf node openssl; do
  command -v "$bin" >/dev/null || { echo "error: '$bin' not found in PATH" >&2; exit 1; }
done

step() { printf '\n==> %s\n' "$*"; }

step "Pushing $APP_NAME (not started yet)"
cf push "$APP_NAME" --no-start

if [ -n "${PUBLIC_URL:-}" ]; then
  origin="${PUBLIC_URL%/}"
else
  # Capture first, then parse: a reader that stops early would break the
  # pipeline under pipefail.
  app_info="$(cf app "$APP_NAME")"
  route="$(awk -F': *' '/^routes:/ {print $2}' <<<"$app_info" | head -n1 | cut -d, -f1 | tr -d '[:space:]')"
  if [ -z "$route" ]; then
    echo "error: $APP_NAME has no route; map one or set PUBLIC_URL" >&2
    exit 1
  fi
  origin="https://$route"
fi
callback="$origin/oauth/callback"
echo "OAuth callback: $callback"

security="$(mktemp)"
trap 'rm -f "$security"' EXIT
node -e '
  const fs = require("fs");
  const [src, dst, cb] = process.argv.slice(1);
  const cfg = JSON.parse(fs.readFileSync(src, "utf8"));
  cfg["oauth2-configuration"] = { ...cfg["oauth2-configuration"], "redirect-uris": [cb] };
  fs.writeFileSync(dst, JSON.stringify(cfg, null, 2) + "\n");
' xs-security.json "$security" "$callback"

if cf service "$XSUAA_SERVICE" >/dev/null 2>&1; then
  step "Updating XSUAA service $XSUAA_SERVICE"
  cf update-service "$XSUAA_SERVICE" -c "$security" --wait
else
  step "Creating XSUAA service $XSUAA_SERVICE ($XSUAA_PLAN)"
  cf create-service xsuaa "$XSUAA_PLAN" "$XSUAA_SERVICE" -c "$security" --wait
fi

step "Binding $XSUAA_SERVICE to $APP_NAME"
cf bind-service "$APP_NAME" "$XSUAA_SERVICE" --wait

app_env="$(cf env "$APP_NAME")"
if grep -q '^DCR_SIGNING_SECRET:' <<<"$app_env"; then
  step "DCR_SIGNING_SECRET already set — kept"
else
  step "Generating DCR_SIGNING_SECRET"
  cf set-env "$APP_NAME" DCR_SIGNING_SECRET "$(openssl rand -base64 48)" >/dev/null
fi

step "Starting $APP_NAME"
cf start "$APP_NAME"

step "Done — MCP endpoint: $origin/mcp"
