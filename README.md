# ELF 漫游指南（elf_anim）

一个以交互式动画展示 ELF 结构、编译、静态链接、链接控制脚本、装载、动态链接、运行时接力与 Linux 安全/调试机制的前端学习项目。灵感来自《程序员的自我修养——链接、装载与库》，以 System V ELF gABI、x86-64 psABI 和 Linux（glibc + GNU binutils）为技术基线。

## 当前状态

**M1 文件视角、M2 生成/静态链接/链接脚本、M3 装载与内存剧场、M4 动态链接与 SONAME 链、M5 运行时与安全已完成（2026-12-25）**，下一步进入 **M6 综合实验室与发布**：

- **可交互章节**（`npm run dev` 后打开 <http://127.0.0.1:5173/>，序章 + 第 1–9 章）：
  - **序章**：一行 C 到退出的 9 站旅程地图、五种读者视角矩阵、六组真实样本卡片与本地学习进度；
  - **第 1 章 ELF 头**：真实 `hello_pie` / `hello_nopie` / `hello.o`；64 字节十六进制 + ASCII 字节显微镜、20 个字段卡片、二进制位与大小端解码同步高亮；方向键/Home/End/Enter 键盘操作；`e_entry` 定位到 `PT_LOAD` / `.text` / 文件偏移；三步小端权重演示；两道小挑战；与 GNU `readelf -h` 原文逐字段对照；
  - **第 2 章 节、段与符号**：可打开清单中全部 46 个真实 ELF；文件地图（1×/2×/4× 缩放、分类筛选、对齐空隙、PT_LOAD 叠层与 `memsz > filesz` 内存尾部）；视角透镜在文件偏移 / Section / Segment / Dynamic 四个视图间联动同一选中对象；`.bss` 文件 vs 内存教学滑杆（明确标注教学模拟）；符号表搜索/筛选、悬停仅高亮 `st_name` 字符串字节与定义节、UND 符号虚线追踪重定位；重定位表 `r_offset` / `r_info` / `r_addend` 拆解；
  - **第 3 章 编译流水线**：真实 `pipeline` 的 C 源码 → `.i` → `.s` → `.o` 四栏联动，`-O0` / `-O2` 切换；linemarkers 源码行对齐、宏展开差异（`SCALE/BONUS → 3/5`）、`.loc` 行号、`.s` 指令与 objdump 字节一一配对、`R_X86_64_PC32` 占位字节与重定位详情；可展开 `.debug_*` / `.cfi` 与原始 linemarkers；明确标注“回放真实产物，不在浏览器里编译 C”；
  - **第 4 章 静态链接**：`calc` 目标文件 + `libcalc.a` 链接工作台：三种链接顺序/归档情景（正确顺序抽取 `mul.o`、`-lcalc` 提前导致 `calc_mul` 未定义、`--whole-archive` 抽取 `mul.o + log.o`）与真实 `calc.map` / 真实 ld 报错 / `calc_whole` 符号对照；强/弱/重复强符号情景（`calc_weak` 退出码 11 / `calc_strong` 22 / 真实 multiple definition 错误）；教学布局与真实 `calc` 节/符号对照；8 条重定位公式（`S + A` / `S + A − P`）与补丁字节写入实验，逐条核对真实 `calc` 文件字节；
  - **第 5 章 链接脚本**：布局沙盘与真实 `tiny_*` 产物：默认脚本 / `link_flat.ld` / `link_lma.ld`（AT&gt; ROM，VMA/LMA 分离）/ `link_merge.ld`（同页合并为 RWE LOAD + 真实 RWX 警告）/ `link_overflow.ld`（真实 ld 区域溢出 112 B）；可切换按页分离、显式 PHDRS、AT&gt;、ROM 容量，教学模拟与真实 `readelf -S -l` 逐字段核对（如 37/37、45/45、53/53 项）；明确区分链接控制脚本（`-T`）与版本脚本（`--version-script=greet.map`）；
  - **第 6 章 装载与内存剧场**：直接读取 5 个真实 ELF（`tiny_flat`、`tiny_merge`、`hello_pie`、`hello_nopie`、`greet`）的程序头、权限、`e_entry`、节与入口指令字节；`execve` 装载时间线（校验 → load_bias → 逐 `PT_LOAD` 映射 → `PT_INTERP` → 初始栈/auxv → 寄存器/解释器交接 → 首次取指缺页 → 4 级页表建立 → TLB 回填 → 同页 TLB 命中），可手动单步、键盘 `←/→/Home/End`、播放/暂停；**2D SVG 内存剧场为默认视图**（ELF 文件段 → 虚拟地址空间 → MMU/页表/TLB → 物理帧与 CPU 寄存器），**3D Three.js 场景按需懒加载**（仅点击“3D 内存剧场”后加载独立 chunk；可播放总线数据包动画、点击 VMA 聚焦）；`/proc/<pid>/maps` 风格渐进表、程序头表、section ↔ segment ↔ mapping 视角透镜；PIE/no-PIE 与 ASLR 四情景实时对比、随机种子重掷；auxv 来源标注（真实 ELF / 参考实现 / 教学模拟）与初始栈帧；“页表走查与 TLB 实验室”可触发 TLB 命中、TLB 未命中但页表命中、按需缺页（P=0）、写只读页 / NX 取指保护错误（P=1）与 SIGSEGV，并同步显示 4 级页表、TLB 与物理帧；无 WebGL / 减少动效 / 3D 失败时自动保持或切回 2D；
  - **第 7 章 动态链接与 SONAME 链**：直接解析 greet 家族 15 个真实 ELF 的 `.plt` / `.plt.sec` / `.got` / `.got.plt`、`.rela.plt` / `.rela.dyn`、`.dynamic` 与 GNU 版本表（逐字节核对真实文件）；**PLT/GOT 电话交换台**默认在 `greet_lazy` 上走 lazy 首次调用时间线（mprotect RELRO → `call greet@plt` → `.plt.sec` 跳 GOT → GOT 初值 `0x1030` 指回 `.plt` 推索引桩 → PLT0 取 link_map/`_dl_runtime_resolve` → 简化 resolver 查 `.rela.plt[0]` → 回填 GOT → 进入 `libgreet.so.1!greet (base+0x1119)` → 返回 → 教学假设的第二次调用直达），可切到 `greet`（NOW/full RELRO：装载时一次解析全部 JUMP_SLOT，随后 GOT 页 `r--p`，惰性步骤消失）、`greet_norelro`（no RELRO，GOT 页始终 `rw-p`）与 `greet_nopie`；可选符号 `greet` / `printf` / `greet_version` 与第一次/第二次调用（第二次明确标为教学假设）；同步显示真实 `.plt`/`.plt.sec`/GOT 文件字节、`.rela.plt` 与 `.rela.dyn` 表、GOT 保留槽与各步骤状态、PT_GNU_RELRO 页范围/权限前后对比与 readelf 原文；**SONAME 档案链**区分构建期 `libgreet.so` 开发符号链接 / `-lgreet` / `-l:` 与运行期 `DT_NEEDED`，支持正常 / RPATH（`--disable-new-dtags`）/ 无 SONAME / 坏 RUNPATH 四个真实情景；**库搜索路径实验**对 23 条真实运行记录做组合切换（`LD_LIBRARY_PATH`、`LD_PRELOAD`、`greet_lazy` RUNPATH vs `greet_rpath` RPATH vs `greet_badrunpath`），展示真实退出码、stdout、stderr 与两列搜索顺序阶梯（RUNPATH 列被 LD_LIBRARY_PATH 抢先 → 777，RPATH 列仍命中 `$ORIGIN` → 12）；**符号版本实验**用 `greet.map`（GREET_1.0）与 `greet_v2.map`（GREET_2.0）对照 `.gnu.version` / VERNEED / VERDEF，切换原版 / alt_good / alt_badver（真实 `version \`GREET_1.0' not found`，exit 1）/ alt_unversioned（真实 no version information available 警告后运行）；扩展卡片含 `greet_dlopen` 真实 dlopen/dlsym 成败记录、`LD_DEBUG=bindings` 真实节选与 `ifunc_demo` 的真实 `STT_GNU_IFUNC` + `R_X86_64_IRELATIVE` 重定位；
  - **第 8 章 运行时接力（M5）**：直接解析 `runtime`、`runtime_order`、`runtime_tls`、`libtls.so.1` 四个真实 ELF；**运行时接力时间线**默认在 `runtime` 上走 18 步（`e_entry` / `_start` 整理 argc·argv·rtld_fini → 通过 GOT `0x3fd8` 调用 `__libc_start_main` → PT_TLS 建主线程静态 TLS → `_init`（DT_INIT `0x1000`）→ `.init_array[0] frame_dummy` → `.init_array[1] before_main` 真实输出 `[ctor] before main` → main 注册 `atexit(on_exit_handler)` → 读取 `fs:-8` / `fs:-4` 并 `printf` → `tls_counter += 1; tls_zero = 7` 并再次 `printf` → `return 0` → `exit(0)` → `atexit` 真实输出 → `.fini_array` 逆序 `after_main` / `__do_global_dtors_aux` → `_fini`（DT_FINI `0x1274`）→ `_exit(0)`），可切到 `runtime_order`（21 步：constructor 101/102/default、两个 atexit 按 LIFO 执行、destructor default/102/101，全部来自真实 `.init_array` / `.fini_array` 的 `R_X86_64_RELATIVE` addend 与真实输出）；每步并排显示调用栈、寄存器、真实代码字节、相关内存/TLS 状态与累计 stdout，标注 `真实 ELF 数据` / `参考实现（glibc 简化）` / `真实 ELF + 参考实现`，支持键盘 `←/→/Home/End`、播放/暂停与 reduced-motion 降级；**TLS 实验室**从真实 `PT_TLS`（`vaddr 0x3d94`、filesz 4、memsz 8）、`.tdata` `34 12 00 00`、`.tbss` 4 B 与 STT_TLS 符号推导 `tls_counter @ fs-8` / `tls_zero @ fs-4` 并核对 main 的 `fs:` 指令字节；两个教学线程各持一份 `.tdata/.tbss` 副本（`%fs` 基址为示意），写入 A 不影响 B；**IE vs GD 真实证据**：`libtls.so.1` 的 `R_X86_64_DTPMOD64/DTPOFF64` GOT 对（`tls_counter` `0x3fc0/0x3fc8`、`tls_zero` `0x3fe8/0x3ff0`）、`__tls_get_addr@GLIBC_2.3` JUMP_SLOT `0x3fb8` → `.plt.sec` 桩 `0x1050`、`tls_read` 的 `call @ 0x1131`（`66 66 48 e8 …`）与消费程序 `runtime_tls` 的 `R_X86_64_TPOFF64` 槽（`0x3fe0/0x3ff0`）和真实输出；**vDSO 卡片**可切换 `clock_gettime` 的 vDSO 快路径（auxv `AT_SYSINFO_EHDR`，无 syscall）与 syscall 慢路径（SYS_clock_gettime 228，特权级切换，标参考实现）；**小测**“before_main 里为什么能调用 puts，而更早的 printf 不行？”；
  - **第 9 章 安全、调试与 ELF 家族（M5）**：**加固仪表盘**对 9 个真实产物（`greet_lazy`、`greet`、`greet_norelro`、`greet_nopie`、`greet_hardened`、`libgreet.so.1`、`ifunc_demo`、`tiny_merge`、`tiny_flat`）做 8 项启发式检查：PIE（`e_type` + `PT_INTERP` + `DF_1_PIE`）、NX 栈（`PT_GNU_STACK`）、RELRO/BIND_NOW（`PT_GNU_RELRO` + `DT_FLAGS`/`DT_FLAGS_1`/`DT_BIND_NOW`）、W^X（`PT_LOAD` 的 W+X = `tiny_merge` 真实 RWX 段 `flags=0x7`）、栈保护（`__stack_chk_fail`；`greet_hardened` 真实引用 `__stack_chk_fail@GLIBC_2.4` + JUMP_SLOT `0x3fc0`）、FORTIFY（`__printf_chk@GLIBC_2.3.4` + GOT `0x3fd0`）、CET（`.note.gnu.property` 的 IBT+SHSTK 原始字节）、Build ID（真实 note；`tiny` 无 Build ID）；矩阵可点击，每个徽章展开**证据链**：字段值、原始字节（e_type / `Elf64_Phdr` / `Elf64_Dyn` / `Elf64_Sym` / `Elf64_Rela` / notes）、readelf 原文摘录与“启发式、不是完整安全评估”提示；**strip 实验室**对比同一个 `runtime` 的四个真实变体：未剥离（`.symtab` 44 项 / `.debug_*` 6 个 / `.dynsym` 9 项）、`runtime_stripped`（`strip --strip-all`：`.symtab` 不存在、`.debug_*` 0 个、`.dynsym` 与运行输出保留）、`runtime_debuglink`（`strip --strip-debug` + `objcopy --add-gnu-debuglink`：`.symtab` 39 项、`.debug_*` 0 个、`.gnu_debuglink` 20 B）、`runtime.debug`（`objcopy --only-keep-debug`：装入节变 NOBITS，保留 `.symtab` 44 项与 6 个 `.debug_*`）；逐字节解析 `.gnu_debuglink`（basename `runtime.debug` + 2 字节补齐 + 4 字节小端 CRC32）并对 `runtime.debug` 实算 CRC32 验证匹配；展示真实构建命令与 strip 后不变的运行输出；**ELF 家族图鉴**对比 9 个真实 ELF（`hello.o` ET_REL、`tiny_flat`/`hello_nopie`/`greet_nopie` ET_EXEC、`hello_pie`/`greet`/`runtime` ET_DYN PIE、`libgreet.so.1` ET_DYN 共享库、`runtime.debug` 调试信息文件）与 `libcalc.a` 归档（`ar t` / `nm -s` 真实输出），可查看 `e_type`/`e_machine`/`e_entry`/`e_phoff`/`e_shoff`/`e_phnum`/`e_shnum`/`PT_INTERP`/`SONAME`/`NEEDED`/前 16 字节/readelf -h 摘录；ET_CORE、`.ko`、eBPF 只做“扩展阅读 · 无真实样本”，不放伪造 ELF；附 `readelf/objdump/nm` 与 `ldd` 的安全使用提醒；
- **解析器**（`src/core/elf`）：ELF32/64、大小端、程序头/节头（含扩展编号）、字符串表、`.symtab`/`.dynsym` 与 `SHT_SYMTAB_SHNDX`、`RELA/REL`、`.dynamic`、notes、GNU 符号版本表；统一入口 `parseElf()` 返回结构化错误不抛异常；
- **真实样本与 golden**：6 个示例家族、52 个产物（46 个 ELF，含 1 个仅调试信息的 `runtime.debug`、1 个归档、5 个文本）、30 个源文件、23 个可运行输出、3 个真实失败链接情景、23 条真实 ld.so 运行实验；manifest 约 2.0 MB（SHA-256 `806cd77b…`），`facts` 覆盖 header / program headers / sections / symbols / relocations / dynamic / notes / versions；前端 `samples.golden.test.ts` 48 个测试将 46 个真实 ELF 的全部已解析字段与 GNU readelf 输出逐项对照；装载模型对 5 个真实 ELF 校验映射不变量、入口指令字节（objdump vs 文件）与 `PT_INTERP` 字符串（vs `readelf -l`）；动态链接模型对 greet 族真实字节校验 PLT/GOT/重定位、RELRO 页与版本匹配；运行时模型核对 `runtime`/`runtime_order` 的 `_start` 指令、GOT 槽、数组 RELATIVE addend、`fs:` 指令字节并逐步比对真实 stdout；安全模型校验加固证据链、strip 差异与 `.gnu_debuglink` CRC32；
- **容器验证**：`verify.mjs` **778 项检查**通过，23 个可运行产物、3 个失败链接情景与 23 条 ld.so 运行实验复现（含 `LD_DEBUG=bindings` 节选重放），连续两次重建字节一致（SHA-256 `806cd77bc900324e88851d6954844ca77859c4ec518332e7e73ae41d50a949e1`）；
- **质量**：`lint` / `typecheck` / `test`（25 个文件、180 个测试）/ `build` 全部通过；第 3–9 章路由级懒加载，首屏 JS 约 **160.2 KB gzip**（预算 ≤ 200 KB）、第 8 章 chunk 约 22.3 KB gzip、第 9 章 chunk 约 18.0 KB gzip、第 7 章 chunk 约 30.7 KB gzip、第 6 章 chunk 约 35.5 KB gzip、按需 3D chunk（Three.js）约 139.0 KB gzip、CSS 约 9.3 KB gzip；Headless Firefox 在 1440px 与 500px 下检查第 8、9 章无页面级横向溢出；减少动效由全局 CSS 媒体查询、`useReducedMotion` 与 `prefers-reduced-motion` 检测处理（第 8 章时间线在 reduced-motion 下禁用自动播放）；
- **CI**：`frontend`（lint/typecheck/test/build）与 `samples`（容器重建 + 校验 + 可复现性 diff）。

## 文档

- 实现计划、章节设计、实测记录与路线图：[`docs/PLAN.md`](docs/PLAN.md)（v1.0）
- 示例数据与 Linux 构建/验证环境：[`tools/samples/README.md`](tools/samples/README.md)

## 本地开发（前端）

```bash
npm install
npm run dev        # http://127.0.0.1:5173
npm run lint
npm run typecheck
npm test           # 180 tests，含 46 个真实 ELF golden 对照、第 6 章装载/页表模型、第 7 章 PLT/GOT/SONAME/版本模型、第 8 章运行时/TLS 模型、第 9 章安全/strip/家族模型测试与 M1–M5 交互/键盘测试
npm run build
```

Node 18.20.3 可运行；CI 使用 Node 20。当前解析器位于 `src/core/elf`，真实样本在 `public/samples/`，第 1–9 章交互分别在 `src/features/chapter01`–`chapter09`。第 6 章的 3D 场景使用 `three@0.188.0`，只在点击“3D 内存剧场”时由 `React.lazy` 动态加载；2D SVG 视图为默认且不依赖 WebGL。第 7、8、9 章没有新 3D 场景，全部使用 HTML/SVG、真实 ELF 字节与真实运行记录。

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
| `greet` | `libgreet.so.1`、`greet`、`greet_lazy`、`greet_norelro`、`greet_nopie`、`greet_hardened`、`greet_rpath`、`greet_badrunpath`、`greet_nosoname`、`libgreet_nosoname.so`、`libgreet_preload.so`、`alt_good/libgreet.so.1`、`alt_badver/libgreet.so.1`、`alt_unversioned/libgreet.so.1`、`greet_dlopen`、`ifunc_demo`、`ld_debug_bindings.txt` | SONAME 与版本脚本 `GREET_1.0`/`GREET_2.0`、full/partial/no RELRO 与 lazy/NOW、`greet_hardened`（`-O2 -D_FORTIFY_SOURCE=2 -fstack-protector-all` → 真实 `__stack_chk_fail` + `__printf_chk`）、RPATH vs RUNPATH、无 SONAME、坏 RUNPATH、LD_PRELOAD 抢占库、版本不匹配/无版本库、dlopen/dlsym、GNU IFUNC（`R_X86_64_IRELATIVE`）以及 23 条真实 ld.so 运行实验 |
| `runtime` | `runtime`、`runtime_order`、`libtls.so.1`、`runtime_tls`、`runtime_stripped`、`runtime_debuglink`、`runtime.debug` | 构造函数、析构函数、`atexit`、`__thread`（`.tdata/.tbss`、`PT_TLS`、initial-exec）；`runtime_order` 演示多构造/析构优先级与 atexit LIFO；`libtls.so.1` + `runtime_tls` 演示 global-dynamic TLS（`__tls_get_addr` + `DTPMOD64/DTPOFF64`）；`strip` / `.gnu_debuglink` / `--only-keep-debug` 真实变体 |

所有产物均由真实 GCC/binutils/glibc 在固定 Ubuntu 24.04 容器中生成；`greet_lazy`、`greet_hardened`、`tiny_lma`、`tiny_merge`、`runtime.debug` 以及失败链接 `scenarios` 在 manifest 的 notes/description/linkWarnings 中标明用途与边界。`calc` 的 `scenarios.bad_order` / `duplicate_strong` 与 `tiny` 的 `scenarios.overflow` 保存真实 GNU ld 的 stderr 与退出码，不产生输出文件。`greet` 的 `experiments` 保存 23 条真实运行记录（`LD_LIBRARY_PATH` / `LD_PRELOAD` / RPATH / RUNPATH / 无 SONAME / 版本不匹配 / dlopen，全部含退出码、stdout、stderr 与相对 cwd），第 7 章交互只是回放这些记录与真实 ELF 字节，不在浏览器里运行任何二进制。`runtime` 家族的 `runtime.debug` 由 `objcopy --only-keep-debug` 生成（装入节变为 NOBITS），`runtime_debuglink` 的 `.gnu_debuglink` 保存 `runtime.debug` 文件名 + 补齐 + 小端 CRC32，前端与测试逐字节校验。

完整章节、实现效果、里程碑与风险评估见 [`docs/PLAN.md`](docs/PLAN.md)。
