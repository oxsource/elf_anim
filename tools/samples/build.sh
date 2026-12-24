#!/usr/bin/env bash
# Build real ELF samples inside the Ubuntu 24.04 samples container and
# regenerate public/samples/manifest.json.
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "${repo_root}"

if [[ ! -x /usr/bin/readelf || ! -x /usr/bin/gcc ]]; then
  echo "build.sh must run inside the Ubuntu 24.04 samples container." >&2
  echo "From macOS/host: bash tools/samples/docker.sh build" >&2
  exit 1
fi

exec node tools/samples/build.mjs "$@"
