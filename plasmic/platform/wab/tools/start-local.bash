#!/usr/bin/env bash
# Starts Studio locally: database in Docker, app and project sync on the host.
# Usage: bash tools/start-local.bash   (stop with Ctrl+C)
set -euo pipefail
cd "$(dirname "$0")/.."

source "$HOME/.nvm/nvm.sh"
nvm use 22 >/dev/null

docker info >/dev/null 2>&1 || open -a Docker
until docker info >/dev/null 2>&1; do sleep 2; done
docker compose -f ../../docker-compose.yml up -d --wait plasmic-db

export DATABASE_URI=postgres://wab:SEKRET@localhost:5432/wab
export WAB_DBPASSWORD=SEKRET
export NODE_ENV=development
export pnpm_config_verify_deps_before_run=false

# Unusual ports so that other local projects do not collide with Studio.
export PORT=47831
export BACKEND_PORT=47832
export HOSTSERVER_PORT=47833
export REACT_APP_PUBLIC_URL="http://localhost:$PORT"
export CODEGEN_HOST="http://localhost:$PORT"
export INTEGRATIONS_HOST="http://localhost:$PORT"
echo "Studio: http://localhost:$PORT"

exec node_modules/.bin/concurrently --names frontend,host,api,sync \
  'pnpm start' \
  'pnpm host-server' \
  'pnpm backend' \
  'node tools/sync-projects.mjs --watch'
