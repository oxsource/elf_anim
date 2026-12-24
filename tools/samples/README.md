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
```

**当前校验规模**：6 个示例家族、26 个产物（21 个 ELF、1 个归档、4 个文本）、14 个源文件、10 个可运行输出；`verify.mjs` 的 310 项检查通过（M1 起 facts 覆盖 symbols / relocations / dynamic / notes / versions，verify 会在容器内重新解析 readelf 文本并逐项比对；manifest 约 856 KB）。

## 目录与脚本

| 路径 | 作用 |
| --- | --- |
| `Dockerfile` | 固定摘要的 Ubuntu 24.04 + GCC/binutils + Node.js 18 + Python3 镜像；`APT_MIRROR` 可覆盖 apt 源 |
| `docker.sh` | 宿主机封装：`image` / `build` / `verify` / `smoke` / `shell` |
| `build.sh` | 容器内入口，检查环境后调用 `node tools/samples/build.mjs` |
| `build.mjs` | 编译并运行 6 个示例家族，抓取 `readelf`/`objdump`/`ar`/`nm`，生成 `public/samples/manifest.json` |
| `verify.mjs` | 容器内复验脚本：工具链基线、文件哈希、工具输出逐字节、golden facts、运行输出 |
| `smoke.sh` | 环境冒烟脚本 |
| `env.mjs` | 固定镜像摘要、`SOURCE_DATE_EPOCH`、可复现构建环境与工具链采集 |
| `readelf.mjs` | 把 GNU readelf 文本输出解析为数值 golden facts（header / program headers / section headers / symbols / relocations / dynamic / notes / versionInfo） |
| `src/<sample>/` | 示例源码、链接脚本、版本脚本；构建时复制到 `public/samples/src/<sample>/` |

## 示例与 manifest

`public/samples/manifest.json` 顶层结构：

```json
{
  "schemaVersion": 1,
  "project": "elf-anim",
  "phase": "M1",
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
      "notes": ["…"]
    }
  ]
}
```

- 21 个 ELF 产物都有 `readelf` 原始上下文、`facts`（由 readelf 输出解析而来）和真实反汇编；`facts.dynamic` 仅存在于有 `.dynamic` 的文件，`facts.versions` 仅在采集了 `readelf -V` 的 `libgreet.so.1` 与 `greet` 上；`calc/calc`、`calc/libcalc.a` 等还带运行输出/归档成员信息。
- `greet` 当前包含 `libgreet.so.1`、`greet`（默认 full RELRO）、`greet_lazy`（partial RELRO + lazy）、`greet_norelro`、`greet_nopie`；`tiny` 包含默认脚本、`link_flat.ld`、`link_lma.ld` 三种布局。
- 后续里程碑会按计划追加：M2 归档顺序错误/弱强符号/更多链接脚本变体；M4 无 SONAME、版本不匹配、无 RUNPATH 等动态样本；M5 strip/独立调试信息/`.ko`/core/eBPF 等扩展。

## 可复现性

- 基础镜像摘要固定；`SOURCE_DATE_EPOCH=1767225600`、`LC_ALL=C`、`TZ=UTC`、`ZERO_AR_DATE=1`；
- GCC 使用 `-ffile-prefix-map=<repo>=.` 消除宿主机挂载路径；`ar rcsD` 生成确定性归档；
- manifest 不包含构建时间戳或宿主机内核；
- 连续两次 `samples:build` 的全部文件 SHA-256 与 manifest 一致；CI 的 `samples` job 会重建后用 `git diff --exit-code -- public/samples` 验证跨环境一致。

## 代理、APT 镜像与已知注意点

- 启动 Colima 的 shell 设置 `http_proxy` / `https_proxy` 时，Colima 会把 `127.0.0.1` 自动改写为 VM 网关地址（本次为 `192.168.5.2:7890`）供 Docker daemon 拉镜像。
- 不要在 `docker build` 中把 `192.168.5.2:7890` 作为 `http_proxy` 传给 `apt`：本次实测 `apt` 连接该代理会超时或极慢。容器直连清华 Ubuntu 镜像实测约 4.4 MB/s，因此使用 `APT_MIRROR` 构建参数；默认仍为 `archive.ubuntu.com`。
- 代理地址与镜像站点属于本机环境配置，不提交到仓库。
- Ubuntu 24.04 的 GCC 默认生成 **PIE + `BIND_NOW`（full RELRO）+ `.plt.sec`/IBT 布局**；manifest 中的 `greet_lazy` 显式使用 `-Wl,-z,relro,-z,lazy`，`tiny` 使用 `-Wl,--build-id=none`。
- 容器内不验证 `.ko` 加载等依赖具体内核配置的能力。
- `tiny_lma` 是 LMA/VMA 分离的布局教学样本，**不设计为在 Linux 上运行**，manifest 不记录其运行输出。
- 基础镜像摘要已固定，但 `apt-get install` 在重建镜像时会取 Ubuntu 24.04 当前更新；若上游 GCC/binutils/glibc 发布新版本，CI 的 baseline 校验或 `git diff` 会失败，这是有意提示需要显式更新镜像/重新生成 manifest 并审阅差异，而不是静默漂移。
