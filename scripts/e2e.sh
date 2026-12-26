#!/bin/bash
# The content pack in Graylog's own images, one version after another, with a stand-in for the API:
#   bash scripts/e2e.sh [<graylog version>...]
set -euo pipefail

node="${NODE_IMAGE:-node:24-slim}"
versions=("$@")
[ "${#versions[@]}" -gt 0 ] || versions=(7.2.3 7.0.16)
here="$(cd "$(dirname "$0")/.." && pwd)"
work="$(mktemp -d)"
name="internetdata-graylog-$$"

stop() {
    docker ps -aq --filter "network=$name" | xargs -r docker rm -f > /dev/null 2>&1 || true
    docker network rm "$name" > /dev/null 2>&1 || true
}
trap 'stop; rm -rf "$work"' EXIT
# The pack as it is, but for the API it asks.
docker run --rm -v "$here:/pack:ro" "$node" \
    sh -c 'node /pack/scripts/build.mjs http://test:8080 /tmp/pack.json > /dev/null; cat /tmp/pack.json' > "$work/pack.json"

for version in "${versions[@]}" ; do
    docker network create "$name" > /dev/null
    run=(docker run --rm --detach --network "$name")
    "${run[@]}" --network-alias mongo mongo:8.0.40 > /dev/null
    "${run[@]}" --network-alias opensearch -e discovery.type=single-node -e DISABLE_SECURITY_PLUGIN=true \
        -e DISABLE_INSTALL_DEMO_CONFIG=true -e OPENSEARCH_JAVA_OPTS="-Xms1g -Xmx1g" \
        opensearchproject/opensearch:2.19.4 > /dev/null
    # The password is admin, which its SHA-256 stands for.
    "${run[@]}" --network-alias graylog --name "$name-graylog" -v "$here/testdata:/databases:ro" \
        -e GRAYLOG_PASSWORD_SECRET=a-secret-for-a-test-of-a-minute -e GRAYLOG_HTTP_EXTERNAL_URI=http://graylog:9000/ \
        -e GRAYLOG_ROOT_PASSWORD_SHA2=8c6976e5b5410415bde908bd4dee15dfb167a9c873fc4bb8a81f6f2ab448a918 \
        -e GRAYLOG_MONGODB_URI=mongodb://mongo:27017/graylog -e GRAYLOG_ELASTICSEARCH_HOSTS=http://opensearch:9200 \
        -e GRAYLOG_GEO_IP_PROCESSOR_DISABLE_IPINFO_DB_TYPE_CHECK=true "graylog/graylog:$version" > /dev/null
    docker run --rm --network "$name" --network-alias test -v "$here:/pack:ro" -v "$work/pack.json:/pack.json:ro" \
        "$node" node /pack/scripts/e2e.mjs graylog ||
        { docker logs "$name-graylog" 2>&1 | grep -E 'ERROR|WARN' | tail -8 | cut -c1-300 >&2; exit 1; }
    stop
done
