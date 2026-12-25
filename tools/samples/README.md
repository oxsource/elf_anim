# Linux 示例构建与验证环境

本目录提供构建、运行和校验 ELF 示例的 Ubuntu 24.04 用户态基线。完整设计、章节与实测记录见 [`docs/PLAN.md`](../../docs/PLAN.md) 的 2.3 / 5.1 节。

## 已验证环境（2026-12-24）

| 组件 | 实测值 |
| --- | --- |
| 宿主机 | macOS 13.7.8，Intel `x86_64`，4 核 / 16 GiB |
| Colima / Lima | Colima v0.10.3（`vmType=vz`，`virtiofs`，2 CPU / 4 GiB RAM / 30 GiB 磁盘）、Lima 2.3.1 |
| VM | Ubuntu 24.04.4 LTS，`Linux 6.8.0-117-generic` |
| Docker | client 29.10.2、server 29.5.2、buildx v0.39.1 |
| 容器基础镜像 | `ubuntu:24.04@sha256:541f4bc68ba6724c7bbf055e3f8e9fd1be134f690a5521a22e7904249ed82f09`（Ubuntu 24.04.5 LTS） |
| 用户态工具链 | GCC/g++ 13.3.0、GNU ld/as/ar 2.42、glibc 2.39-0ubuntu8.14、Node.js 18.19.1、Python 3.12、file |

> 宿主机/VM 内核不写入 manifest baseline：容器镜像与用户态工具链固定，而本地 VM 与 CI runner 的内核可以不同。

## 安装与启动

```bash
# 有预编译 bottle 的 macOS 上：
brew install colima docker docker-buildx

# 启动（Intel Mac 默认 vz；网络受限时先在当前 shell 导出代理）：
colima start --cpu 2 --memory 4 --disk 30
colima status
colima ssh -- uname -a
```

本机（Intel + macOS 13）Homebrew 没有对应 bottle，`lima`/`colima`/`docker` 会从源码编译且耗时很长；实际改用官方预编译发行包安装：

- Lima v2.3.1 `lima-2.3.1-Darwin-x86_64.tar.gz` → `/usr/local/opt/lima`，把 `limactl` **和** `lima` 包装脚本都链接到 `/usr/local/bin`（Colima 检查的是 `lima` 命令，缺了会报 `lima not found`）；
- Colima v0.10.3 `colima-Darwin-x86_64` → `/usr/local/opt/colima/colima` → `/usr/local/bin/colima`；
- Docker CLI 29.10.2 静态包 → `/usr/local/opt/docker-cli/docker` → `/usr/local/bin/docker`；
- buildx v0.39.1 → `~/.docker/cli-plugins/docker-buildx`。

首次 `colima start` 会下载约 358 MB 的 Ubuntu 24.04 最小云镜像并缓存（本次网络约 20 分钟），之后启动很快。Colima 在 Intel + macOS 13 上会打印 Linux 6.12 需要 macOS 15.5 的通用警告，本次镜像内核为 6.8.0，可正常启动运行。

## 构建、校验与冒烟

仓库根目录下提供了封装脚本 `tools/samples/docker.sh`，也可以通过 npm scripts 调用：

```bash
# 1) 构建 Ubuntu 24.04 镜像（约 1 分钟）
APT_MIRROR=http://mirrors.tuna.tsinghua.edu.cn/ubuntu npm run samples:image
# 等价于：bash tools/samples/docker.sh image
# 不设 APT_MIRROR 时使用 archive.ubuntu.com

# 2) 在容器内真实编译所有示例并生成 public/samples/manifest.json
npm run samples:build      # bash tools/samples/docker.sh build
# 等价于：docker run --rm -v "$PWD":/work -w /work elf-anim/samples bash tools/samples/build.sh

# 3) 逐项校验：基线、SHA-256、readelf/objdump/ar/nm、golden facts、运行输出
npm run samples:verify     # bash tools/samples/docker.sh verify
# 等价于：docker run --rm -v "$PWD":/work -w /work elf-anim/samples node tools/samples/verify.mjs

# 4) 环境冒烟（编译 hello、readelf、LD_DEBUG、maps、ASLR）
npm run samples:smoke      # bash tools/samples/docker.sh smoke

# 5) 生成确定性下载包（无需容器；源与产物来自 public/samples）
npm run samples:package    # python3 tools/samples/package.py → public/downloads/elf-anim-samples.zip
```

**固定示例工程目录（`elf-anim-samples/`）**：下载包解压后的根目录与站内 `/samples/`、仓库 `public/samples/` 同构：`manifest.json`、`README.md`、`src/<family>/...`（30 个源文件 / 脚本）与 `<family>/...`（52 个真实产物，46 个 ELF）。站内源码路径统一写 `src/<family>/...`，产物路径写 `<family>/...`；第 3 章流水线样本是 `src/pipeline/pipeline.c`，第 10 章“Hello 的一生”主源码是 `src/hello/hello.c`。`package.py` 使用固定时间戳（`SOURCE_DATE_EPOCH`）与固定顺序生成 ZIP：84 个条目 / 352,034 B / SHA-256 `982098df92e8892f8103faa1e4ed3f70a88be10d91e7a5c345f319a6e85932c4`，连续两次生成一致。规范附件位于 `public/downloads/specs/`（gABI 4.1、x86-64 psABI master 快照、TIS ELF 1.2 PDF，附 `README.txt` 记录来源与哈希）。

**当前校验规模（M5，M6 沿用未变）**：6 个示例家族、52 个产物（46 个 ELF，含 1 个仅调试信息的 `runtime.debug`、1 个归档、5 个文本）、30 个源文件、23 个可运行输出、3 个真实失败链接情景（`calc` 的 `bad_order` / `duplicate_strong` 与 `tiny` 的 `overflow`）与 23 条真实动态链接器运行实验（`greet` 的 `experiments`）；`verify.mjs` 的 **778 项检查**通过（facts 覆盖 header / program headers / sections / symbols / relocations / dynamic / notes / versions，会重跑失败链接情景与全部 23 条实验核对退出码 / stdout / stderr，并重放 `LD_DEBUG=bindings` 节选；manifest 约 2.0 MB）。连续两次重建 `manifest.json` 的 SHA-256 一致：`806cd77bc900324e88851d6954844ca77859c4ec518332e7e73ae41d50a949e1`。M6（第 10 章综合实验室）**没有新增或修改任何样本**，`phase` 仍为 `"M5"`，manifest 大小 2,045,481 B、哈希与 778 项校验保持不变；总时间线、自由探索与挑战模式只复用并重新核对这些真实产物。

## 目录与脚本

| 路径 | 作用 |
| --- | --- |
| `Dockerfile` | 固定摘要的 Ubuntu 24.04 + GCC/binutils + Node.js 18 + Python3 镜像；`APT_MIRROR` 可覆盖 apt 源 |
| `docker.sh` | 宿主机封装：`image` / `build` / `verify` / `smoke` / `shell` |
| `build.sh` | 容器内入口，检查环境后调用 `node tools/samples/build.mjs` |
| `build.mjs` | 编译并运行 6 个示例家族，抓取 `readelf`/`objdump`/`ar`/`nm`，记录 `linkWarnings`、失败链接 `scenarios`、动态链接实验 `experiments`、`strip` / `objcopy` 调试变体与运行时/硬化样本，生成 `public/samples/manifest.json` |
| `verify.mjs` | 容器内复验脚本：工具链基线、文件哈希、工具输出逐字节、golden facts、运行输出、失败链接情景（退出码 / stdout / stderr / 不产生输出文件）、动态链接实验与 `LD_DEBUG=bindings` 过滤节选 |
| `smoke.sh` | 环境冒烟脚本 |
| `package.py` | 从 `public/samples/` 生成确定性示例包 `public/downloads/elf-anim-samples.zip`（固定根目录 `elf-anim-samples/`、固定时间戳、84 个条目） |
| `env.mjs` | 固定镜像摘要、`SOURCE_DATE_EPOCH`、可复现构建环境与工具链采集 |
| `readelf.mjs` | 把 GNU readelf 文本输出解析为数值 golden facts（header / program headers / section headers / symbols / relocations / dynamic / notes / versionInfo） |
| `src/<sample>/` | 示例源码、链接脚本、版本脚本；构建时复制到 `public/samples/src/<sample>/` |

## 示例与 manifest

`public/samples/manifest.json` 顶层结构：

```json
{
  "schemaVersion": 1,
  "project": "elf-anim",
  "phase": "M5",
  "baseline": {
    "image": "ubuntu:24.04@sha256:…",
    "distro": "Ubuntu 24.04.5 LTS",
    "sourceDateEpoch": 1767225600,
    "tools": { "gcc": "…", "ld": "…", "glibc": "…", "libc6": "…", "node": "…" }
  },
  "samples": [
    {
      "id": "calc",
      "title": "静态链接的拼图",
      "chapters": ["04"],
      "sources": [{ "path": "src/calc/main.c", "size": 0, "sha256": "…" }],
      "build": { "commands": ["gcc …"] },
      "artifacts": [
        {
          "id": "main.o",
          "path": "calc/main.o",
          "kind": "elf-object",
          "size": 0,
          "sha256": "…",
          "readelf": { "header": "…", "programHeaders": "…", "sections": "…", "symbols": "…", "relocations": "…" },
          "facts": {
            "header": {},
            "programHeaders": [],
            "sections": [],
            "symbols": [],
            "relocations": [],
            "notes": [],
            "dynamic": {},
            "versions": {}
          },
          "objdump": { "disassembly": "…" },
          "run": { "args": [], "exitCode": 126, "stdout": "", "stderr": "" }
        }
      ],
      "scenarios": [
        {
          "id": "bad_order",
          "title": "-lcalc 写在引用它的目标文件之前",
          "description": "静态归档只按命令行顺序扫描一次…",
          "command": "gcc … -Lpublic/samples/calc -lcalc … -o public/samples/calc/calc_badorder",
          "argv": ["gcc", "…"],
          "expect": "error",
          "exitCode": 1,
          "stdout": "",
          "stderr": "/usr/bin/ld: … undefined reference to `calc_mul' …",
          "output": "calc/calc_badorder"
        }
      ],
      "notes": ["…"]
    }
  ]
}
```

- 46 个 ELF 产物都有 `readelf` 原始上下文与 `facts`（由 readelf 输出解析而来）。原有 39 个 ELF 中 29 个带真实反汇编（M4 新增的 10 个辅助 ELF 只保留 readelf / 运行信息）；M5 新增 7 个 ELF：`greet_hardened`、`runtime_order`、`libtls.so.1`、`runtime_tls` 带真实反汇编，`runtime_stripped`、`runtime_debuglink`、`runtime.debug` 保留 readelf 上下文与运行信息（`runtime.debug` 只保留 readelf，不含反汇编）。`facts.dynamic` 仅存在于有 `.dynamic` 的文件（`runtime.debug` 的 `.dynamic` 变为 NOBITS，因此没有 dynamic facts），`facts.versions` 出现在采集了 `readelf -V` 的 6 个产物上（`libgreet.so.1`、`greet`、`greet_lazy`、`libgreet_preload.so`、`alt_good/libgreet.so.1`、`alt_badver/libgreet.so.1`）；`calc/calc`、`calc/libcalc.a` 等还带运行输出/归档成员信息。
- `greet` 的 `experiments` 是 23 条真实动态链接器实验：`greet_lazy` / `greet_rpath` × `LD_LIBRARY_PATH`（未设置 / `alt_good` / `alt_badver` / `alt_unversioned`）× `LD_PRELOAD` 开关（16 条）、`greet_badrunpath` ×（未设置 / `.`）× `LD_PRELOAD`（4 条）、`greet_nosoname`、`greet_dlopen` 成功与失败（3 条）。每条记录包含 `cwd`（相对 `public/samples`，均为 `greet`）、`argv`、`env`、`params`、`command`、真实 `exitCode` / `stdout` / `stderr`；全部库路径与 `LD_PRELOAD` / `LD_LIBRARY_PATH` 都是相对 cwd 的名称，不含宿主机/容器绝对路径（`stderr` 中若出现仓库路径会规范化为 `<repo>`）。
- `calc` 在 M2 追加了 `weak.o` / `strong.o` / `strong2.o` / `pick_main.o`（弱符号、强覆盖、重复强定义），三个新可执行文件 `calc_weak`（退出码 11，WEAK）、`calc_strong`（退出码 22，GLOBAL）、`calc_whole`（`--whole-archive` 抽取 mul.o + log.o，含 `calc_checksum` / `calc_log_tag`），以及 `scenarios.bad_order`（`-lcalc` 顺序错误）与 `scenarios.duplicate_strong`（multiple definition）的真实 ld 诊断。
- `tiny` 包含默认脚本 `tiny_default`、`link_flat.ld`（3 LOAD）、`link_lma.ld`（4 LOAD：`.data` 的 VMA 0x410000 / LMA 0x401010，`.bss` 使用独立 bss PHDR）、`link_merge.ld`（同一页合并为单个 RWE LOAD，`linkWarnings` 保存真实 RWX 警告）与 `scenarios.overflow`（`link_overflow.ld` 的 ROM 容量不足：`overflowed by 112 bytes`，不产生输出文件）。
- `greet` 包含 `libgreet.so.1`、`greet`（默认 full RELRO）、`greet_lazy`（partial RELRO + lazy）、`greet_norelro`、`greet_nopie`；`greet.map` 是符号版本脚本。M4 追加：`greet_rpath`（`--disable-new-dtags` → `DT_RPATH=$ORIGIN` + `DT_BIND_NOW`）、`greet_badrunpath`（`RUNPATH=$ORIGIN/nowhere`）、`greet_nosoname` + `libgreet_nosoname.so`（无 SONAME，`-l:libgreet_nosoname.so`）、`libgreet_preload.so`（LD_PRELOAD 抢占库，GREET_1.0，版本 99）、`alt_good/libgreet.so.1`（同 SONAME 同 GREET_1.0，版本 777）、`alt_badver/libgreet.so.1`（由 `greet_v2.map` 只导出 GREET_2.0）、`alt_unversioned/libgreet.so.1`（未用版本脚本，无版本信息）、`greet_dlopen`（dlopen/dlsym）、`ifunc_demo`（STT_GNU_IFUNC + R_X86_64_IRELATIVE）与 `ld_debug_bindings.txt`（`LD_DEBUG=bindings ./greet_lazy ELF` 真实节选，PID 前缀已去掉、仓库路径规范为 `<repo>`）。M5 追加：`greet_hardened`（在 greet 基础上加 `-O2 -D_FORTIFY_SOURCE=2 -fstack-protector-all`，真实引用 `__stack_chk_fail@GLIBC_2.4` 与 `__printf_chk@GLIBC_2.3.4`，GOT 槽 `0x3fc0` / `0x3fd0`；是第 9 章加固启发式的真实正例）。
- `runtime` 在 M0–M4 只有 `runtime`（constructor / destructor / atexit / initial-exec `__thread`，`.tdata` 初值 `34 12 00 00`、`.tbss` 4 B、`PT_TLS` vaddr `0x3d94` / filesz 4 / memsz 8）。M5 追加 6 个真实变体：
  - `runtime_order`：`constructor(101/102/default)`、`destructor(101/102/default)` 与两个 `atexit` 处理器。真实输出顺序：ctor 101 → ctor 102 → ctor default → main → atexit 2 → atexit 1 → dtor default → dtor 102 → dtor 101；`.init_array` / `.fini_array` 各 4 项由 `R_X86_64_RELATIVE` 写入，`frame_dummy` / `__do_global_dtors_aux` 夹在中间、无输出。
  - `libtls.so.1` + `runtime_tls`：`-fPIC -ftls-model=global-dynamic` 的真实共享库（SONAME `libtls.so.1`）与消费程序。库内 `tls_read` / `tls_bump` 通过 `__tls_get_addr@plt`（`.plt.sec` 桩 `0x1050`）访问 TLS，GOT 中 `tls_counter` 的 `DTPMOD64/DTPOFF64` 在 `0x3fc0/0x3fc8`、`tls_zero` 在 `0x3fe8/0x3ff0`，JUMP_SLOT `__tls_get_addr` 在 `0x3fb8`；消费程序 `runtime_tls` 记录 `DT_NEEDED=libtls.so.1`、`RUNPATH=$ORIGIN`、`R_X86_64_TPOFF64` 槽 `0x3fe0/0x3ff0`，运行输出 `tls_read=4660` / `4668`。在 PIE 可执行文件里直接加 `-ftls-model=global-dynamic` 会被 GNU ld 松弛成本地访问，因此 GD 正例放在共享库。
  - `runtime_stripped`（`cp` + `strip --strip-all`）、`runtime_debuglink`（`cp` + `strip --strip-debug` + `objcopy --add-gnu-debuglink=public/samples/runtime/runtime.debug`）与 `runtime.debug`（`objcopy --only-keep-debug`）。前者 `.symtab` 与 6 个 `.debug_*` 消失、`.dynsym` 9 项保留；`runtime_debuglink` 保留 `.symtab` 39 项与 20 B 的 `.gnu_debuglink`（`runtime.debug\0\0\0` + 4 字节小端 CRC32，由前端与测试对 `runtime.debug` 实算校验）；`runtime.debug` 保留 `.symtab` 44 项与 6 个 `.debug_*`，装入节变为 NOBITS（`.dynsym` 节头仍在但文件无内容，因此前端解析结果只含 `.symtab`）。三个可运行变体的 stdout 与 `runtime` 完全一致，由 `verify.mjs` 重跑确认。
  - `runtime.debug` 用 `readelf -lW` / `-sW` 时 stderr 会出现 `readelf: Error: Unable to find program interpreter name`（`.interp` 已变为 NOBITS），退出码仍是 0；manifest 只采集 stdout，golden facts 与前端解析器仍逐字段一致。
- M6 综合实验室沿用以上全部样本，没有新增或修改文件；ET_CORE、内核模块 `.ko` 与 eBPF 仍作为浏览器的扩展阅读卡片，不在没有真实样本时放置伪造 ELF，也不在容器内构建内核模块。

## 可复现性

- 基础镜像摘要固定；`SOURCE_DATE_EPOCH=1767225600`、`LC_ALL=C`、`TZ=UTC`、`ZERO_AR_DATE=1`；
- GCC 使用 `-ffile-prefix-map=<repo>=.` 消除宿主机挂载路径；`ar rcsD` 生成确定性归档；
- manifest 不包含构建时间戳或宿主机内核；
- `strip` / `objcopy --only-keep-debug` / `objcopy --add-gnu-debuglink` 在本容器里输出稳定（连续两次重建 `runtime_stripped`、`runtime_debuglink`、`runtime.debug` 的 SHA-256 一致）；`.gnu_debuglink` 只保存 basename + 补齐 0 + CRC32，不含路径；
- 连续两次 `samples:build` 的全部文件 SHA-256 与 manifest 一致；CI 的 `samples` job 会重建后用 `git diff --exit-code -- public/samples` 验证跨环境一致。

## 代理、APT 镜像与已知注意点

- 启动 Colima 的 shell 设置 `http_proxy` / `https_proxy` 时，Colima 会把 `127.0.0.1` 自动改写为 VM 网关地址（本次为 `192.168.5.2:7890`）供 Docker daemon 拉镜像。
- 不要在 `docker build` 中把 `192.168.5.2:7890` 作为 `http_proxy` 传给 `apt`：本次实测 `apt` 连接该代理会超时或极慢。容器直连清华 Ubuntu 镜像实测约 4.4 MB/s，因此使用 `APT_MIRROR` 构建参数；默认仍为 `archive.ubuntu.com`。
- 代理地址与镜像站点属于本机环境配置，不提交到仓库。
- Ubuntu 24.04 的 GCC 默认生成 **PIE + `BIND_NOW`（full RELRO）+ `.plt.sec`/IBT 布局**；manifest 中的 `greet_lazy` 显式使用 `-Wl,-z,relro,-z,lazy`，`tiny` 使用 `-Wl,--build-id=none`。
- 容器内不验证 `.ko` 加载等依赖具体内核配置的能力。
- `tiny_lma` 是 LMA/VMA 分离的布局教学样本，**不设计为在 Linux 上运行**，manifest 不记录其运行输出。`.bss` 显式分配 `bss` PHDR，避免 `NOLOAD` 节混入带 `AT>` 的 data 段后出现映射歧义。
- `tiny_merge` 仍是可运行的 ET_EXEC，但 GNU ld 会对同一页混合代码与可写数据发出 `LOAD segment with RWX permissions` 警告；该警告原文记录在 artifact 的 `linkWarnings`。
- 失败链接情景（`scenarios`）的 `argv` 中输出路径都指向 `public/samples/...`；`verify.mjs` 会重跑并确认退出码、规范化后的 stdout/stderr 一致且没有残留输出文件。`-ffile-prefix-map` 与 `normalizeText` 将仓库绝对路径替换为 `<repo>`。
- 基础镜像摘要已固定，但 `apt-get install` 在重建镜像时会取 Ubuntu 24.04 当前更新；若上游 GCC/binutils/glibc 发布新版本，CI 的 baseline 校验或 `git diff` 会失败，这是有意提示需要显式更新镜像/重新生成 manifest 并审阅差异，而不是静默漂移。
