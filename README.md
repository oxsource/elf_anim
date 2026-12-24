# ELF 漫游指南（elf_anim）

一个以交互式动画展示 ELF 结构、编译、静态链接、链接控制脚本、装载、动态链接与 Linux 运行时机制的前端学习项目。灵感来自《程序员的自我修养——链接、装载与库》，以 System V ELF gABI、x86-64 psABI 和 Linux（glibc + GNU binutils）为技术基线。

## 当前状态

**M1 文件视角已完成（2026-12-24）**，下一步进入 **M2 生成、静态链接与链接脚本**：

- **M1 可交互章节**（`npm run dev` 后打开 <http://127.0.0.1:5173/>）：
  - **序章**：一行 C 到退出的 8 站旅程地图、五种读者视角矩阵、六组真实样本卡片与本地学习进度；
  - **第 1 章 ELF 头**：真实 `hello_pie` / `hello_nopie` / `hello.o`；64 字节十六进制 + ASCII 字节显微镜、20 个字段卡片、二进制位与大小端解码同步高亮；方向键/Home/End/Enter 键盘操作；`e_entry` 定位到 `PT_LOAD` / `.text` / 文件偏移；三步小端权重演示；两道小挑战；与 GNU `readelf -h` 原文逐字段对照；
  - **第 2 章 节、段与符号**：可打开清单中全部 21 个真实 ELF；文件地图（1×/2×/4× 缩放、分类筛选、对齐空隙、PT_LOAD 叠层与 `memsz > filesz` 内存尾部）；视角透镜在文件偏移 / Section / Segment / Dynamic 四个视图间联动同一选中对象；`.bss` 文件 vs 内存教学滑杆（明确标注教学模拟）；符号表搜索/筛选、悬停仅高亮 `st_name` 字符串字节与定义节、UND 符号虚线追踪重定位；重定位表 `r_offset` / `r_info` / `r_addend` 拆解；
- **解析器**（`src/core/elf`）：ELF32/64、大小端、程序头/节头（含扩展编号）、字符串表、`.symtab`/`.dynsym` 与 `SHT_SYMTAB_SHNDX`、`RELA/REL`、`.dynamic`、notes、GNU 符号版本表；统一入口 `parseElf()` 返回结构化错误不抛异常；
- **真实样本与 golden**：6 个示例家族、26 个产物（21 个 ELF）、14 个源文件由固定 Ubuntu 24.04 容器构建；manifest 约 856 KB，`facts` 现覆盖 header / program headers / sections / symbols / relocations / dynamic / notes / versions；前端 23 个 golden 测试将 21 个真实 ELF 的全部已解析字段与 GNU readelf 输出逐项对照；
- **容器验证**：`verify.mjs` 310 项检查通过，10 个可运行产物的退出码/stdout 复现，连续两次重建字节一致；
- **质量**：`lint` / `typecheck` / `test`（11 个文件、64 个测试）/ `build` 全部通过；生产 JS 约 158 KB gzip、CSS 约 7.9 KB gzip；减少动效由全局 CSS 媒体查询与 Framer Motion `useReducedMotion` 处理；
- **CI**：`frontend`（lint/typecheck/test/build）与 `samples`（容器重建 + 校验 + 可复现性 diff）。

## 文档

- 实现计划、章节设计、实测记录与路线图：[`docs/PLAN.md`](docs/PLAN.md)（v0.6）
- 示例数据与 Linux 构建/验证环境：[`tools/samples/README.md`](tools/samples/README.md)

## 本地开发（前端）

```bash
npm install
npm run dev        # http://127.0.0.1:5173
npm run lint
npm run typecheck
npm test           # 64 tests，含 21 个真实 ELF golden 对照与 M1 交互/键盘测试
npm run build
```

Node 18.20.3 可运行；CI 使用 Node 20。当前解析器位于 `src/core/elf`，真实样本在 `public/samples/`，第 1–2 章交互分别在 `src/features/chapter01` 与 `src/features/chapter02`。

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
