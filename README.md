# ELF 漫游指南（elf_anim）

一个以交互式动画展示 ELF 结构、编译、静态链接、链接控制脚本、装载、动态链接、运行时接力与 Linux 安全/调试机制的前端学习项目。灵感来自《程序员的自我修养——链接、装载与库》，以 System V ELF gABI、x86-64 psABI 和 Linux（glibc + GNU binutils）为技术基线。v1.0 包含“Hello 的一生”总时间线、本地 ELF 自由探索与挑战模式。

## 当前状态

**M1 文件视角、M2 生成/静态链接/链接脚本、M3 装载与内存剧场、M4 动态链接与 SONAME 链、M5 运行时与安全、M6 综合实验室与发布全部完成（2026-12-25，v1.0 正式版）**：

- **可交互章节**（`npm run dev` 后打开 <http://127.0.0.1:5173/>，序章 + 第 1–10 章，共 11 个单元）：
  - **序章**：一行 C 到退出的 4 段 10 站路线图（One journey，按生成 / 链接与成品 / 装载与运行 / 安全与综合分段）、五种读者视角矩阵、六组真实样本卡片（统一提供 ELF 产物入口与关联章节）、固定示例工程目录与 `elf-anim-samples.zip` 下载、三份 ELF 规范 PDF 附件（gABI 4.1 / x86-64 psABI / TIS ELF 1.2）；
  - **第 1 章 ELF 头**：真实 `hello_pie` / `hello_nopie` / `hello.o`；64 字节十六进制 + ASCII 字节显微镜；按真实偏移排布的字段字节地图（≥768px 为一行 8 字节、块宽 = 字段字节数的 8×8 网格；小屏自动改为按偏移分组的 2 / 3 列块列表，无横向滚动）与同屏固定高度解码面板（字段选择器 + 上 / 下一个按钮，也可直接点字段块或十六进制字节切换；宽屏右侧面板粘性跟随；展示原始字节 / 二进制位、解码结果与“有什么用 / 什么时候用”，e_entry 额外给出紧凑入口定位，切换字段不抖动）；方向键/Home/End/Enter 键盘操作；`e_entry` 定位到 `PT_LOAD` / `.text` / 文件偏移；三步小端权重演示（固定内部高度，切换步骤无布局跳动）；与 GNU `readelf -h` 原文逐字段对照；末尾「05 · From header to tables」对照程序头表（执行视图）与节头表（链接视图）为何并存（标题旁标注 `System V gABI 4.1 · Ch.4 / Ch.5` 参考位置），并结合当前样本的 `e_phoff / e_phnum / e_shoff / e_shnum` 引出第 2、4、5、6、7、9 章；
  - **第 2 章 节、段与符号**：可打开清单中全部 46 个真实 ELF；文件地图（1×/2×/4× 缩放、分类筛选、对齐空隙、PT_LOAD 叠层与 `memsz > filesz` 内存尾部）；视角透镜在文件偏移 / Section / Segment / Dynamic 四个视图间联动同一选中对象；`.bss` 文件 vs 内存教学滑杆（明确标注教学模拟）；符号表搜索/筛选、悬停仅高亮 `st_name` 字符串字节与定义节、UND 符号虚线追踪重定位；重定位表 `r_offset` / `r_info` / `r_addend` 拆解；
  - **第 3 章 编译流水线**：真实 `pipeline` 的 C 源码 → `.i` → `.s` → `.o` 四栏联动，`-O0` / `-O2` 切换；linemarkers 源码行对齐、宏展开差异（`SCALE/BONUS → 3/5`）、`.loc` 行号、`.s` 指令与 objdump 字节一一配对、`R_X86_64_PC32` 占位字节与重定位详情；可展开 `.debug_*` / `.cfi` 与原始 linemarkers；明确标注“回放真实产物，不在浏览器里编译 C”；
  - **第 4 章 静态链接**：`calc` 目标文件 + `libcalc.a` 链接工作台：三种链接顺序/归档情景（正确顺序抽取 `mul.o`、`-lcalc` 提前导致 `calc_mul` 未定义、`--whole-archive` 抽取 `mul.o + log.o`）与真实 `calc.map` / 真实 ld 报错 / `calc_whole` 符号对照；强/弱/重复强符号情景（`calc_weak` 退出码 11 / `calc_strong` 22 / 真实 multiple definition 错误）；教学布局与真实 `calc` 节/符号对照；8 条重定位公式（`S + A` / `S + A − P`）与补丁字节写入实验，逐条核对真实 `calc` 文件字节；
  - **第 5 章 链接脚本**：布局沙盘与真实 `tiny_*` 产物：默认脚本 / `link_flat.ld` / `link_lma.ld`（AT&gt; ROM，VMA/LMA 分离）/ `link_merge.ld`（同页合并为 RWE LOAD + 真实 RWX 警告）/ `link_overflow.ld`（真实 ld 区域溢出 112 B）；可切换按页分离、显式 PHDRS、AT&gt;、ROM 容量，教学模拟与真实 `readelf -S -l` 逐字段核对（如 37/37、45/45、53/53 项）；明确区分链接控制脚本（`-T`）与版本脚本（`--version-script=greet.map`）；
  - **第 6 章 装载与内存剧场**：直接读取 5 个真实 ELF（`tiny_flat`、`tiny_merge`、`hello_pie`、`hello_nopie`、`greet`）的程序头、权限、`e_entry`、节与入口指令字节；`execve` 装载时间线（校验 → load_bias → 逐 `PT_LOAD` 映射 → `PT_INTERP` → 初始栈/auxv → 寄存器/解释器交接 → 首次取指缺页 → 4 级页表建立 → TLB 回填 → 同页 TLB 命中），可手动单步、键盘 `←/→/Home/End`、播放/暂停；**2D SVG 内存剧场为默认视图**（ELF 文件段 → 虚拟地址空间 → MMU/页表/TLB → 物理帧与 CPU 寄存器），**3D Three.js 场景按需懒加载**（仅点击“3D 内存剧场”后加载独立 chunk；可播放总线数据包动画、点击 VMA 聚焦）；`/proc/<pid>/maps` 风格渐进表、程序头表、section ↔ segment ↔ mapping 视角透镜；PIE/no-PIE 与 ASLR 四情景实时对比、随机种子重掷；auxv 来源标注（真实 ELF / 参考实现 / 教学模拟）与初始栈帧；“页表走查与 TLB 实验室”可触发 TLB 命中、TLB 未命中但页表命中、按需缺页（P=0）、写只读页 / NX 取指保护错误（P=1）与 SIGSEGV，并同步显示 4 级页表、TLB 与物理帧；无 WebGL / 减少动效 / 3D 失败时自动保持或切回 2D；
  - **第 7 章 动态链接与 SONAME 链**：直接解析 greet 家族 15 个真实 ELF 的 `.plt` / `.plt.sec` / `.got` / `.got.plt`、`.rela.plt` / `.rela.dyn`、`.dynamic` 与 GNU 版本表（逐字节核对真实文件）；**PLT/GOT 电话交换台**默认在 `greet_lazy` 上走 lazy 首次调用时间线（mprotect RELRO → `call greet@plt` → `.plt.sec` 跳 GOT → GOT 初值 `0x1030` 指回 `.plt` 推索引桩 → PLT0 取 link_map/`_dl_runtime_resolve` → 简化 resolver 查 `.rela.plt[0]` → 回填 GOT → 进入 `libgreet.so.1!greet (base+0x1119)` → 返回 → 教学假设的第二次调用直达），可切到 `greet`（NOW/full RELRO：装载时一次解析全部 JUMP_SLOT，随后 GOT 页 `r--p`，惰性步骤消失）、`greet_norelro`（no RELRO，GOT 页始终 `rw-p`）与 `greet_nopie`；可选符号 `greet` / `printf` / `greet_version` 与第一次/第二次调用（第二次明确标为教学假设）；同步显示真实 `.plt`/`.plt.sec`/GOT 文件字节、`.rela.plt` 与 `.rela.dyn` 表、GOT 保留槽与各步骤状态、PT_GNU_RELRO 页范围/权限前后对比与 readelf 原文；**SONAME 档案链**区分构建期 `libgreet.so` 开发符号链接 / `-lgreet` / `-l:` 与运行期 `DT_NEEDED`，支持正常 / RPATH（`--disable-new-dtags`）/ 无 SONAME / 坏 RUNPATH 四个真实情景；**库搜索路径实验**对 23 条真实运行记录做组合切换（`LD_LIBRARY_PATH`、`LD_PRELOAD`、`greet_lazy` RUNPATH vs `greet_rpath` RPATH vs `greet_badrunpath`），展示真实退出码、stdout、stderr 与两列搜索顺序阶梯（RUNPATH 列被 LD_LIBRARY_PATH 抢先 → 777，RPATH 列仍命中 `$ORIGIN` → 12）；**符号版本实验**用 `greet.map`（GREET_1.0）与 `greet_v2.map`（GREET_2.0）对照 `.gnu.version` / VERNEED / VERDEF，切换原版 / alt_good / alt_badver（真实 `version \`GREET_1.0' not found`，exit 1）/ alt_unversioned（真实 no version information available 警告后运行）；扩展卡片含 `greet_dlopen` 真实 dlopen/dlsym 成败记录、`LD_DEBUG=bindings` 真实节选与 `ifunc_demo` 的真实 `STT_GNU_IFUNC` + `R_X86_64_IRELATIVE` 重定位；
  - **第 8 章 运行时接力（M5）**：直接解析 `runtime`、`runtime_order`、`runtime_tls`、`libtls.so.1` 四个真实 ELF；**运行时接力时间线**默认在 `runtime` 上走 18 步（`e_entry` / `_start` 整理 argc·argv·rtld_fini → 通过 GOT `0x3fd8` 调用 `__libc_start_main` → PT_TLS 建主线程静态 TLS → `_init`（DT_INIT `0x1000`）→ `.init_array[0] frame_dummy` → `.init_array[1] before_main` 真实输出 `[ctor] before main` → main 注册 `atexit(on_exit_handler)` → 读取 `fs:-8` / `fs:-4` 并 `printf` → `tls_counter += 1; tls_zero = 7` 并再次 `printf` → `return 0` → `exit(0)` → `atexit` 真实输出 → `.fini_array` 逆序 `after_main` / `__do_global_dtors_aux` → `_fini`（DT_FINI `0x1274`）→ `_exit(0)`），可切到 `runtime_order`（21 步：constructor 101/102/default、两个 atexit 按 LIFO 执行、destructor default/102/101，全部来自真实 `.init_array` / `.fini_array` 的 `R_X86_64_RELATIVE` addend 与真实输出）；每步并排显示调用栈、寄存器、真实代码字节、相关内存/TLS 状态与累计 stdout，标注 `真实 ELF 数据` / `参考实现（glibc 简化）` / `真实 ELF + 参考实现`，支持键盘 `←/→/Home/End`、播放/暂停与 reduced-motion 降级；**TLS 实验室**从真实 `PT_TLS`（`vaddr 0x3d94`、filesz 4、memsz 8）、`.tdata` `34 12 00 00`、`.tbss` 4 B 与 STT_TLS 符号推导 `tls_counter @ fs-8` / `tls_zero @ fs-4` 并核对 main 的 `fs:` 指令字节；两个教学线程各持一份 `.tdata/.tbss` 副本（`%fs` 基址为示意），写入 A 不影响 B；**IE vs GD 真实证据**：`libtls.so.1` 的 `R_X86_64_DTPMOD64/DTPOFF64` GOT 对（`tls_counter` `0x3fc0/0x3fc8`、`tls_zero` `0x3fe8/0x3ff0`）、`__tls_get_addr@GLIBC_2.3` JUMP_SLOT `0x3fb8` → `.plt.sec` 桩 `0x1050`、`tls_read` 的 `call @ 0x1131`（`66 66 48 e8 …`）与消费程序 `runtime_tls` 的 `R_X86_64_TPOFF64` 槽（`0x3fe0/0x3ff0`）和真实输出；**vDSO 卡片**可切换 `clock_gettime` 的 vDSO 快路径（auxv `AT_SYSINFO_EHDR`，无 syscall）与 syscall 慢路径（SYS_clock_gettime 228，特权级切换，标参考实现）；**小测**“before_main 里为什么能调用 puts，而更早的 printf 不行？”；
  - **第 9 章 安全、调试与 ELF 家族（M5）**：**加固仪表盘**对 9 个真实产物（`greet_lazy`、`greet`、`greet_norelro`、`greet_nopie`、`greet_hardened`、`libgreet.so.1`、`ifunc_demo`、`tiny_merge`、`tiny_flat`）做 8 项启发式检查：PIE（`e_type` + `PT_INTERP` + `DF_1_PIE`）、NX 栈（`PT_GNU_STACK`）、RELRO/BIND_NOW（`PT_GNU_RELRO` + `DT_FLAGS`/`DT_FLAGS_1`/`DT_BIND_NOW`）、W^X（`PT_LOAD` 的 W+X = `tiny_merge` 真实 RWX 段 `flags=0x7`）、栈保护（`__stack_chk_fail`；`greet_hardened` 真实引用 `__stack_chk_fail@GLIBC_2.4` + JUMP_SLOT `0x3fc0`）、FORTIFY（`__printf_chk@GLIBC_2.3.4` + GOT `0x3fd0`）、CET（`.note.gnu.property` 的 IBT+SHSTK 原始字节）、Build ID（真实 note；`tiny` 无 Build ID）；矩阵可点击，每个徽章展开**证据链**：字段值、原始字节（e_type / `Elf64_Phdr` / `Elf64_Dyn` / `Elf64_Sym` / `Elf64_Rela` / notes）、readelf 原文摘录与“启发式、不是完整安全评估”提示；**strip 实验室**对比同一个 `runtime` 的四个真实变体：未剥离（`.symtab` 44 项 / `.debug_*` 6 个 / `.dynsym` 9 项）、`runtime_stripped`（`strip --strip-all`：`.symtab` 不存在、`.debug_*` 0 个、`.dynsym` 与运行输出保留）、`runtime_debuglink`（`strip --strip-debug` + `objcopy --add-gnu-debuglink`：`.symtab` 39 项、`.debug_*` 0 个、`.gnu_debuglink` 20 B）、`runtime.debug`（`objcopy --only-keep-debug`：装入节变 NOBITS，保留 `.symtab` 44 项与 6 个 `.debug_*`）；逐字节解析 `.gnu_debuglink`（basename `runtime.debug` + 2 字节补齐 + 4 字节小端 CRC32）并对 `runtime.debug` 实算 CRC32 验证匹配；展示真实构建命令与 strip 后不变的运行输出；**ELF 家族图鉴**对比 9 个真实 ELF（`hello.o` ET_REL、`tiny_flat`/`hello_nopie`/`greet_nopie` ET_EXEC、`hello_pie`/`greet`/`runtime` ET_DYN PIE、`libgreet.so.1` ET_DYN 共享库、`runtime.debug` 调试信息文件）与 `libcalc.a` 归档（`ar t` / `nm -s` 真实输出），可查看 `e_type`/`e_machine`/`e_entry`/`e_phoff`/`e_shoff`/`e_phnum`/`e_shnum`/`PT_INTERP`/`SONAME`/`NEEDED`/前 16 字节/readelf -h 摘录；ET_CORE、`.ko`、eBPF 只做“扩展阅读 · 无真实样本”，不放伪造 ELF；附 `readelf/objdump/nm` 与 `ldd` 的安全使用提醒；
  - **第 10 章 综合实验室（M6）**：
    - **“Hello 的一生”总时间线（15 站）**：`hello.c` → `pipeline.i`/`pipeline_O0.s`（第 3 章真实流水线样本）→ `hello.o`（ET_REL、`.rela.text` 的 `R_X86_64_PC32 .rodata` 与 `R_X86_64_PLT32 puts`）→ `link_flat.ld` / `tiny_flat`（真实 MEMORY/SECTIONS/PHDRS、`.data` VMA=LMA=0x402000）→ `hello_pie`（4 个 PT_LOAD、e_entry 0x1060）→ ELF 头/节/段与 NOBITS `.bss` → execve 装载（PT_LOAD RVA + 页对齐权限 + 固定演示基址 0x555555554000 + 解释器）→ ld.so/PLT/GOT（`DT_NEEDED libc.so.6`、full RELRO + BIND_NOW、`.plt.sec` 0x1050 真实字节、GOT 0x3fd0 初值 0x1030、main 调用点 0x115b `e8 f0 fe ff ff`）→ `_start`（`lea rdi → main 0x1149`、GOT 0x3fd8 → `__libc_start_main@GLIBC_2.34`、hlt 0x1085）→ `.init_array`/`.fini_array`（0x3db8 → `frame_dummy` 0x1140、0x3dc0 → `__do_global_dtors_aux` 0x1100、`R_X86_64_RELATIVE`，hello_pie 无 PT_TLS）→ `main`（真实 stdout `Hello from ELF!`）→ `exit → _fini → _exit`（退出码 0）→ 加固证据链（PIE/full RELRO/NX/W^X/CET，canary/FORTIFY 未命中）→ 调试与剥离（`.symtab` 36 项、`.dynsym` 7 项、6 个 `.debug_*`）→ 回望；每步同步更新**文件 / 地址空间 / 调用栈**三联面板，支持键盘 `←/→/Home/End`、播放/暂停、reduced-motion 禁用自动播放与 **6 个视角透镜**（文件、链接器、装载器、动态链接器、运行时、安全/调试），真实字段、参考实现、教学模拟逐项标注，每站可跳回对应章节；
    - **自由探索（本地解析，不上传）**：上传本地 ELF（拖拽或文件选择，≤64 MB；>1 MB 自动交给 Web Worker，Worker 不可用时回退主线程；解析完成后 Worker 立即 `terminate`）或选择 8 个内置真实样本（`greet_hardened`、`hello_pie`、`greet_lazy`、`runtime`、`libtls.so.1`、`runtime.debug`、`hello.o`、`tiny_flat`）；用五个视角透镜查看 ELF 头与前 64 字节、节头表、`.dynsym`/`.symtab`（可过滤）、`.rela.*` 重定位、程序头与段权限、`.dynamic`（`SONAME`/`NEEDED`/`RUNPATH`/`RPATH`/`BIND_NOW`）、GNU 版本表（VERNEED/VERDEF）、notes（Build ID/ABI/CET）与第 9 章的加固启发式证据；对非 ELF、空文件、截断、超 64 MB、ELF32、大端、非 x86-64 架构返回结构化中文提示（含 `readelf -h` 建议），错误可一键改用内置样本恢复；**无任何上传请求**、不执行 ELF 中的机器码；
    - **挑战模式（13 道选择题 + 2 个操作任务）**：覆盖节/段、`.bss`、`hello.o` 重定位、`tiny_flat` VMA/LMA、链接脚本 vs 版本脚本、`greet` 的 GOT/PLT、SONAME/NEEDED、PIE + ASLR、`R_X86_64_RELATIVE` 计算、`_start` 寄存器、`runtime` 初始化顺序、`greet_hardened` FORTIFY 证据、`strip --strip-all` 保留 `.dynsym` 等；答错显示正确答案与解释，并可**一键回到对应章节**或**跳到总时间线相关步骤**；2 个操作任务在真实操作后自动完成（走到“装载”站；在自由探索解析 ELF 并打开“安全 / 加固”透镜）；进度保存在 `localStorage`（刷新保留、可重置、全部完成有提示）；
    - **命令速查与规范链接**：6 组命令（`readelf`、`objdump`、`nm`、`ldd`/`ldconfig`、`strace`、`strip`/`objcopy`/`gdb`）与 8 条规范 / 手册链接；明确提示 `ldd` 在 glibc 上可能以 `LD_TRACE_LOADED_OBJECTS` 触发执行，分析不可信样本优先 `readelf -d`；
- **解析器**（`src/core/elf`）：ELF32/64、大小端、程序头/节头（含扩展编号）、字符串表、`.symtab`/`.dynsym` 与 `SHT_SYMTAB_SHNDX`、`RELA/REL`、`.dynamic`、notes、GNU 符号版本表；统一入口 `parseElf()` 返回结构化错误不抛异常；
- **真实样本与 golden**：6 个示例家族、52 个产物（46 个 ELF，含 1 个仅调试信息的 `runtime.debug`、1 个归档、5 个文本）、30 个源文件、23 个可运行输出、3 个真实失败链接情景、23 条真实 ld.so 运行实验；manifest 约 2.0 MB（SHA-256 `806cd77b…`），`facts` 覆盖 header / program headers / sections / symbols / relocations / dynamic / notes / versions；前端 `samples.golden.test.ts` 48 个测试将 46 个真实 ELF 的全部已解析字段与 GNU readelf 输出逐项对照；装载模型对 5 个真实 ELF 校验映射不变量、入口指令字节（objdump vs 文件）与 `PT_INTERP` 字符串（vs `readelf -l`）；动态链接模型对 greet 族真实字节校验 PLT/GOT/重定位、RELRO 页与版本匹配；运行时模型核对 `runtime`/`runtime_order` 的 `_start` 指令、GOT 槽、数组 RELATIVE addend、`fs:` 指令字节并逐步比对真实 stdout；安全模型校验加固证据链、strip 差异与 `.gnu_debuglink` CRC32；
- **容器验证**：`verify.mjs` **778 项检查**通过，23 个可运行产物、3 个失败链接情景与 23 条 ld.so 运行实验复现（含 `LD_DEBUG=bindings` 节选重放），连续两次重建字节一致（SHA-256 `806cd77bc900324e88851d6954844ca77859c4ec518332e7e73ae41d50a949e1`）；
- **质量**：`lint` / `typecheck` / `test`（**30 个文件、209 个测试**）/ `build` 全部通过；第 3–10 章路由级懒加载，首屏 JS 约 **165.6 KB gzip**（预算 ≤ 200 KB）、第 10 章 chunk 约 54.0 KB gzip（含总时间线 / 自由探索 / 挑战模式 / 速查表）、共享的 `runtimeModel` / `dynModel` / `secModel` chunk 约 11.3 / 7.6 / 7.1 KB gzip、Worker chunk 47.6 KB（原始）、第 8/9 章约 11.9 / 11.6 KB gzip、第 7 章约 24.2 KB gzip、第 6 章约 35.5 KB gzip、按需 3D chunk（Three.js）约 139.0 KB gzip、CSS 约 9.7 KB gzip；Headless Firefox 在 1440px 与 500px 下检查第 10 章无页面级横向溢出（`scrollWidth === clientWidth`），并在真实浏览器里验证了本地 ELF 上传、错误恢复与 **1.01 MiB 文件经 Web Worker 解析（开发服务 83 ms / 生产预览 106 ms）**；DOM 审计无未命名按钮 / 链接 / 输入框、无重复 id、单 h1、标题层级连贯；减少动效由全局 CSS 媒体查询、`useReducedMotion` 与 `prefers-reduced-motion` 检测处理（第 8 章与第 10 章时间线在 reduced-motion 下禁用自动播放）；
- **CI**：`frontend`（lint/typecheck/test/build）与 `samples`（容器重建 + 校验 + 可复现性 diff）。

## 文档

- 实现计划、章节设计、实测记录与路线图：[`docs/PLAN.md`](docs/PLAN.md)（v1.1，M0–M6 全部完成）
- 示例数据与 Linux 构建/验证环境：[`tools/samples/README.md`](tools/samples/README.md)

## 本地开发（前端）

```bash
npm install
npm run dev        # http://127.0.0.1:5173
npm run lint
npm run typecheck
npm test           # 209 tests，含 46 个真实 ELF golden 对照、第 6 章装载/页表模型、第 7 章 PLT/GOT/SONAME/版本模型、第 8 章运行时/TLS 模型、第 9 章安全/strip/家族模型、第 10 章总时间线/本地上传解析（含 Worker 客户端）/挑战与速查数据测试与 M1–M6 交互/键盘测试
npm run build
```

Node 18.20.3 可运行；CI 使用 Node 20。当前解析器位于 `src/core/elf`，真实样本在 `public/samples/`，第 1–10 章交互分别在 `src/features/chapter01`–`chapter10`。第 6 章的 3D 场景使用 `three@0.188.0`，只在点击“3D 内存剧场”时由 `React.lazy` 动态加载；2D SVG 视图为默认且不依赖 WebGL。第 7–10 章没有新 3D 场景，全部使用 HTML/SVG、真实 ELF 字节、真实运行记录与浏览器本地解析。

### 示例工程目录、下载包与规范附件

- 固定目录（解压 `public/downloads/elf-anim-samples.zip` 后为 `elf-anim-samples/`，与站内 `/samples/` 同构）：

```text
elf-anim-samples/
├─ README.md
├─ manifest.json
├─ src/                    # 30 个源文件 / 脚本
│  ├─ hello/hello.c        # 第 1、2、10 章
│  ├─ pipeline/pipeline.c  # 第 3 章（独立流水线样本）
│  ├─ calc/                # 第 4 章
│  ├─ tiny/                # 第 5、6 章
│  ├─ greet/               # 7 章
│  └─ runtime/             # 第 8、9 章
├─ hello/ · pipeline/ · calc/          # 真实产物
└─ tiny/ · greet/ · runtime/           # 真实产物
```

- 下载包包含 `src/` 30 个源文件、52 个真实产物（46 个 ELF）、`manifest.json` 与 `README.md`，共 84 个文件；`sources[].path` / `artifacts[].path` 都相对包根目录解析。站内描述统一使用 `src/<family>/...` 与 `<family>/...`；第 3 章明确使用独立样本 `src/pipeline/pipeline.c`，第 10 章“Hello 的一生”主源码为 `src/hello/hello.c`。
- 重新生成下载包：`npm run samples:package`（`tools/samples/package.py`，确定性 ZIP：`352,034 B`，SHA-256 `982098df92e8892f8103faa1e4ed3f70a88be10d91e7a5c345f319a6e85932c4`；两次生成字节一致）。
- 规范附件位于 `public/downloads/specs/`：`system-v-abi-gabi4.1.pdf`（845,798 B，gABI 4.1 官方 PDF）、`x86-64-psabi.pdf`（510,003 B，x86-64 psABI master 构建快照，2026-12-25）、`elf-1.2.pdf`（345,215 B，TIS ELF 1.2 历史文档）；附 `README.txt` 记录来源、日期与 SHA-256。

### 第 10 章实现备注

- `src/features/chapter10/capstoneModel.ts`（纯函数）：用真实 `hello.c`、`hello.o`、`hello_pie`、`tiny_flat`、`pipeline.i`/`pipeline_O0.s` 与 `link_flat.ld` 生成 15 站时间线；`hello_pie` 的 `_start` 0x1060、`lea rdi → main 0x1149`、GOT 0x3fd8、hlt 0x1085、`frame_dummy` 0x1140、`__do_global_dtors_aux` 0x1100、`.plt.sec` 0x1050、GOT 0x3fd0 初值 0x1030、调用点 0x115b 均从文件字节 / 符号 / 重定位推导；固定演示基址 0x555555554000 与 glibc 流程分别标为教学模拟 / 参考实现。
- `uploadModel.ts` + `workerClient.ts` + `elfParse.worker.ts`：预检只读 `e_ident`/`e_machine` 等前 64 字节，支持范围锁定 Linux x86-64 ELF64 小端；分析视图是可结构化克隆的纯数据，因此同一套 `buildUploadAnalysis()` 既可在主线程运行，也可在 Worker 中运行；Worker 失败 / 被禁用时自动回退主线程。解析失败不抛出到页面，预检错误带 `code` / 中文说明 / 建议。
- 没有新增样本：`public/samples/manifest.json` 仍为 M5 的 6 家族 / 52 产物 / 46 ELF，大小 2,045,481 B，SHA-256 `806cd77bc900324e88851d6954844ca77859c4ec518332e7e73ae41d50a949e1`；`npm run samples:verify` 仍为 **778 项检查**通过。

## 静态部署（v1.0）

```bash
npm ci
npm run build      # 生成 dist/；Vite base 为 './'，资源与 Worker 使用相对路径
npm run preview    # 本地预览生产构建（默认 http://127.0.0.1:4173）
```

- 纯静态站点，**不需要后端、数据库或上传接口**；把 `dist/` 部署到 GitHub Pages、Cloudflare Pages、Netlify、Nginx 或任意对象存储即可（子路径部署也不需要改 `base`）。
- 路由使用 `HashRouter`（`/#/ch/00` … `/#/ch/10`），服务器**不需要 SPA 重写规则**；`dist/samples/`（真实样本、`manifest.json`、源码与 `samples/src/`）与 `dist/downloads/`（示例包 ZIP 与规范 PDF 附件）必须与 `assets/` 一起发布。
- 第 10 章的自由探索完全在浏览器本地读取 `File.arrayBuffer()`；超过 1 MB 的文件交给静态 Worker 资源 `assets/elfParse.worker-*.js`，不会发起网络上传。建议对带内容哈希的 `assets/*` 设置长缓存，对 `samples/manifest.json` 使用较短缓存（或部署时随版本刷新）。
- 推荐通过 HTTPS 提供页面，以保证 `File`、Web Worker 与 `localStorage` 进度在浏览器中的正常行为；若站点需要 CSP，请允许同源脚本与 Worker（`script-src 'self'`、`worker-src 'self'`）；本项目 Worker 是同源模块脚本，不需要 `blob:` 或 `eval`。

## 验证与无障碍记录（M6，2026-12-25）

- **自动化**：`npm run lint`、`npm run typecheck`、`npm test`（30 文件 / 209 测试）、`npm run build` 通过；`npm run samples:verify` 778 项检查通过，manifest 哈希未变；两次 `npm run build` 输出一致。
- **真实浏览器（Headless Firefox，1440×1000 与 500×900）**：第 10 章在桌面与窄屏均无页面级横向溢出；时间线 15 站、视角透镜、内置样本五透镜、上传成功 / 错误（非 ELF、ELF32、大端、AArch64、截断）/ 恢复、挑战答错→跳转、操作任务自动完成、速查表与规范链接全部实测；真实 **1.01 MiB 本地 ELF 通过 Web Worker 解析**（开发服务 83 ms / 生产预览 106 ms；页面无网络上传）。
- **无障碍与减少动效**：DOM 审计无未命名按钮 / 链接 / 输入框，无重复 id，单 h1，标题层级 h1→h2→h3→h4 连贯；时间线可用键盘 `←/→/Home/End` 单步，所有透镜 / 步骤点 / 选项均为原生按钮并带 `aria-pressed`；跳过导航链接在首次 Tab 可见；`prefers-reduced-motion` 下禁用自动播放与平滑滚动，仍可手动单步；错误 / 状态区域使用 `role="alert"` / `role="status"`。
- **说明**：本次发布环境没有可用的 Chrome / Lighthouse 运行器，未生成 Lighthouse 分数；以上为构建体积、真实浏览器交互、DOM 审计与减少动效检查的直接结果。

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
npm run samples:package  # 从 public/samples 重新生成确定性下载包 public/downloads/elf-anim-samples.zip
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

M6（第 10 章综合实验室）没有新增样本：manifest 保持 M5 的 6 家族 / 52 产物 / 46 ELF、2,045,481 B 与 SHA-256 `806cd77b…`；综合实验室只复用并再次核对上述真实产物。

完整章节、实现效果、里程碑与风险评估见 [`docs/PLAN.md`](docs/PLAN.md)。
