# ELF 漫游指南（elf_anim）

把一行 C 代码从编译、链接、装载到退出的整条旅程，变成可以在浏览器里逐字节、逐阶段翻看的交互式指南。

站点面向想理解 Linux 程序“从源码到进程”的读者，以 **Linux x86-64 ELF64 小端** 为对象，以 **System V ELF gABI 4.1**、**x86-64 psABI** 以及 **Linux / glibc / GNU binutils** 的实际行为为技术基线。全书围绕真实编译出来的 ELF 文件组织：既展示产物字节和 `readelf` / `objdump` 输出，也回放 `ld.so` 与程序本身的真实运行记录。灵感来自《程序员的自我修养——链接、装载与库》。

## 项目意图

- **让结构落到真实字节上**：ELF 规范和教材里的表格容易停留在抽象定义。这里每一个字段、节、段、重定位或符号，都可以直接点回它所在的文件字节和工具输出。
- **把分散的环节串成一条链路**：序章先给出一张全链路地图；第 1–10 章依次走过生成、静态链接、布局、装载、动态链接与运行时；第 10 章再用“Hello 的一生”总时间线回到整体。
- **说清楚每条结论的依据**：站点把内容分为 **真实产物**、**参考实现**（如简化的 glibc 流程）与 **教学模拟**（如固定演示基址、教学线程），逐项标注，不拿示意数据冒充实测。
- **让读者能继续自己验证**：提供真实样本下载包、三份 ELF 规范原文，以及只在本机浏览器内解析的 ELF 自由探索；读完可以拿下载包在本地用 `readelf` 等工具复现。

## 内容结构

站点由 **序章 + 10 个章节** 组成（`/#/ch/00` … `/#/ch/10`）：

| 单元 | 主题 | 主要交互与观察点 |
| --- | --- | --- |
| 序章 | 一张地图，多重视角 | 4 段 10 站的全链路地图、五种读者视角矩阵、六组真实样本卡片、示例包与规范 PDF 下载 |
| 第 1 章 | ELF 头：文件的身份证 | 通用 ELF64 头结构：按真实偏移排布的 8 列字段字节地图与同屏解码面板（字段宽度、字节位置、取值含义、用途）；2D 字节动画演示小端字节归位（规范常量示例，计算过程为下方文字备注）；`readelf -h` 输出行 ↔ 字段对照；从 ELF 头引出程序头表与节头表 |
| 第 2 章 | 节、段与符号：文件里的地图 | 固定以真实 `hello_pie` 为例（不提供样本切换与源码去向模块）：先看常见节 / 段成员列表与当前文件实例；再沿 ELF 头逐步走链接视角（`e_shoff` → 节头表 → `.shstrtab` → `.text` / `.data` → `sh_link` / `sh_info`）与装载视角（`e_phoff` → 程序头表 → `PT_LOAD` → 文件偏移 / 内存映射 / `.bss` 零填充尾部）。查找过程统一为一体化左右两栏：左栏为缩小居中的连续紧凑纵向内存空间（地址标在内存块左侧，不连续处插入灰色“不相关区间”，不相干结构灰色，关联箭头走右侧侧边），右栏为宽度更窄的统一步骤栏：当前查询卡（结构 / 地址 / 结果 / 说明 / 公式备注）与紧凑步骤记录，步进控制固定在整块底部；外层不再套整块边框与标题行（左右栏直接并排，内部保留各自面板框），左栏内存区固定预留 680×544 比例高度（最大宽度 540px 居中）并去掉内层边框，箭头带 1–4 数字编号；右栏字体更小、更紧凑并与左栏等高，使整块控制在一屏内可操作；随后在文件地图（类 profiler 的键盘交互：`W` / `S` 连续缩放、`A` / `D` 左右移动，附缩放 / 复位按钮与筛选、对齐空隙、`PT_LOAD` 叠层及全背景图例卡片）、四视角联动透镜、`.bss` 来历与作用说明与符号 / 重定位面板中自由对照；末尾小结归纳两条路线并引出第 3 章编译流水线 |
| 第 3 章 | 从 C 到机器码：编译 | 按“总—分—总”展开：先总览编译（预处理 `gcc -E` → 编译 `gcc -S` → 汇编 `gcc -c` → 链接留给第 4 章）与真实 `pipeline_O0.o` 的 `ET_REL` 事实条；随后在真实 `.i` / `.s` / `.o` 对照中点击任意 C 行、`.s` 指令或 `.o` 指令（默认锁定 helper 第 20 行首条指令、选中项自动滚入视野、`.o` 可回跳第 2 章文件地图、原始 `.i` 解释 linemarkers），并可切换 `-O0` / `-O2` 直接在列中查看内联、文本节与重定位变化；新增 `03 · ELF layout` 以真实 `pipeline_O0.o` 给出完整文件布局（ELF 头 → 按偏移排列的 22 个节 → 节头表，标出偏移 / 大小 / 对齐间隙）与 ET_REL 内存视图（无程序头、sh_addr 全 0、可分配节与符号落点、不可分配节说明）；末尾 `04 · Wrap-up` 精简三个编译阶段并引出第 4 章静态链接 |
| 第 4 章 | 静态链接：符号决议与重定位 | 按“总—分—总”展开：`01 Overview` 用真实 `calc` 家族给出静态链接全貌、输出事实条（12136 B、`ET_EXEC`、`e_entry 0x401000`、4 个 `PT_LOAD`）与链接器读 / 写卡；`02 模块拼图` 用一张同时展开的三栏拼接流程图说明多个 `.o` / `.a` 如何变成可执行 `calc`：输入模块与 `libcalc.a`（抽取 `mul.o`、跳过 `log.o`、各自贡献的 `.text` / `.rodata` / `.data` / `.bss` 拼图片段）→ 链接器的符号决议、同名节合并（含来源模块）与重定位校验 → 输出节中的拼图片段与 `calc` 最终事实（不分步播放）；`03 源码到 ELF` 再把每个源码项展开到输入对象、归档 / 符号、布局与重定位细节：文件标签页贴出 `start.S` / `main.c` / `add.c` / `mul.c` / `log.c` 真实源码，点源码行或文件标签四栏同步，用节色左条、同名符号 chip 与相同字段值关联，第 2–4 栏以 `Elf64_Sym` / `Elf64_Shdr` + `Elf64_Phdr` / `Elf64_Rela` 字段展示；`04 · Symbol resolution` 用并列三列流程图动画同时展示“只有弱定义 → `calc_weak`（WEAK，退出码 11）”“强定义覆盖弱定义 → `calc_strong`（GLOBAL，退出码 22）”“两个强定义 → 真实 ld 报错”，每列沿“输入定义 → 链接器选择 → 最终输出”显示脉冲动画并在卡片内对照真实产物；`05 · Relocation` 以 `R_X86_64_PLT32` / `R_X86_64_PC32` / `R_X86_64_64` 三种经典类型各一条为例，用极简三列流程展示重定位：`汇编片段` 只显示附近几条真实汇编 / `.quad` 伪指令（目标行背景高亮、目标字节同节色高亮），`代入公式` 用单色 `S + A − P` / `S + A` 规则和一行具体数值直接算出结果（最终值用独立颜色突出），结果块直接显示真实字节与文件一致性；汇总核对真实文件 8 / 8 字节；`06 · Wrap-up` 只收束“符号决议 + 重定位”两条关键规则并引出第 5 章链接脚本（合并输入节与布局、数据与边界、输出 ELF 落点不再单设小节） |
| 第 5 章 | 链接控制脚本：谁决定地址与布局 | 按“总—分—总”展开：承接第 4 章，用一组真实案例 `tiny.S` → `tiny.o` + `link_flat.ld` → `tiny_flat` 串起全章；先贴出 `tiny.S` 源码并逐段映射到 `.rodata` / `.data` / `.bss` / `.text` 的地址、大小与 `PT_LOAD`，再用流程动画说明链接脚本不参与编译、只在链接阶段生效；6 步走查按 `link_flat.ld` 的五处关键语句（变量 `.` 与 `MEMORY` → `SECTIONS + ALIGN(0x1000)` → `.data` 与 `.bss NOLOAD` → `PHDRS` → `ENTRY` 与 `/DISCARD/`）对照真实 `tiny_flat` 并同步 03 脚本高亮；布局沙盘只保留这一份真实脚本，提供可点击脚本行 / 特性卡片与逐节放置动画（37 / 37 项 readelf 对照）；04 用表格区分链接脚本与版本脚本；数据与边界给出真实 / 教学模拟范围、复验命令与 2 条构建命令，末尾小结并引出第 6 章装载 |
| 第 6 章 | 装载：从文件到进程 | 按“总—分—总”展开：先承接第 5 章的 `PT_LOAD`，总览 `execve` 五步（校验 ELF 头与程序头表 → 决定 `load_bias` → 逐 `PT_LOAD` 建立 VMA → `PT_INTERP` / 初始栈与 auxv → 第一次取指缺页与 TLB），说明内核读什么（ELF 头、程序头表、`PT_LOAD` 文件页）与写什么（VMA、页表 / 物理帧、初始栈、寄存器），并用 5 个真实 ELF（`tiny_flat` / `tiny_merge` / `hello_pie` / `hello_nopie` / `greet`）给出装载事实与 `tiny_flat` 落点；再跟 6 步走查（`tiny_flat` 的 `ET_EXEC` / `e_entry 0x400000` / 3 个 `PT_LOAD` → `load_bias 0` → `0x400000 r-xp` / `0x401000 r--p` / `0x402000 rw-p` 与零填充 `0x48` → `rsp` 16 字节对齐与 `AT_ENTRY 0x400000` → 首取指 TLB 未命中、PML4 缺失、4 个页表页 + 帧 #2、TLB 回填 → 对照 `hello_pie` 的 `PT_INTERP` 与 `ld.so` 交接），步骤同步 03 的样本与时间线步骤；随后在装载时间线（11 / 14 步）、默认 2D SVG 内存剧场（3D Three.js 按需懒加载 + 回退）、页表走查与 TLB 实验室、程序头表、Section ↔ Segment ↔ Mapping 透镜、PIE / no-PIE / ASLR 对比与初始栈 / auxv 中自由对照；数据与边界给出真实 / 教学模拟范围、5 条构建命令、`readelf` / `objdump` 复验命令与真实运行输出，末尾小结并引出第 7 章动态链接 |
| 第 7 章 | 动态链接：第一次调用 puts 与 SONAME 链 | 直接解析 `greet` 家族的 `.plt` / `.plt.sec` / `.got` / `.rela.*` / `.dynamic` 与版本表；PLT/GOT 电话交换台（lazy 首次绑定 vs NOW、RELRO 开关）；SONAME 与 `DT_NEEDED` 档案链；库搜索路径实验；符号版本匹配；`dlopen` / `LD_DEBUG` / IFUNC 扩展卡片 |
| 第 8 章 | 运行时接力：从 `_start` 到退出 | 逐步调用栈与寄存器：`_start` → `__libc_start_main` → `PT_TLS` → `_init` / `.init_array` → `main` → `atexit` → `.fini_array` / `_fini` → `_exit`；多构造 / 析构优先级；TLS 实验室（双线程副本、IE 与 GD 证据）；vDSO 快慢路径 |
| 第 9 章 | 安全、调试与 ELF 家族 | 加固仪表盘（PIE / NX / RELRO / W^X / 栈保护 / FORTIFY / CET / Build ID）与逐项证据链；`strip` 实验室对比未剥离 / 全剥离 / debuglink / 独立调试文件；`.gnu_debuglink` CRC32 校验；ELF 家族图鉴与归档 |
| 第 10 章 | 综合实验室 | “Hello 的一生” 15 站总时间线（文件 / 地址空间 / 调用栈三联面板 + 6 个视角透镜）；本地 ELF 自由探索（不上传、不执行）；挑战模式（13 道选择题 + 2 个操作任务）；常用命令速查与规范链接 |

## 真实样本与规范附件

所有样本都来自 `public/samples/src/` 中的源码，由固定 Ubuntu 24.04 容器内的真实 GCC / binutils / glibc 编译生成，共 6 个家族、30 个源文件、52 个产物（其中 46 个 ELF）。

| 家族 | 产物 | 说明 |
| --- | --- | --- |
| `hello` | `hello_pie`、`hello_nopie`、`hello.o` | 默认 PIE / 非 PIE / `ET_REL` 目标文件 |
| `pipeline` | `.i`、`.s`、`.o`（`-O0` / `-O2`） | 预处理、Intel 语法汇编与优化对比 |
| `calc` | 各 `.o`、`libcalc.a`、`calc`、`calc_weak`、`calc_strong`、`calc_whole`、`calc.map` | 归档按需抽取、PLT32 / PC32 / `R_X86_64_64` 重定位、弱 / 强符号覆盖、`--whole-archive`、真实失败链接情景、无 libc 静态可执行文件 |
| `tiny` | `tiny.o`、`tiny_default`、`tiny_flat`、`tiny_lma`、`tiny_merge` + 链接脚本与溢出情景 | 默认脚本、自定义 `MEMORY` / `SECTIONS` / `PHDRS`、VMA/LMA 分离、RWX 合并警告、区域溢出真实 `ld` 诊断 |
| `greet` | `libgreet.so.1`、`greet`、`greet_lazy`、`greet_norelro`、`greet_nopie`、`greet_hardened`、`greet_rpath`、`greet_badrunpath`、`greet_nosoname`、替代库、`greet_dlopen`、`ifunc_demo`、`ld_debug_bindings.txt` 等 | SONAME 与版本脚本 `GREET_1.0` / `GREET_2.0`、full / partial / no RELRO 与 lazy / NOW、RPATH 与 RUNPATH、无 SONAME、`LD_PRELOAD`、版本不匹配 / 无版本库、`dlopen`、GNU IFUNC 以及 23 条真实 `ld.so` 运行记录 |
| `runtime` | `runtime`、`runtime_order`、`libtls.so.1`、`runtime_tls`、`runtime_stripped`、`runtime_debuglink`、`runtime.debug` | 构造函数、析构函数、`atexit`、`__thread`（`.tdata` / `.tbss`、`PT_TLS`、initial-exec / global-dynamic TLS）、`strip` 与 `.gnu_debuglink` / `--only-keep-debug` 真实变体 |

- `manifest.json` 为每个产物记录了说明、大小、SHA-256、`readelf` / `objdump` 文本与结构化 `facts`；实际失败链接情景与 `ld.so` 实验记录退出码、stdout、stderr，不产生伪造输出。
- 示例下载包 `public/downloads/elf-anim-samples.zip` 解压后为 `elf-anim-samples/`，与站内 `/samples/` 同构：`README.md`、`manifest.json`、`src/<family>/...`、`<family>/...`，共 84 个文件。
- 规范附件位于 `public/downloads/specs/`：System V gABI 4.1、x86-64 psABI 与 TIS ELF 1.2 三份 PDF，并附 `README.txt` 记录来源、版本与哈希；下载入口统一放在序章。教程用于帮助理解入门，完整字段与规则以标准规范为准。

## 项目结构

```text
elf_anim/
├─ src/
│  ├─ app/                    # 应用外壳、路由、序章与章节元数据
│  ├─ core/elf/               # 纯 TypeScript ELF 解析器
│  │                          # ELF32/64、大小端、程序头/节头、字符串表、
│  │                          # 符号、重定位、动态表、notes、GNU 版本表
│  ├─ features/
│  │  └─ chapter01/ … chapter10/
│  │                          # 每章的页面、交互组件、纯函数模型与测试
│  ├─ components/             # 通用 UI 组件
│  ├─ data/                   # manifest 读取、样本与下载元数据
│  ├─ lib/                    # 格式化工具
│  └─ index.css               # 设计变量与全局样式
├─ public/
│  ├─ samples/                # 真实样本、源码与 manifest.json
│  └─ downloads/              # 示例包 ZIP 与 specs/ 规范 PDF
├─ tools/samples/             # 固定容器内的样本构建、校验与打包脚本
├─ docs/PLAN.md               # 更完整的章节设计、模型说明与实测记录
├─ docs/CONSTITUTION.md       # 工程宪法：主旨、章节规范、真实性与质量门禁
├─ AGENTS.md                  # 后续维护者与编码代理的入口约定
└─ .github/workflows/ci.yml   # 前端检查与样本可复现性校验
```

核心解析器 `parseElf()` 是纯函数入口，解析 ELF 头、程序头、节头、符号、重定位、动态表、notes 与版本信息，遇到非法输入返回结构化错误而不抛出异常。各章的 `*Model.ts` 同样以纯函数为主，直接从真实样本字节推导界面需要的数据；`*.test.ts` 负责核对模型与真实工具输出、运行记录是否一致。

## 设计约定

- **三类内容显式标注**：界面里的每一项数据都注明属于 **真实产物**、**参考实现** 还是 **教学模拟**；没有真实样本的主题（如 `ET_CORE`、`.ko`、eBPF）只作为扩展阅读说明，不放伪造 ELF。
- **2D 优先，3D 仅按需出现**：仅第 6 章提供 Three.js 内存剧场，且只在读者主动切换时懒加载；默认 2D SVG 视图不依赖 WebGL，无 WebGL、减少动效或 3D 加载失败时自动保持或回退到 2D。其余章节全部是 HTML / SVG。
- **浏览器里不编译、不运行 ELF**：章节交互回放的是真实构建产物、工具文本与运行记录。第 10 章的自由探索只读取本地文件字节；超过 1 MB 的文件交给 Web Worker，解析后立即终止 Worker，全程没有上传请求。
- **源码与 ELF 一一对应**：展示真实案例源码，并通过可点击的“源码 → 节 → 段”映射标明函数、常量与变量在 ELF 里的地址、大小、文件偏移与权限；点击源码行或落点卡片会双向高亮。
- **不记录学习进度**：章节浏览不落盘、不显示探索进度；只有第 10 章挑战模式把答题状态保存在浏览器 `localStorage`（`elf-anim:challenge:v1`），可随时重置。
- **键盘与减少动效**：时间线支持方向键与 Home / End 单步；`prefers-reduced-motion` 下禁用自动播放与平滑滚动，仍可手动操作。

## 本地运行

需要 Node.js ≥ 18.20。

```bash
npm install
npm run dev        # http://127.0.0.1:5173
npm run lint
npm run typecheck
npm test           # 单元测试 + 真实 ELF golden 对照 + 各章交互测试
npm run build      # 生成 dist/
npm run preview    # 本地预览生产构建（默认 http://127.0.0.1:4173）
```

技术栈为 React 18、TypeScript、Vite、React Router（`HashRouter`）、Tailwind CSS 与 Framer Motion；解析器与各章模型不依赖后端。第 1–10 章按路由懒加载，第 6 章的 Three.js 场景进一步拆分为独立 chunk。

## 静态部署

- 站点是纯静态产物，不需要后端、数据库或上传接口；把 `dist/` 部署到 GitHub Pages、Cloudflare Pages、Netlify、Nginx 或任意对象存储即可。Vite `base` 为 `'./'`，子路径部署无需改配置。
- 路由使用 `HashRouter`，服务器不需要 SPA 重写规则。
- `dist/samples/` 与 `dist/downloads/` 需要和 `assets/` 一起发布，分别提供真实样本与下载附件；`dist/` 中的 Worker 为同源模块脚本，不需要 `blob:` 或 `eval`，若配置 CSP 请允许同源脚本与 Worker。
- 建议对带内容哈希的 `assets/*` 设置长缓存，对 `samples/manifest.json` 使用较短缓存或随版本刷新。

## 重新生成与校验样本

样本的重建与验证在固定 Ubuntu 24.04 容器中完成（Docker 或 Colima）：

```bash
colima start --cpu 2 --memory 4 --disk 30
APT_MIRROR=http://mirrors.tuna.tsinghua.edu.cn/ubuntu npm run samples:image

npm run samples:build      # 重新编译全部样本并生成 public/samples/manifest.json
npm run samples:verify     # 校验工具链基线、文件哈希、readelf/objdump/ar/nm 输出、
                           # golden facts、运行输出、失败链接情景与 ld.so 实验
npm run samples:smoke      # 环境冒烟检查
npm run samples:package    # 从 public/samples 重新生成确定性下载包 ZIP
```

`npm run samples:package` 只依赖 Python 3，使用固定时间戳与固定条目顺序，重复生成字节一致。代理只用于 Docker 拉取镜像与宿主机安装，不要把宿主代理当作 `apt` 代理传入 `docker build`。

## 延伸阅读

- [`docs/CONSTITUTION.md`](docs/CONSTITUTION.md)：工程宪法——项目主旨、章节“总—分—总”规范、真实性与边界、视觉交互约定与质量门禁
- [`docs/PLAN.md`](docs/PLAN.md)：各章模型推导、交互设计与实测记录
- [`tools/samples/README.md`](tools/samples/README.md)：样本构建容器、工具链基线与脚本说明
- `public/downloads/specs/README.txt`：三份规范 PDF 的来源、版本与哈希
