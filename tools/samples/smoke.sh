#!/usr/bin/env bash
# Environment smoke test for the Linux/Ubuntu 24.04 verification container.
# Runs real GCC/binutils/glibc tools against a tiny ELF and prints the facts we rely on.
set -euo pipefail

echo "== OS =="
. /etc/os-release
printf '%s\n' "${PRETTY_NAME}"
printf 'arch=%s kernel=%s\n' "$(uname -m)" "$(uname -r)"

echo
echo "== Toolchain =="
printf 'gcc:   '; gcc --version | sed -n '1p'
printf 'g++:   '; g++ --version | sed -n '1p'
printf 'ld:    '; ld --version | sed -n '1p'
printf 'as:    '; as --version | sed -n '1p'
printf 'glibc: '; ldd --version | sed -n '1p'
printf 'libc6: '; dpkg-query -W -f='${Version}\n' libc6

workdir="$(mktemp -d)"
trap 'rm -rf "$workdir"' EXIT

cat > "${workdir}/hello.c" <<'EOF'
#include <stdint.h>
#include <stdio.h>

int main(void) {
    int local = 0;
    printf("runtime addrs: main=%p puts=%p stack=%p\n",
           (void *)(uintptr_t)&main, (void *)(uintptr_t)&puts, (void *)&local);
    puts("hello from ubuntu 24.04");
    return 0;
}
EOF

echo
echo "== Compile/link =="
gcc -g -O0 "${workdir}/hello.c" -o "${workdir}/hello"
printf 'gcc -g -O0 hello.c -o hello: ok\n'
gcc -g -O0 -c "${workdir}/hello.c" -o "${workdir}/hello.o"
printf 'gcc -c hello.c -o hello.o: ok\n'

echo
echo "== ELF header (excerpt) =="
readelf -h "${workdir}/hello" | sed -n '2,20p'

echo
echo "== Program headers (excerpt) =="
readelf -lW "${workdir}/hello" | sed -n '1,28p'

echo
echo "== Dynamic section tags =="
readelf -dW "${workdir}/hello" | grep -E 'NEEDED|RUNPATH|RPATH|FLAGS' || true

echo
echo "== Interpreter =="
readelf -lW "${workdir}/hello" | grep -E 'interpreter|Requesting' || true

echo
echo "== Runtime (run 1) =="
"${workdir}/hello"
echo "== Runtime (run 2, observes PIE/ASLR if addresses differ) =="
"${workdir}/hello"

echo
echo "== Dynamic loader debug (excerpt) =="
LD_DEBUG=libs "${workdir}/hello" 2>&1 | grep -E 'calling init|find library|trying file' | head -n 8 || true

echo
echo "== /proc/self/maps (excerpt, loader uses real /proc) =="
grep -E 'libc|ld-linux|\[stack\]|\[vdso\]' /proc/self/maps | head -n 8 || true

echo
echo "== ASLR setting =="
cat /proc/sys/kernel/randomize_va_space
