# ELF 漫游指南（elf_anim）

一个以交互式动画展示 ELF 结构、编译、静态链接、链接控制脚本、装载、动态链接与 Linux 运行时机制的前端学习项目。灵感来自《程序员的自我修养——链接、装载与库》，以 System V ELF gABI、x86-64 psABI 和 Linux（glibc + GNU binutils）为技术基线。

## 当前状态

**M0 已完成（2026-12-24）**，下一步进入 **M1 文件视角**：

- Linux 验证环境：Colima v0.10.3（`vz`）+ Ubuntu 24.04.5 容器，GCC 13.3.0 / GNU ld 2.42 / glibc 2.39；
- 6 个真实示例家族、26 个产物（21 个 ELF）、14 个源文件，全部由固定容器构建并写入 [`public/samples/manifest.json`](public/samples/manifest.json)；
- 容器内 `verify.mjs`：310 项检查通过，10 个可运行产物的退出码/stdout 复现，连续两次重建字节一致；
- 前端解析器已通过 23 个真实 ELF golden 测试（21 个文件的 header / program headers / section headers 对照 `readelf`）；
- 工程壳：首页课程地图 + 11 个章节占位页 + 暗色实验室设计令牌；`lint` / `typecheck` / `test`（42 个测试）/ `build` 全部通过；
- CI：`frontend`（lint/typecheck/test/build）与 `samples`（容器重建 + 校验 + 可复现性 diff）。

## 文档

- 实现计划、章节设计、实测记录与路线图：[`docs/PLAN.md`](docs/PLAN.md)（v0.5）
- 示例数据与 Linux 构建/验证环境：[`tools/samples/README.md`](tools/samples/README.md)

## 本地开发（前端）

```bash
npm install
npm run dev        # http://127.0.0.1:5173
npm run lint
npm run typecheck
npm test           # 42 tests，含 21 个真实 ELF golden 对照
npm run build
```

Node 18.20.3 可运行；CI 使用 Node 20。当前解析器位于 `src/core/elf`：ELF 头、程序头、节头、节名解析与扩展编号，另有真实样本 golden 测试。

## 重新生成 / 校验示例（需要 Colima 或 Docker）

首次准备环境：

```bash
colima start --cpu 2 --memory 4 --disk 30

# 国内网络可指定清华 Ubuntu 镜像
APT_MIRROR=http://mirrors.tuna.tsinghua.edu.cn/ubuntu npm run samples:image
```

之后可随时重建与校验：

```bash
npm run samples:build    # 在 Ubuntu 24.04 容器内重新编译并生成 public/samples/manifest.json
npm run samples:verify   # 重跑 readelf/objdump/ar 与真实运行输出，核对 manifest
npm run samples:smoke    # 环境冒烟检查
```

> 代理只用于 Docker 拉取镜像与宿主机安装。不要把宿主代理当作 `apt` 代理传入 `docker build`；请使用 `APT_MIRROR`。

## 当前示例

| 家族 | 产物 | 说明 |
| --- | --- | --- |
| `hello` | `hello_pie`、`hello_nopie`、`hello.o` | 默认 PIE / 非 PIE / ET_REL 目标文件 |
| `pipeline` | `.i`、`.s`、`.o`（`-O0` / `-O2`） | 预处理、Intel 语法汇编与优化对比 |
| `calc` | `start.o/main.o/add.o/mul.o/log.o`、`libcalc.a`、`calc`、`calc.map` | 归档成员按需抽取、PLT32/PC32/R_X86_64_64 重定位、无 libc 静态可执行文件 |
| `tiny` | `tiny.o`、`tiny_default`、`tiny_flat`、`tiny_lma` | 默认脚本、`MEMORY/SECTIONS/PHDRS` 自定义布局、VMA/LMA 分离 |
| `greet` | `libgreet.so.1`、`greet`、`greet_lazy`、`greet_norelro`、`greet_nopie` | SONAME、版本脚本 `GREET_1.0`、full/partial/no RELRO 与 lazy/NOW |
| `runtime` | `runtime` | 构造函数、析构函数、`atexit`、`__thread`（`.tdata/.tbss`、`PT_TLS`） |

所有产物均由真实 GCC/binutils/glibc 在固定 Ubuntu 24.04 容器中生成；`greet_lazy`、`tiny_lma` 等变体在 manifest 的 notes/description 中标明用途与边界。

完整章节、实现效果、里程碑与风险评估见 [`docs/PLAN.md`](docs/PLAN.md)。
