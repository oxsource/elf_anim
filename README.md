# ELF 漫游指南（elf_anim）

一个以交互式动画展示 ELF 结构、编译、静态链接、链接控制脚本、装载、动态链接与 Linux 运行时机制的前端学习项目。灵感来自《程序员的自我修养——链接、装载与库》，以 System V ELF gABI、x86-64 psABI 和 Linux（glibc + GNU binutils）为技术基线。

## 当前状态

**M1 文件视角、M2 生成、静态链接与链接脚本、M3 装载与内存剧场已完成（2026-12-25）**，下一步进入 **M4 动态链接与 SONAME 链**：

- **可交互章节**（`npm run dev` 后打开 <http://127.0.0.1:5173/>，序章 + 第 1–6 章）：
  - **序章**：一行 C 到退出的 8 站旅程地图、五种读者视角矩阵、六组真实样本卡片与本地学习进度；
  - **第 1 章 ELF 头**：真实 `hello_pie` / `hello_nopie` / `hello.o`；64 字节十六进制 + ASCII 字节显微镜、20 个字段卡片、二进制位与大小端解码同步高亮；方向键/Home/End/Enter 键盘操作；`e_entry` 定位到 `PT_LOAD` / `.text` / 文件偏移；三步小端权重演示；两道小挑战；与 GNU `readelf -h` 原文逐字段对照；
  - **第 2 章 节、段与符号**：可打开清单中全部 29 个真实 ELF；文件地图（1×/2×/4× 缩放、分类筛选、对齐空隙、PT_LOAD 叠层与 `memsz > filesz` 内存尾部）；视角透镜在文件偏移 / Section / Segment / Dynamic 四个视图间联动同一选中对象；`.bss` 文件 vs 内存教学滑杆（明确标注教学模拟）；符号表搜索/筛选、悬停仅高亮 `st_name` 字符串字节与定义节、UND 符号虚线追踪重定位；重定位表 `r_offset` / `r_info` / `r_addend` 拆解；
  - **第 3 章 编译流水线**：真实 `pipeline` 的 C 源码 → `.i` → `.s` → `.o` 四栏联动，`-O0` / `-O2` 切换；linemarkers 源码行对齐、宏展开差异（`SCALE/BONUS → 3/5`）、`.loc` 行号、`.s` 指令与 objdump 字节一一配对、`R_X86_64_PC32` 占位字节与重定位详情；可展开 `.debug_*` / `.cfi` 与原始 linemarkers；明确标注“回放真实产物，不在浏览器里编译 C”；
  - **第 4 章 静态链接**：`calc` 目标文件 + `libcalc.a` 链接工作台：三种链接顺序/归档情景（正确顺序抽取 `mul.o`、`-lcalc` 提前导致 `calc_mul` 未定义、`--whole-archive` 抽取 `mul.o + log.o`）与真实 `calc.map` / 真实 ld 报错 / `calc_whole` 符号对照；强/弱/重复强符号情景（`calc_weak` 退出码 11 / `calc_strong` 22 / 真实 multiple definition 错误）；教学布局与真实 `calc` 节/符号对照；8 条重定位公式（`S + A` / `S + A − P`）与补丁字节写入实验，逐条核对真实 `calc` 文件字节；
  - **第 5 章 链接脚本**：布局沙盘与真实 `tiny_*` 产物：默认脚本 / `link_flat.ld` / `link_lma.ld`（AT&gt; ROM，VMA/LMA 分离）/ `link_merge.ld`（同页合并为 RWE LOAD + 真实 RWX 警告）/ `link_overflow.ld`（真实 ld 区域溢出 112 B）；可切换按页分离、显式 PHDRS、AT&gt;、ROM 容量，教学模拟与真实 `readelf -S -l` 逐字段核对（如 37/37、45/45、53/53 项）；明确区分链接控制脚本（`-T`）与版本脚本（`--version-script=greet.map`）；
  - **第 6 章 装载与内存剧场**：直接读取 5 个真实 ELF（`tiny_flat`、`tiny_merge`、`hello_pie`、`hello_nopie`、`greet`）的程序头、权限、`e_entry`、节与入口指令字节；`execve` 装载时间线（校验 → load_bias → 逐 `PT_LOAD` 映射 → `PT_INTERP` → 初始栈/auxv → 寄存器/解释器交接 → 首次取指缺页 → 4 级页表建立 → TLB 回填 → 同页 TLB 命中），可手动单步、键盘 `←/→/Home/End`、播放/暂停；**2D SVG 内存剧场为默认视图**（ELF 文件段 → 虚拟地址空间 → MMU/页表/TLB → 物理帧与 CPU 寄存器），**3D Three.js 场景按需懒加载**（仅点击“3D 内存剧场”后加载独立 chunk；可播放总线数据包动画、点击 VMA 聚焦）；`/proc/<pid>/maps` 风格渐进表、程序头表、section ↔ segment ↔ mapping 视角透镜；PIE/no-PIE 与 ASLR 四情景实时对比、随机种子重掷；auxv 来源标注（真实 ELF / 参考实现 / 教学模拟）与初始栈帧；“页表走查与 TLB 实验室”可触发 TLB 命中、TLB 未命中但页表命中、按需缺页（P=0）、写只读页 / NX 取指保护错误（P=1）与 SIGSEGV，并同步显示 4 级页表、TLB 与物理帧；无 WebGL / 减少动效 / 3D 失败时自动保持或切回 2D；
- **解析器**（`src/core/elf`）：ELF32/64、大小端、程序头/节头（含扩展编号）、字符串表、`.symtab`/`.dynsym` 与 `SHT_SYMTAB_SHNDX`、`RELA/REL`、`.dynamic`、notes、GNU 符号版本表；统一入口 `parseElf()` 返回结构化错误不抛异常；
- **真实样本与 golden**：6 个示例家族、34 个产物（29 个 ELF、1 个归档、4 个文本）、20 个源文件、14 个可运行输出、3 个真实失败链接情景；manifest 约 1.0 MB（SHA-256 `8f48bc29…`），`facts` 覆盖 header / program headers / sections / symbols / relocations / dynamic / notes / versions；前端 23 个 golden 测试将 29 个真实 ELF 的全部已解析字段与 GNU readelf 输出逐项对照；装载模型对 5 个真实 ELF 校验映射不变量、入口指令字节（objdump vs 文件）与 `PT_INTERP` 字符串（vs `readelf -l`）；
- **容器验证**：`verify.mjs` **440 项检查**通过，14 个可运行产物与 3 个失败链接情景复现，连续两次重建字节一致（M3 未改动样本，manifest 未变）；
- **质量**：`lint` / `typecheck` / `test`（19 个文件、114 个测试）/ `build` 全部通过；第 3–6 章路由级懒加载，首屏 JS 约 **159.6 KB gzip**（预算 ≤ 200 KB）、第 6 章 chunk 约 35.7 KB gzip、按需 3D chunk（Three.js）约 138.9 KB gzip、CSS 约 9.0 KB gzip；减少动效由全局 CSS 媒体查询、`useReducedMotion` 与 `prefers-reduced-motion` 检测处理；
- **CI**：`frontend`（lint/typecheck/test/build）与 `samples`（容器重建 + 校验 + 可复现性 diff）。

## 文档

- 实现计划、章节设计、实测记录与路线图：[`docs/PLAN.md`](docs/PLAN.md)（v0.8）
- 示例数据与 Linux 构建/验证环境：[`tools/samples/README.md`](tools/samples/README.md)

## 本地开发（前端）

```bash
npm install
npm run dev        # http://127.0.0.1:5173
npm run lint
npm run typecheck
npm test           # 114 tests，含 29 个真实 ELF golden 对照、第 6 章装载/页表模型测试与 M1–M3 交互/键盘测试
npm run build
```

Node 18.20.3 可运行；CI 使用 Node 20。当前解析器位于 `src/core/elf`，真实样本在 `public/samples/`，第 1–6 章交互分别在 `src/features/chapter01`–`chapter06`。第 6 章的 3D 场景使用 `three@0.188.0`，只在点击“3D 内存剧场”时由 `React.lazy` 动态加载；2D SVG 视图为默认且不依赖 WebGL。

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
| `calc` | `start.o/main.o/add.o/mul.o/log.o/pick_main.o/weak.o/strong.o/strong2.o`、`libcalc.a`、`calc`、`calc_weak`、`calc_strong`、`calc_whole`、`calc.map` | 归档成员按需抽取、PLT32/PC32/R_X86_64_64 重定位、弱/强符号覆盖、`--whole-archive`、真实失败链接情景、无 libc 静态可执行文件 |
| `tiny` | `tiny.o`、`tiny_default`、`tiny_flat`、`tiny_lma`、`tiny_merge` + 链接脚本/溢出情景 | 默认脚本、`MEMORY/SECTIONS/PHDRS` 自定义布局、VMA/LMA 分离、RWX 合并警告、区域溢出真实 ld 诊断 |
| `greet` | `libgreet.so.1`、`greet`、`greet_lazy`、`greet_norelro`、`greet_nopie` | SONAME、版本脚本 `GREET_1.0`、full/partial/no RELRO 与 lazy/NOW |
| `runtime` | `runtime` | 构造函数、析构函数、`atexit`、`__thread`（`.tdata/.tbss`、`PT_TLS`） |

所有产物均由真实 GCC/binutils/glibc 在固定 Ubuntu 24.04 容器中生成；`greet_lazy`、`tiny_lma`、`tiny_merge` 以及失败链接 `scenarios` 在 manifest 的 notes/description/linkWarnings 中标明用途与边界。`calc` 的 `scenarios.bad_order` / `duplicate_strong` 与 `tiny` 的 `scenarios.overflow` 保存真实 GNU ld 的 stderr 与退出码，不产生输出文件。

完整章节、实现效果、里程碑与风险评估见 [`docs/PLAN.md`](docs/PLAN.md)。
