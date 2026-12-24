# shellcheck shell=bash
# Sourced by migrate.sh and schema-drift.sh, the two scripts that reach
# Cloud SQL through the Auth Proxy.

CLOUD_SQL_PROXY_PID=""

# start_cloud_sql_proxy <port> <instance connection name>
start_cloud_sql_proxy() {
	local port="$1" instance="$2"
	if ! command -v cloud-sql-proxy >/dev/null 2>&1; then
		echo "cloud-sql-proxy not found on PATH" >&2
		echo "install it: https://cloud.google.com/sql/docs/postgres/sql-proxy#install" >&2
		return 1
	fi

	cloud-sql-proxy --port "$port" "$instance" &
	CLOUD_SQL_PROXY_PID=$!

	echo "waiting for Cloud SQL Auth Proxy on 127.0.0.1:$port ..."
	for _ in $(seq 1 30); do
		if (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null; then
			return 0
		fi
		sleep 1
	done
	echo "Cloud SQL Auth Proxy did not become ready within 30s" >&2
	return 1
}

stop_cloud_sql_proxy() {
	[ -n "$CLOUD_SQL_PROXY_PID" ] || return 0
	kill "$CLOUD_SQL_PROXY_PID" 2>/dev/null || true
	wait "$CLOUD_SQL_PROXY_PID" 2>/dev/null || true
}
