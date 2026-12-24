#!/usr/bin/env bash
# Start a GoByte Core regtest node (and one peer) with some history and the Insight backend on top of it, run the
# given command, then stop both.
#
#   GOBYTED=/path/to/gobyted ./test/regtest.sh npm test
#
# Needs curl, Node.js, and Python 3 with the gobyte_hash module.
# The command gets INSIGHT_URL, GOBYTE_RPC_URL, GOBYTE_RPC_USER and GOBYTE_RPC_PASSWORD.
set -euo pipefail

: "${GOBYTED:?Set GOBYTED to the path of a gobyted binary}"

BACKEND_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
readonly BACKEND_DIR
readonly RPC_PORT="${RPC_PORT:-13564}"
readonly P2P_PORT="${P2P_PORT:-13565}"
readonly PEER_RPC_PORT="${PEER_RPC_PORT:-13566}"
readonly ZMQ_PORT="${ZMQ_PORT:-28372}"
readonly WEB_PORT="${WEB_PORT:-3001}"
readonly BLOCKS="${BLOCKS:-1010}" # past the first halving (150) and the first budget block (1000)

export GOBYTE_RPC_URL="http://127.0.0.1:${RPC_PORT}"
export GOBYTE_RPC_USER="insight"
export GOBYTE_RPC_PASSWORD="insight"
export INSIGHT_URL="http://127.0.0.1:${WEB_PORT}/"

work_dir="$(mktemp -d)"
node_pid=""
peer_pid=""
insight_pid=""

# shellcheck disable=SC2317 # called by the trap
cleanup() {
    [[ -z "${insight_pid}" ]] || kill "${insight_pid}" 2>/dev/null || true
    [[ -z "${peer_pid}" ]] || kill "${peer_pid}" 2>/dev/null || true
    [[ -z "${node_pid}" ]] || kill "${node_pid}" 2>/dev/null || true
    wait || true
    rm -rf "${work_dir}"
}
trap cleanup EXIT

# rpc METHOD PARAMS_AS_JSON
rpc() {
    curl --silent --show-error --fail --user "${GOBYTE_RPC_USER}:${GOBYTE_RPC_PASSWORD}" \
        --data-binary "{\"method\":\"$1\",\"params\":${2:-[]}}" "${GOBYTE_RPC_URL}"
}

# wait_for DESCRIPTION COMMAND...
wait_for() {
    local description="$1"
    shift
    for _ in $(seq 60); do
        if "$@" >/dev/null 2>&1; then
            return 0
        fi
        sleep 1
    done
    echo "Timed out waiting for ${description}" >&2
    tail -n 30 "${work_dir}"/*.log >&2 || true
    return 1
}

mkdir "${work_dir}/node" "${work_dir}/peer" "${work_dir}/insight"
"${GOBYTED}" -regtest -datadir="${work_dir}/node" -server -port="${P2P_PORT}" -connect=0 -listen=1 -txindex=1 -addressindex=1 \
    -spentindex=1 -timestampindex=1 -rpcport="${RPC_PORT}" -rpcuser="${GOBYTE_RPC_USER}" \
    -rpcpassword="${GOBYTE_RPC_PASSWORD}" -zmqpubhashblock="tcp://127.0.0.1:${ZMQ_PORT}" \
    -zmqpubrawtx="tcp://127.0.0.1:${ZMQ_PORT}" -zmqpubrawtxlock="tcp://127.0.0.1:${ZMQ_PORT}" \
    -maxtipage=2147483647 >"${work_dir}/gobyted.log" 2>&1 &
node_pid=$!
wait_for "gobyted" rpc getblockcount

# getblocktemplate refuses to work without a peer
"${GOBYTED}" -regtest -datadir="${work_dir}/peer" -listen=0 -rpcport="${PEER_RPC_PORT}" \
    -connect="127.0.0.1:${P2P_PORT}" >"${work_dir}/peer.log" 2>&1 &
peer_pid=$!
# shellcheck disable=SC2317 # called through wait_for
has_peer() {
    rpc getconnectioncount | grep --quiet '"result":[1-9]'
}
wait_for "the peer" has_peer

address="$(rpc getnewaddress | node -pe 'JSON.parse(require("fs").readFileSync(0)).result')"
python3 "${BACKEND_DIR}/test/mine.py" "${BLOCKS}" "${address}"

ln -s "${BACKEND_DIR}/node_modules" "${work_dir}/insight/node_modules"
node - "${BACKEND_DIR}/dashcore-node.json" "${work_dir}/insight/dashcore-node.json" <<JS
const fs = require('fs');
const [template, output] = process.argv.slice(2);
const config = JSON.parse(fs.readFileSync(template));
config.network = 'regtest';
config.port = ${WEB_PORT};
const zmq = 'tcp://127.0.0.1:${ZMQ_PORT}';
Object.assign(config.servicesConfig.dashd.connect[0], {
  rpcport: ${RPC_PORT},
  rpcuser: '${GOBYTE_RPC_USER}',
  rpcpassword: '${GOBYTE_RPC_PASSWORD}',
  zmqpubrawtx: zmq,
  zmqpubrawtxlock: zmq,
  zmqpubhashblock: zmq,
});
fs.writeFileSync(output, JSON.stringify(config, null, 2));
JS
(cd "${work_dir}/insight" && exec node "${BACKEND_DIR}/node_modules/.bin/dashcore-node" start) \
    >"${work_dir}/insight.log" 2>&1 &
insight_pid=$!
wait_for "Insight" curl --silent --fail "${INSIGHT_URL}insight-api-gobyte/status"

status=0
"$@" || status=$?
if [[ "${status}" -ne 0 ]]; then
    tail -n 30 "${work_dir}/insight.log" >&2
fi
exit "${status}"
