#!/usr/bin/env bash
# Host-side helper for the Ubuntu 24.04 samples container.
#
# Usage:
#   bash tools/samples/docker.sh image    # docker build -t elf-anim/samples tools/samples
#   bash tools/samples/docker.sh build    # regenerate public/samples inside the container
#   bash tools/samples/docker.sh verify   # verify manifest + artifacts + runtime output
#   bash tools/samples/docker.sh smoke    # environment smoke test
#   bash tools/samples/docker.sh shell    # interactive shell in the samples image
#
# Optional environment:
#   APT_MIRROR  Ubuntu mirror for image build, e.g. http://mirrors.tuna.tsinghua.edu.cn/ubuntu
#   SAMPLES_IMAGE  image tag (default: elf-anim/samples)
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
image="${SAMPLES_IMAGE:-elf-anim/samples}"

usage() {
  cat <<'EOF'
Usage: bash tools/samples/docker.sh <image|build|verify|smoke|shell>

  image   Build the Ubuntu 24.04 samples image (pass APT_MIRROR=... to override apt mirror)
  build   Run tools/samples/build.sh in the container and regenerate public/samples
  verify  Run tools/samples/verify.mjs in the container
  smoke   Run tools/samples/smoke.sh in the container
  shell   Open an interactive bash shell in the container
EOF
}

if ! command -v docker >/dev/null 2>&1; then
  echo "docker not found. On macOS start Colima first (see docs/PLAN.md section 2.3)." >&2
  exit 1
fi

case "${1:-}" in
  image)
    build_args=()
    if [[ -n "${APT_MIRROR:-}" ]]; then
      build_args+=(--build-arg "APT_MIRROR=${APT_MIRROR}")
    fi
    docker build "${build_args[@]}" -t "${image}" "${script_dir}"
    ;;
  build)
    docker run --rm -v "${repo_root}":/work -w /work "${image}" bash tools/samples/build.sh
    ;;
  verify)
    docker run --rm -v "${repo_root}":/work -w /work "${image}" node tools/samples/verify.mjs
    ;;
  smoke)
    docker run --rm -v "${repo_root}":/work -w /work "${image}" bash tools/samples/smoke.sh
    ;;
  shell)
    docker run --rm -it -v "${repo_root}":/work -w /work "${image}" bash
    ;;
  *)
    usage >&2
    exit 2
    ;;
esac
