#!/usr/bin/env bash
# Applies pending goose migrations to Cloud SQL through the Cloud SQL Auth
# Proxy. Intended as a blocking pre-deploy step: a non-zero exit here must
# stop the deploy.
#
# Required env vars:
#   INSTANCE_CONNECTION_NAME  Cloud SQL instance, e.g. doula-cloud:us-central1:doula-cloud-pg
#   DB_USER                   Postgres role to connect as
#   DB_PASS                   Password for DB_USER
#   DB_NAME                   Database to migrate
#
# The Cloud SQL instance itself is not yet provisioned (see ticket #48
# discussion) — this script is the mechanism, ready to point at a real
# instance connection name once one exists. Until then it is exercised in
# CI against a local Postgres instead (see .github/workflows/ci.yml), which
# proves goose + the migration files work; it does not prove Cloud SQL
# reachability, which needs a real instance and GCP credentials.
set -euo pipefail

: "${INSTANCE_CONNECTION_NAME:?must be set, e.g. doula-cloud:us-central1:doula-cloud-pg}"
: "${DB_USER:?must be set}"
: "${DB_PASS:?must be set}"
: "${DB_NAME:?must be set}"

PROXY_PORT="${PROXY_PORT:-5432}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
API_DIR="$SCRIPT_DIR/../api"

# shellcheck source=scripts/cloud-sql-proxy.sh
source "$SCRIPT_DIR/cloud-sql-proxy.sh"
trap stop_cloud_sql_proxy EXIT
start_cloud_sql_proxy "$PROXY_PORT" "$INSTANCE_CONNECTION_NAME"

DSN="postgres://${DB_USER}:${DB_PASS}@127.0.0.1:${PROXY_PORT}/${DB_NAME}?sslmode=disable"

echo "migrate.sh: applying goose migrations..."
(cd "$API_DIR" && go tool goose postgres "$DSN" -dir=db/migrations -allow-missing up)
echo "migrate.sh: migrations applied."
