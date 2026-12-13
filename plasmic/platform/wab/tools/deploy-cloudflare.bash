#!/usr/bin/env bash
# Builds the Studio frontend and deploys it to Cloudflare Workers (static assets).
# Usage: STUDIO_URL=https://karno-studio.ksk061403.workers.dev bash tools/deploy-cloudflare.bash
# Frontend only: the API server and database are not deployed.
set -euo pipefail
cd "$(dirname "$0")/.."
STUDIO_URL="${STUDIO_URL:-https://karno-studio.ksk061403.workers.dev}"

rm -rf build
PUBLIC_URL="$STUDIO_URL" STATIC_URL="$STUDIO_URL" \
  POSTHOG_API_KEY=disabled POSTHOG_HOST="$STUDIO_URL" POSTHOG_REVERSE_PROXY_HOST="$STUDIO_URL" \
  SENTRY_DSN=disabled SENTRY_ORG_ID=disabled SENTRY_PROJECT_ID=disabled \
  STRIPE_PUBLISHABLE_KEY=disabled \
  NODE_OPTIONS=--max-old-space-size=16384 pnpm build

printf '*.map\n*.hot-update.*\n' > build/.assetsignore
npx -y wrangler@latest deploy
