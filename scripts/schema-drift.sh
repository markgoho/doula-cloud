#!/usr/bin/env bash
# Compares the deployed schema with the one this checkout's migrations build
# from empty in version order, and exits non-zero when they differ (#4105).
# Two migrations that replace one function can reach the deployed database in
# the opposite order to their versions, and no test sees it.
#
# It only reads the deployed database. This repository's logs are public:
# print no part of MIGRATE_DSN.
#
# Required env vars:
#   INSTANCE_CONNECTION_NAME  Cloud SQL instance, as for migrate.sh
#   MIGRATE_DSN               postgres://user:pass@_/dbname, host unused
#   POSTGRES_IMAGE            the image internal/testdb uses
#
# The defaults of PROXY_PORT and LOCAL_PORT are free on a CI runner.
set -euo pipefail

: "${INSTANCE_CONNECTION_NAME:?must be set, e.g. doula-cloud:us-central1:doula-cloud-pg}"
: "${MIGRATE_DSN:?must be set}"
: "${POSTGRES_IMAGE:?must be set, e.g. docker.io/library/postgres:16-alpine}"
PROXY_PORT="${PROXY_PORT:-5432}"
LOCAL_PORT="${LOCAL_PORT:-5433}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
API_DIR="$SCRIPT_DIR/../api"

without_scheme="${MIGRATE_DSN#postgres://}"
userpass="${without_scheme%%@*}"
db_user="${userpass%%:*}"
url_pass="${userpass#*:}"
url_escapes="${url_pass//\\/\\\\}"
printf -v db_pass '%b' "${url_escapes//%/\\x}"
db_name="${without_scheme##*/}"
db_name="${db_name%%\?*}"
if [ "${GITHUB_ACTIONS:-}" = true ]; then
	echo "::add-mask::$url_pass"
	echo "::add-mask::$db_pass"
fi

work="$(mktemp -d)"
container=""
# shellcheck source=scripts/cloud-sql-proxy.sh
source "$SCRIPT_DIR/cloud-sql-proxy.sh"
cleanup() {
	stop_cloud_sql_proxy
	[ -z "$container" ] || docker rm -f "$container" >/dev/null 2>&1 || true
	rm -rf "$work"
}
trap cleanup EXIT

# The same login name on both sides, so a grant that names the owner reads
# the same in both dumps.
container="$(docker run -d --network host --tmpfs /var/lib/postgresql/data \
	-e POSTGRES_USER="$db_user" -e POSTGRES_DB="$db_name" -e POSTGRES_HOST_AUTH_METHOD=trust \
	"$POSTGRES_IMAGE" -p "$LOCAL_PORT" -c listen_addresses=127.0.0.1 -c fsync=off)"
start_cloud_sql_proxy "$PROXY_PORT" "$INSTANCE_CONNECTION_NAME"

ready=false
for _ in $(seq 1 30); do
	if docker exec "$container" pg_isready -q -h 127.0.0.1 -p "$LOCAL_PORT"; then
		ready=true
		break
	fi
	sleep 1
done
if [ "$ready" != true ]; then
	echo "schema-drift.sh: the local Postgres did not become ready within 30s" >&2
	exit 1
fi

echo "schema-drift.sh: applying this checkout's migrations from empty..."
if ! (cd "$API_DIR" && go tool goose postgres \
	"postgres://${db_user}@127.0.0.1:${LOCAL_PORT}/${db_name}?sslmode=disable" \
	-dir=db/migrations up) >"$work/goose.log" 2>&1; then
	tail -n 20 "$work/goose.log" >&2
	exit 1
fi

mapfile -t dump_args <"$API_DIR/internal/schemadrift/pg_dump.args"

# read_only <port> <program> [args...]
read_only() {
	local port="$1" program="$2"
	shift 2
	PGPASSWORD="$db_pass" PGOPTIONS="-c default_transaction_read_only=on" \
		docker exec -e PGPASSWORD -e PGOPTIONS "$container" \
		"$program" -h 127.0.0.1 -p "$port" -U "$db_user" -d "$db_name" "$@"
}

echo "schema-drift.sh: reading both schemas..."
read_only "$PROXY_PORT" pg_dump "${dump_args[@]}" >"$work/deployed.sql"
read_only "$LOCAL_PORT" pg_dump "${dump_args[@]}" >"$work/from-empty.sql"

# Built and not `go run`, which exits 1 for every failure: here 1 is a
# difference and 2 is a dump that could not be read.
(cd "$API_DIR" && go build -o "$work/schemadrift" ./tools/schemadrift)
status=0
"$work/schemadrift" "$work/deployed.sql" "$work/from-empty.sql" || status=$?
[ "$status" -eq 1 ] || exit "$status"

applied="SELECT version_id FROM goose_db_version WHERE is_applied AND version_id > 0 ORDER BY version_id::text COLLATE \"C\""
read_only "$PROXY_PORT" psql -At -c "$applied" >"$work/deployed.versions"
read_only "$LOCAL_PORT" psql -At -c "$applied" >"$work/from-empty.versions"
newer="$(LC_ALL=C comm -23 "$work/deployed.versions" "$work/from-empty.versions" | paste -sd ' ')"
if [ -n "$newer" ]; then
	echo "::error::The deployed database has applied migrations this commit does not hold: ${newer}. If a later trunk run has migrated since, read that run instead of this one."
fi
echo "::error::The deployed schema differs from the one the tests use. The objects are listed above; docs/testing/api.md, \"When the deployed schema differs\", says what to do."
exit "$status"
