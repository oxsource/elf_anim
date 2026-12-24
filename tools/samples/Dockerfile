# Ubuntu 24.04 userland baseline for building and verifying ELF samples.
# Pinned to the multi-arch manifest digest of ubuntu:24.04 pulled on 2026-12-24.
# Update this digest deliberately together with public/samples/manifest.json.
FROM ubuntu:24.04@sha256:541f4bc68ba6724c7bbf055e3f8e9fd1be134f690a5521a22e7904249ed82f09

ARG DEBIAN_FRONTEND=noninteractive
# Default to the official archive; pass --build-arg APT_MIRROR=... for a closer mirror.
# Example (reachable without a proxy in some networks): http://mirrors.tuna.tsinghua.edu.cn/ubuntu
ARG APT_MIRROR=http://archive.ubuntu.com/ubuntu

RUN if [ "${APT_MIRROR}" != "http://archive.ubuntu.com/ubuntu" ]; then \
        sed -i \
            -e "s|http://archive.ubuntu.com/ubuntu|${APT_MIRROR}|g" \
            -e "s|http://security.ubuntu.com/ubuntu|${APT_MIRROR}|g" \
            /etc/apt/sources.list.d/ubuntu.sources; \
    fi \
    && apt-get update \
    && apt-get install -y --no-install-recommends \
        binutils \
        build-essential \
        ca-certificates \
        file \
        nodejs \
        python3 \
    && rm -rf /var/lib/apt/lists/*

# Record the exact userland toolchain versions in the image as well.
RUN printf 'gcc: '; gcc --version | head -n 1; \
    printf 'g++: '; g++ --version | head -n 1; \
    printf 'ld: '; ld --version | head -n 1; \
    printf 'as: '; as --version | head -n 1; \
    printf 'glibc: '; ldd --version | head -n 1; \
    printf 'libc6: '; dpkg-query -W -f='${Version}\n' libc6

WORKDIR /work
