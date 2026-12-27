# ELF 漫游指南 · 工程宪法

本文件是 `elf_anim` 的最高工程约定，适用于所有章节、交互、文案、样本、测试与评审。新增内容或修改既有设计时，先对照本文件；若确实需要偏离，应在 `docs/PLAN.md` 记录理由并同步更新本文件。目标只有一个：**用真实 Linux x86-64 ELF 产物，把一行 C 从编译到进程的整条链路讲清楚，并让每一个结论都能落回 ELF 文件本身。**

---

## 一、项目主旨

- **围绕 ELF 教学**：全站以 Linux x86-64 ELF64 小端为对象，技术基线是 System V ELF gABI 4.1、x86-64 psABI 与 Linux / glibc / GNU binutils 的实际行为。每讲一个动作（预处理、编译、汇编、链接、装载、动态链接、运行、调试、加固），都要尽量回答：**它让 ELF 里的哪个节、段、符号、重定位、动态项、地址或字节发生了变化？谁读取它？**
- **面向想理解“从源码到进程”的中文读者**：不假设读者已经熟悉链接器与装载器；先建立地图，再用真实样本逐步走查，最后让读者能自由对照并自己复验。
- **真实优先，诚实标注**：所有展示的样本、字节、工具文本、运行记录来自真实构建与真实执行；页内计算尽量从解析后的 ELF 字节推导，而不是写死答案。三类内容必须显式区分：
  - **真实产物**：真实编译 / 链接 / 运行得到的文件、字节、readelf / objdump / ld.so 记录；
  - **参考实现**：对 glibc、内核或工具内部流程的简化说明，要注明是参考流程；
  - **教学模拟**：页内确定性算法、固定演示基址等，要说明假设、范围，并尽量与真实结果逐项对照。
- **可验证**：读者应能下载固定示例包，在本地用 `readelf`、`objdump`、`ar`、`nm`、`ld.so` 复验页面上的关键数字与字节；页面提供真实构建命令与自查命令。
- **不拿模拟冒充实测**：绝不把教学模拟说成内核 / glibc / ld 的实际行为，也不编造失败输出、运行结果或样本；没有真实样本的主题只作扩展阅读说明，不放伪造 ELF。

---

## 二、真实性与数据边界

- **浏览器里不编译、不运行 ELF**：章节交互只读取、解析真实产物并回放工具文本与运行记录。第 10 章自由探索只读取本地文件字节，不上传、不执行；超过 1 MB 的文件交给 Web Worker，解析后立即终止 Worker。
- **样本契约**：
  - 站内 `public/samples/` 与下载包 `elf-anim-samples/` 目录同构：源码在 `src/<family>/...`，产物在 `<family>/...`；README、manifest 与示例包内容保持可复现。
  - 序章提供示例包 `elf-anim-samples.zip` 与三份规范附件（gABI 4.1、x86-64 psABI、TIS ELF 1.2），来源、版本与哈希写入附件说明。
  - 路径展示统一使用示例工程根目录相对路径；不同章节使用独立样本时（如第 3 章 `pipeline.c` 与第 10 章 `hello.c`）必须明确区分，避免读者误以为同一份源码。
  - `public/samples/manifest.json` 是样本事实的权威来源；不得手改样本或 manifest。重新生成必须走固定 Ubuntu 24.04 容器脚本：`samples:build` → `samples:verify` → `samples:package`，并确认哈希与校验项通过。
- **数字与映射从真实数据推导**：模型函数（`*Model.ts` / 领域纯函数）读取真实 ELF 或 manifest 后计算页面所需事实；文案中的真实数字必须由测试锁定。避免在组件里写死样本映射。
- **案例源码必须贴出并对应到 ELF**：每一章都必须展示本章案例的真实源码（来自 `public/samples/src/`，带路径与行号；多文件用文件标签页），并把源码中的函数、字符串 / 常量、全局 / 静态变量、系统调用或重定位，逐一对应到 ELF 的输入 / 输出节、段、地址、权限、符号或重定位条目。必须让读者能顺着“源码行 → 节 → 段 / 地址 / 字节”回答“我的代码去了哪里”，不能只贴 ELF 字节或工具输出而脱离源码。共享结构见第 4 节；新增章节必须自带，既有章节在复审时补齐。**第 1 章例外**：聚焦 ELF 头字段本身，不单设 `hello.c` 源码去向模块，源码去向由第 2 章按当前样本展示。
- **边界说明固定放在小结之前**：说明样本来源、真实构建命令（可折叠）、共用前提 / 简化（例如共用 `.i`、`-g` 调试信息、模拟假设）、以及“本章停在哪、下一章接手什么”。不要把内部开发过程写进边界说明。

---

## 三、章节叙事规范（总—分—总）

每一章按“总—分—总”组织，并在前后与相邻章节衔接：

1. **承接上一章**：开篇用简短桥接说明上一章留下的问题或对象与本章的关系，必要时提供回看 / 深链（例如第 3 章回链第 2 章对照节与符号）。不要假设读者还记得上一章的所有术语。
2. **总览（Overview）**：先用概念地图、定义卡或流水线建立全局理解：有哪几个阶段 / 角色、各自输入输出是什么、读者是谁、产物是什么；再进入细节。总览也要围绕 ELF，不能只讲工具命令。
3. **分—引导走查（Walkthrough）**：用 1–2 个真实样本 / 一行代码，从 ELF 头、字段或真实字节逐步走查；每一步给出真实数值、来源字段 / 字节与解释；其余对象说明“同一套路”，并指向官方规范章节或 `readelf` 等自查方式。步骤卡在各断点使用固定高度，切换步骤不跳动；步骤切换与实操区选中态联动。
4. **分—动手对照（Lab / Map / Lens）**：提供自由探索的联动工作台、地图、透镜或实验；选中对象跨视图同步；操作可逆、可重置；宽表 / 长列表要自动把选中项滚入所在列视野，且不滚动页面；在 `.o` 等真实产物上提供回跳相关章节的深链。
5. **数据与边界**：按上一节要求说明真实来源、复验命令、前提与边界；如果前文有“由下一章处理”的表述，要写清下一章实际使用什么样本 / 实验，不误导读者。
6. **总—小结与下一章（Wrap-up）**：归纳本章路线或清单（例如“三条要记住的事”），用一两句话自然写出下一章要解决的问题，并提供醒目的下一章 CTA（文案格式：`下一章：<章节名>`，带可测试的 `data-testid`，如 `summary-to-ch04`）。章节间形成闭环。

**案例源码与落点（每章必须）**：

- 总览或引导走查中至少有一处可见的“案例源码 → 节 → 段”面板：显示真实源码全文或关键完整片段（带行号与文件路径），标出每段源码对应的输入 / 输出节、地址 / 文件偏移、所属 `PT_LOAD` 与权限（`ET_REL` 阶段则明确写“无程序头、sh_addr = 0”），并说明该源码在程序里做什么。
- 源码行与 ELF 落点必须双向可点：点击源码行或落点卡片，另一侧同步高亮 / 展开说明；多源码文件用标签页切换，不能把源码硬编码进组件。
- 其他章节仍保留自己的案例样本（如第 3 章 `pipeline.c`、第 4 章 `calc`、第 5 章 `tiny.S`）；跨章引用时说明样本不同，避免读者误以为同一份源码。

**编号与标题**：

- 章节内小节统一用 `01 · Overview`、`02 · Module puzzle`、`03 · Source to ELF`、`04 · ...`、`05 · Wrap-up` 这类 `SectionHeading` 结构（eyebrow + 标题 + 描述 + 右侧 chip）；一级小节 eyebrow 统一使用英文（编号 + 简短英文标题），标题 / 描述 / 正文保持中文；同一页不出现重复编号，列 / 阶段标签使用阶段名（如“预处理 .i”“编译 .s”“汇编 .o”），不与章节小节编号冲突。
- 中文为主，必要时保留精确英文术语（section / segment / relocation / linemarker 等）；标题简洁、问题导向，避免堆砌内部实现词。
- **小节标题不带冒号后的长后缀**：`SectionHeading`、`SourceMap` 以及序章 / 首页 / 第 6 章装载等自定义一级小节标题只保留冒号前的短标题（如 `解析连线`、`先看全貌`、`源码到 ELF`、`小结`、`DT_NEEDED`），不要写成 `A：B` 的长句；补充说明放到 description / 正文 / 卡片里。卡片、步骤、图表与 tooltip 的内部标题不属于小节标题，可按需保留解释性后缀。
- 每章开头回答“这一章解决什么问题”，每章结尾回答“下一步是什么”。不要把章节写成孤立工具页。

---

## 四、已确立的样式与交互基准

以下基准来自已评审的序章与第 1–3 章；除非明确评审决定，新章节与后续修改保持同样风格：

### 序章与外壳

- 序章路线图为 **4 阶段 10 站**（Phase I 01–03、Phase II 04–05、Phase III 06–08、Phase IV 09–10）；Phase 徽章使用实色 `code / rodata / data / bss`；响应式：≥1360px 横向 spine，768–1359px 两列，更窄单列。
- 序章“真实产物”卡片使用统一 ELF chip 打开第 2 章；`关联章节` 链接由 `manifest.chapters` 推导；视角矩阵固定列宽，徽章与入口尺寸统一。
- 左侧桌面侧栏可在 276px ↔ 72px 之间折叠（本地 React state，不持久化）；折叠态显示 `00–10` 章节 chip，带可访问标签与 title；移动端使用移动导航。
- 全站保持现有深色设计系统与语义色：`code` 青蓝、`rodata` 青绿、`data` 橙、`bss` 紫虚线、`dyn` 品红、`muted` 灰。复用 `panel`、`mono-chip`、`SectionHeading`、`RealBadge`、`DemoBadge`、`StepControls`、`ValueTile`、`FormulaBox`（共享于 `src/components/WalkthroughUi.tsx`）、`StructureTrace`（共享于 `src/components/StructureTrace.tsx`：左右两栏查找视图，左为内存结构 + 箭头动画，右为当前查询与步骤记录）等既有组件与 tokens，不重复造样式。

### 第 1 章（ELF 头）

- 小节顺序：`01 · Header layout & decode → 02 · Little-endian → 03 · Readelf cross-check → 04 · From header to tables`。整章按通用 ELF64 头定义讲解，不提供样本切换、不绑定具体文件（不展示 `hello_pie` 等样本值与源码去向模块）；`readelf` 对照为输出行 ↔ 字段的格式示意并明确标注非真实文件输出，小端演示使用规范常量教学示例。
- `01 · Header layout & decode` 工作台：固定宽度解码面板与 20 个字段的 `purpose / when` 说明；`02` 小端演示使用 2D 字节动画（文件字节 → 16 位值中高 / 低字节归位 → 合并读出），数学计算只作为下方文字备注，不再用权重卡片展示；`03` readelf 对照；`04` `HeaderToTables` 桥接（带规范 chip），不保留冗长原文摘录面板。

### 第 2 章（节、段与符号）

- 小节顺序：`01 Overview → 02 Linking view → 03 Loading view → 04 File map → 05 Perspective lens → 06 .bss → 07 Symbols & relocations → 08 Wrap-up`。
- 整章固定使用 `hello_pie` 一个真实样本，不提供样本选择器、不读取 URL `artifact` 参数、不设源码去向模块；`01 Overview` 只保留常见节 / 段成员速查与当前文件实例，不再重复节与段的定义卡。
- 链接 / 装载查找过程复用共享 `StructureTrace` 组件，整块采用一体化左右两栏（`link-addressing-view` / `load-addressing-view`），移除整块外框与标题行（直接用左右两个面板框并排，腾出空间）：左栏为缩小居中（最大宽度 540px）、固定预留 680×544 比例高度（不随步骤抖动）的连续紧凑纵向内存空间（去掉 SVG 内层边框），地址列在内存块左侧（非当前重点灰色、当前强调色），相邻结构无缝相接，地址不连续处插入灰色“不相关区间”块标出范围 / 字节数，关联箭头统一走在右侧侧边、带 1–4 数字编号并逐步出现；右栏宽度较窄（约 0.82fr）、左右两栏等高（`h-full`）且字号更小 / 更紧凑（当前卡 9–11.5px、步骤记录 9.5px），整块在一屏内即可操作，统一为当前查询卡（步骤标题、结构、地址、结果、说明与公式备注，数据来自 `TraceStep`）与紧凑寻址步骤记录（`link-trace-log` / `load-trace-log`），步进控制固定在整块底部（`-controls`），操作无需上下滚动；不再保留旧的分块 `ValueTile` 步骤卡、`link-walkthrough-step` / `load-walkthrough-step` 容器与 362 / 432 / 518 / 700px 固定高度；视图在容器内居中自适应缩放，不使用横向滚动条。后续编译、链接、装载等章节的“在 ELF 数据结构里查找 / 插入 / 更新”演示优先复用该组件。
- 文件地图：`W` / `S` 以 1.5 倍步进在 1×–32× 连续缩放（以视口中心为锚点），`A` / `D` 按视口宽度 20%（最小 120px）平移；保留 − / + / 复位按钮与 8 等分刻度；输入框 / 下拉框 / 文本域内不拦截按键；滚动区域可聚焦并带 `aria-label`。
- `PT_LOAD` 叠层在地图内只放按真实偏移对齐的无文字色带；完整标签放在下方全背景图例卡片中，文字不得溢出彩色背景。
- `.bss` 为只读真实数据说明：真实磁盘 / 内存 / `PT_LOAD` 组成条、历史（IBM 704 `Block Started by Symbol` → ELF `SHT_NOBITS`）与作用；不提供模拟滑杆。
- 符号与重定位面板、数据与边界、双路线小结 + 三条清单 + 下一章 CTA（`/ch/03`）。

### 第 3 章（编译）

- 小节顺序：`01 · Overview → 02 · Source linkage → 03 · ELF layout → 04 · Wrap-up`；一级小节 eyebrow 使用英文。不再单设独立的 `-O0 vs -O2`、`Data & boundaries` 小节与 `当前选择` 面板。
- 总览用四阶段卡（预处理 → 编译 → 汇编 → 链接留给第 4 章）+ 真实 `pipeline_O0.o` 的 `ET_REL` 事实条；明确 `.o` 是 `ET_REL`、无程序头、`sh_addr = 0`、22 个有效节。不再单设“C 里的东西 → ELF 落点”卡片或 `pipeline.c` Source map 面板。
- `02 · Source linkage` 标题 `点一行 C，追到 .s 与 .o 字节`，描述不点明“四栏联动”，由用户点击后自行观察各列同步；移除独立 `SelectionPanel`（当前选择 / 源码行详情 / .o 指令详情面板）。点击源码行或 `.s` / `.o` 指令直接在四列中同步高亮、标记关联指令并滚动到视野；`.o` 列可跳第 2 章文件地图。列标题使用阶段名（C 源码 / 预处理 .i / 编译 .s / 汇编 .o）；默认锁定 L20 首条真实指令；取消锁定时以 `data-related` 高亮相关指令；原始 `.i` 模式解释 linemarkers；`-O0 / -O2` 在 02 内切换并在 `.s` / `.o` 列直接对照。
- `03 · ELF layout` 是真实编译产物布局总览 `ElfLayoutSection`：左侧 `文件布局` 按文件偏移列出 ELF 头（64 B）、真实 `pipeline_O0.o` 的全部 22 个节（含 `.text` / `.rodata` / `.data` / `.bss` / `.rela.text` / `.symtab` / `.strtab` / `.debug_*` 等，标出偏移 / 大小 / 类型 / 权限 / NOBITS，必要时补对齐间隙）与节头表（23 项 × 64 B，位于 `e_shoff`），覆盖从 0 到文件末尾的完整字节范围；右侧 `内存视图` 标明 `ET_REL`、`e_phoff = 0` / 无程序头 / 无 PT_LOAD、所有节 `sh_addr = 0`，列出 5 个 `SHF_ALLOC` 节（`.text` / `.rodata` / `.data` / `.bss` / `.note.gnu.property`）的大小条与真实符号节内偏移（`helper @ 0x0`、`compute @ 0x19`、`main @ 0x56`、`banner @ 0x0`、`global_seed @ 0x0`），并列出不进入内存的节；底部总结链接器后续接管。所有数字来自真实 ELF 解析。
- `04 · Wrap-up` 精简为三张阶段总结卡（预处理 / 编译 / 汇编）与 `/ch/04` CTA；不展示“代码与数据在 ELF 里的落点”六张卡、三条清单或单独数据边界小节。

### 第 4 章（静态链接）

- 小节顺序：`01 · Overview → 02 · Module puzzle（静态三栏拼接流程） → 03 · Source to ELF → 04 · Symbol resolution（并列三列流程动画） → 05 · Relocation（三种经典类型流程） → 06 · Wrap-up`；一级小节 eyebrow 统一英文，标题 / 描述 / 正文中文；先整体（模块如何拼成 calc）再细节（源码到 ELF 四栏、符号决议与重定位）。不再单设“合并输入节与布局”“数据与边界”“输出 ELF 落点”小节。
- `01 Overview` 用承接第 3 章的桥接、输出 `calc` 真实事实条（大小 / `ET_EXEC` / `e_entry` / 程序头 / 退出码 / RW PT_LOAD 尾部）与“链接器读什么 / 写什么”卡建立全貌；不再把源码去向或源码到 ELF 对照塞进 Overview。
- `02 · Module puzzle` 是 `ModuleFlow` 静态三栏拼接流程图（`buildModulePuzzle` 纯函数派生，不使用分步按钮 / 播放 / 自动切换 / 同步状态，也不再加独立的“归档抽取与输入顺序”实验模块）：左栏是真实输入模块（`start.o` / `main.o` / `add.o` 与 `libcalc.a` 抽取 `mul.o`、跳过 `log.o`）及其贡献的节拼图片段（`_start 15 B` / `main 83 B` / `calc_add 24 B` / `calc_mul 53 B`、`"zero" / "one" / "two" 13 B`、`names 24 B`、`calc_accumulator 4 B`）；中栏是链接器处理结果——符号决议唯一提供者、同名输入节合并（地址 / 大小 / 来自哪些模块）与重定位校验（8 条、真实 8/8、教学 6/8）；右栏是最终 `calc` 的输出节（`.text` / `.rodata` / `.data` / `.bss`，带地址、大小、类型与拼图片段）与 ELF 事实（12136 B、`ET_EXEC`、`e_entry 0x401000`、4 个 `PT_LOAD`、退出码 126）。不使用 `@framer-motion` 位移动画，所有关系同时可见；归档只作为流程图中的事实“抽取 `mul.o` / 跳过 `log.o`”。模块拼图已直观呈现同名节合并，因此不再单设布局对照实验区。
- `03 · Source to ELF` 是细节工作台 `CalcLineageWorkbench`（小节 eyebrow 为 `03 · Source to ELF`，标题 `源码到 ELF`，不另设 SourceMap 标签页与静态四步卡片）：四栏为 `01 源码与输入对象` → `02 归档与符号决议` → `03 合并输入节与布局` → `04 应用重定位`；不用箭头 / 序号 / 缩进，改用共享节色左条（`.text` / `.rodata` / `.data` / `.bss`）、同名符号 chip 与相同字段值表达关联；上方文件标签切换真实 `src/calc/*.c|*.S`，点源码行或文件标签四栏同步；第 1 栏保留真实源码与行号、.o 对象定义 / 引用摘要；第 2 栏以 ELF 结构字段展示归档与符号（`ar` + 输入 / 输出 `Elf64_Sym` 的 `st_name / st_info / st_shndx / st_value / st_size / defined_in / reloc_from`）；第 3 栏以 `Elf64_Shdr`（`sh_type / sh_flags / sh_addr / sh_offset / sh_size / sh_addralign`，标题带教学基址与差值）+ `Elf64_Phdr` + `calc.map` 贡献行展示布局；第 4 栏展示输出符号真实字节与每条 `Elf64_Rela`（`r_offset（含 P）/ r_info（含符号名与类型）/ r_addend / placeholder / teaching / real`，`log.c` 显示归档跳过、无输出节与字节）。数据来自 `calcLineage.ts` 纯函数。
- `04 · Symbol resolution` 是 `SymbolResolutionFlow`：三种情况**并列三列**（`xl:grid-cols-3`，更窄堆叠），不在三者间切换；每列是一张竖向流程卡片“输入定义（真实对象与 `calc_pick = WEAK/GLOBAL`）→ 连接线 → 链接器选择（强定义获胜 / 弱定义被选中 / 多个强定义冲突）→ 连接线 → 最终输出（真实 `calc_weak` / `calc_strong` 符号绑定与退出码，或真实 `ld` 报错）”，卡片内给出对应真实产物校验与命令；使用 `@framer-motion` 小圆点沿连接线循环移动演示流向，连接延迟随列错开，`prefers-reduced-motion` 下不渲染移动圆点，仅保留静态流程图与文本；数据来自 `simulateSymbolResolution` 与真实 `.symtab` / 运行记录。
- `05 · Relocation` 是 `RelocationFlow`：以 `R_X86_64_PLT32`（`start.o` 的 `main − 0x4`）、`R_X86_64_PC32`（`main.o` 的 `calc_accumulator − 0x4`）、`R_X86_64_64`（`main.o` 的 `.data` 绝对地址）三种经典类型各一条为例，三列并列；每列只保留 `汇编片段` 与 `代入公式` 两块，两块均使用 `rounded-xl border border-line/70 bg-ink/50` 内层框以保持清晰区分：① `汇编片段` 只显示附近 4 行真实汇编 / `.quad` 伪指令（地址 + 字节 + 指令，目标行整行背景高亮，`.text` 用 `bg-code/10`、`.data` 用 `bg-data/10`，目标字节同节色高亮），不显示对象 / 节 / 占位 / 说明；② `代入公式` 先显示单色规则 `S + A − P`（或 `S + A`），再用一行具体数值代入，最终结果用 `text-rodata` 独立颜色突出；S / A / P 不再分色。不再保留第三条结果块、逐条列表、应用按钮或单条补丁面板；顶部 `patch-summary` 汇总真实字节校验 8 / 8。数据来自 `data` / `patches` / `realChecks`。
- `06 · Wrap-up` 只保留两张总结卡：`符号决议`（强覆盖弱、只有弱定义、重复强定义三类结果与真实退出码）与`重定位`（两种公式、8 条数量、`start.o` / `main.o` 的关键写入字节与 `8 / 8` 真实字节校验），并给出 `/ch/05` CTA；不再展示“输出 ELF 里的落点”六张卡、三条清单或旧布局对照数字。

### 第 5 章（链接控制脚本）

- 小节顺序：`01 · Overview → 02 · Linker script → 03 · Source to ELF → 04 · Linker script vs version script → 05 · Wrap-up`；一级小节 eyebrow 统一英文，标题 / 描述 / 正文中文；不再单设 `Walkthrough`、`Layout sandbox`、`Linker script vs version script` 或脚本特性浏览区。
- 全章只围绕一份典型真实脚本 `src/tiny/link_flat.ld` 与一组真实产物 `tiny.S → tiny.o + link_flat.ld → tiny_flat`，不展示第二份脚本（不并列版本脚本 `greet.map`、`link_lma.ld` / `link_merge.ld` / `link_overflow.ld`）；`useTinyScriptData` 主流程只加载 tiny.o、tiny_flat、link_flat.ld、tiny.S 与真实 link_flat 命令；另加载 `src/greet/greet.map` 仅用于 04 版本脚本对照。
- `01 Overview` 用承接第 4 章的桥接、真实读写卡与 `tiny_flat` 落点事实条建立全貌；不放源码映射、流程演示或脚本面板。
- `02 · Linker script` 是 `ScriptLinkFlow`：三列联动动画（左：真实 `link_flat.ld` 全文可点击；中：`LayoutFlowDiagram` 位置计数器 / MEMORY 区域与输出节放置；右：真实 `tiny_flat` 的节与 `PT_LOAD` 行），顶部步骤标题 / 说明 / 脉冲连线（`script → 布局 → ELF`）、上一步 / 播放 / 下一步 / 复位、6 个步骤标签；步骤为 `起点 / MEMORY → .text → .rodata ALIGN(0x1000) → .data / .bss NOLOAD → PHDRS → ENTRY / /DISCARD/`，每一步由 `flowModel.ts` 的 `buildScriptLinkSteps` 从真实脚本行号与真实 ELF 数据推导，输出 `lineRanges / reveal / focusSections / focusSegments / effect`。点击脚本行、步骤标签、输出节 / PT_LOAD / 入口行都会同步步骤、脚本高亮（自动只在脚本滚动容器内把选中行居中）、区域块 revealed / active 与真实 ELF 行；播放自动步进，`prefers-reduced-motion` 下禁用播放并保留手动切换。右列始终用真实 `readelf -S -l` 字段核对（37 / 37），并明确教学模拟只预测布局子集。
- `03 · Source to ELF` 复用共享 `SourceMap` 映射 `src/tiny/tiny.S` 的四段到真实 `tiny_flat` 节、地址、文件偏移与 `PT_LOAD`，点击源码行 / 卡片双向联动。
- `04 · Linker script vs version script` 是 `ScriptContrastSection`：用两张对照卡与 5 行表格比较链接控制脚本（`link_flat.ld`，`-Wl,-T`，决定代码分段 / 节地址 / 文件偏移 / `PT_LOAD` / `p_flags` / `e_entry`）与版本脚本（`src/greet/greet.map`，`-Wl,--version-script`，决定 `GREET_1.0` 的 `greet` / `greet_version` 导出、其余 `local`，写入 `.gnu.version_d` / `.gnu.version_r`，不移动节地址或 `PT_LOAD`）；给出真实文件配对、`/ch/02` 与 `/ch/07` 深链及可展开的 `greet.map` 原文；不恢复旧数据与边界小节。`05 · Wrap-up` 用三张链路卡（源码 → 输入节、脚本 → 分段、ELF 输出）与 `/ch/06` CTA 收尾；不保留重复的落点图与三问清单。

### 第 6 章（装载）

- 小节顺序：`01 · Overview → 02 · Loading timeline & memory theater → 03 · Wrap-up`；一级小节 eyebrow 统一英文，标题 / 描述 / 正文中文；不单设 `Source to ELF`、`Page table & TLB`、逐行走查、程序头表、视角透镜、PIE / ASLR、初始栈与 auxv、数据与边界小节。
- 全章只加载 1 个真实 ELF：`tiny_flat`（静态 ET_EXEC，3 个 `PT_LOAD`）；`useLoaderData` 不再加载 `hello_pie` / `tiny_merge` / `hello_nopie` / `greet`，也不再读取 `src/tiny/tiny.S`；`LoaderData` 直接提供 `manifest + spec`。
- `01 Overview` 保持精简，标题为 `先看全貌`，先承接第 5 章 `tiny_flat` 的 3 个 `PT_LOAD` 与 `link_flat.ld`，再给出一张全局概念图（`overview-global-flow`：`磁盘 ELF 文件 → 内存结构 → CPU 执行`，两条调用读取箭头分别标注 `execve 读程序头` 与 `CPU 取指`，使用真实 `e_phoff` / `PT_LOAD` / VMA 范围 / `e_entry` 与入口指令；桌面在 1440 / 1280 三列横排，1024px 以下纵向堆叠）。随后 execve 五步卡只保留短说明与 ELF 字段，读 / 写各一句摘要，`tiny_flat` 用三张真实 `PT_LOAD` 落点卡（offset / vaddr / filesz / memsz / 权限 / 运行时 VMA）代替宽表；不再出现 `hello_pie` 动态对照；提供 `/ch/05`、`/ch/02` 深链。
- `02 · Loading timeline & memory theater` 是 `LoaderFlow`：固定 `tiny_flat`，不再显示样本切换按钮；只保留紧凑 ASLR 工具条（ASLR 开关、换一组基址、种子 chip 与一条短提示；提示按 `ET_EXEC` 说明 `load_bias` 固定为 0、初始栈与 vDSO 随种子变化）。不再分步执行、播放或显示步骤卡，而是把 11 个步骤（`validate → bias → map-load → stack → registers → fetch-fault → walk → tlb-fill → tlb-hit`）**同时呈现在一张图上**：`loaderAnnotations.ts` 从真实时间线派生编号、短标签与色调，2D / 3D 图内标注相同编号，图下以一条静态路线图例列出全部步骤；连线表示 ELF 程序头 → VMA → 页表 / 物理帧 → CPU，最终状态的全部映射、页表、帧、TLB 与寄存器同时可见。默认 2D SVG 四列总览按容器宽度自适应缩放，不使用横向滚动条或最小宽度；3D Three.js 由用户主动切换后懒加载（无 WebGL / reduced-motion / 失败时回退 2D），同样同时展示全部连线、最终状态与编号标注。3D 场景必须支持鼠标自由视角：左键拖动旋转、滚轮缩放、右键或 Shift + 左键拖动平移、方向键旋转与 `复位视角` 按钮，且相机变化时 DOM 投影标签同步更新。下方只保留 `/proc/<pid>/maps` 风格视图与寄存器 / 快照卡；不再保留程序头表展开（`ProgramHeadersDetails`）与初始栈 / auxv 展开（`StackAuxvDetails`）面板。
- 已移除 `03 · Source to ELF`（`SourceMap` / `loaderSourceMap`）与 `04 · Page table & TLB`（`PageTableLab`）小节及对应文件；`Chapter06Summary` eyebrow 顺延为 `03 · Wrap-up`，三张简要链路卡只保留标题与 2 条真实 `tiny_flat` 事实，边界压成 3 条短要点，复验命令 / 运行输出 / 构建命令只针对 `tiny_flat`，CTA 指向 `/ch/07`。
- 相邻章节引用第 6 章时只描述 `tiny_flat` 的装载与 2D/3D 内存剧场；动态链接与 `ld.so` 交接归第 7 章说明。

### 第 7 章（动态链接）

- 小节顺序：`01 · Overview → 02 · PLT / GOT flow → 03 · SONAME & versions → 04 · Wrap-up`；一级小节 eyebrow 统一英文，标题 / 描述 / 正文中文。按评审决定，本章**不设 `03 · Source to ELF`**（不展示 `greet.c` / `libgreet.c` 源码映射；作为第 4 节“案例源码必须展示”规则的显式例外，后续如需恢复应单独评审），也不恢复旧的多变体实验小节、情景 / 候选库切换 / 扩展卡片。
- 全章只用一组真实案例：consumer `greet_lazy` + dependency `libgreet.so.1`。`useDynData` 只加载这两个 ELF、`src/greet/greet.map`、`greet/ld_debug_bindings.txt` 与真实运行记录 `search_greet_lazy_default_nopreload`；不加载或展示 `greet` / `greet_norelro` / `greet_nopie` / `greet_rpath` / `greet_badrunpath` / `greet_nosoname` / 替代库 / `greet_dlopen` / `ifunc_demo` 等其他样本，也不加载两个 C 源码文本。
- `01 Overview` 承接第 6 章的 `PT_INTERP` / `PT_DYNAMIC` 交接，给出三张卡的全局概念图（`overview-global-flow`：`磁盘 ELF 文件 → ① execve → ld.so 装载与核对 → ② ld.so → CPU 执行`），使用真实 `PT_INTERP`、`DT_NEEDED`、`DT_RUNPATH`、`DT_SONAME`、`VERNEED` / `VERDEF`、`e_entry`、`main` 与第一次 `call greet@plt` 字节；附读 / 写卡、真实事实条与 `/ch/06`、`/ch/02` 深链。
- `02 · PLT / GOT flow` 是**全章重点**，用第 2 章 `02 · Linking view` 的内存结构视图语法（共享 `TraceNode` / `TraceArrow`，节点带地址、连线带编号与标签）解释 PLT 首次解析机制，不分步：`PltResolveTrace` 左侧结构图同时呈现 9 个节点（`main .text`、`.plt.sec greet@plt`、`.got.plt GOT[3]`、`.plt push 0`、`PLT0`、`.rela.plt[0] → .dynsym #2`、`_dl_runtime_resolve`、`libgreet.so.1 .dynsym`、`libgreet.so.1 .text`）与 9 条编号箭头 + 1 条符号查找箭头（`call → jmp GOT → 初值 0x1030 → push 0 → GOT[1]/[2] resolver → 读 .rela.plt[0] → lookup libgreet .dynsym → 回填 GOT → libgreet!greet → 返回 main`），下方附 4 条真实字节证据卡（`.plt.sec` / `.plt push` / `PLT0` / GOT 初值）；右侧是 9 步紧凑记录；**内存结构视图与解析步骤记录的下方单独放一块全宽 `PLT 解析机制（重点）`**（索引 → `.rela.plt[0]` 的 `r_offset / r_info` → `.dynsym #2` → `libgreet` `greet@@GREET_1.0 @ 0x1119` → 回填 GOT，不再放在右侧步骤栏内）。**不得出现**上一步 / 下一步 / 播放 / 暂停 / 步骤点 / 步骤计数器 / 切换调用次数等分步控件，也不保留“快速路径 · 教学模拟”/第二次调用分支。支持证据是真实 GOT 槽文件初值与运行时目标（参考实现）、`PT_GNU_RELRO` / mprotect 页权限对比（`greet_lazy` partial RELRO vs `libgreet.so.1` BIND_NOW / full RELRO）、`.rela.plt` 每条 JUMP_SLOT 与可展开的 `.rela.dyn` / readelf 摘录。
- `03 · SONAME & versions` 的标题简化为 `DT_NEEDED`，用同一组样本串起三条静态链：① 构建期 `DT_SONAME → -lgreet / libgreet.so 符号链接 → greet_lazy 的 DT_NEEDED`；② 运行期 `DT_NEEDED → DT_RUNPATH=$ORIGIN → greet/libgreet.so.1` 的搜索顺序（固定静态行，不提供候选库切换；缓存 / 默认目录标参考实现，附真实运行记录与可展开的 `LD_DEBUG=bindings` 节选）；③ `greet_lazy` 的 VERNEED `GREET_1.0` ↔ `libgreet.so.1` 的 VERDEF `GREET_1.0`、`greet@@GREET_1.0` / `greet_version@@GREET_1.0` 地址、`.gnu.version` 行与可展开的 `greet.map` 原文。不提供第二份版本脚本、错误候选库或版本实验切换。
- `04 · Wrap-up` 只保留三张链路卡（PLT/GOT、SONAME/RUNPATH、VERNEED↔VERDEF）与 `/ch/08` CTA；**不得恢复**“真实产物与参考实现的边界”“真实运行与复验”两块，也不展示复验命令 / 运行输出框 / 构建命令区。全章无 3D。

### 第 8 章（运行时接力）

- 小节顺序：`01 · Overview → 02 · Call stack → 03 · TLS → 04 · Wrap-up`；一级小节 eyebrow 统一英文，标题 / 描述 / 正文中文；不再设无编号的运行时 / TLS / GD 面板、vDSO 快慢路径、运行时小测或单步调试控件。
- 全章加载 4 个真实产物：`runtime`、`runtime_order`、`libtls.so.1`、`runtime_tls`；不新增样本或 manifest 字段。`runtime` 为 18 个执行点主时间线（initial-exec TLS、构造 / 析构、单 atexit），`runtime_order` 为 21 个执行点对照（优先级 ctor / dtor 与两个 atexit LIFO、无 PT_TLS），`libtls.so.1` + `runtime_tls` 提供 GD TLS 的真实 GOT / PLT 证据。
- `01 · Overview` 标题 `先看全貌`，承接第 7 章 ld.so 回填 GOT 的交接；用三卡全局概念图（磁盘 ELF → libc 启动与 TLS → main 与退出）显示真实 `e_entry 0x10a0`、`_start`、`GOT __libc_start_main 0x3fd8`、`.init_array 0x3d98`、`.fini_array 0x3da8`、`PT_TLS 0x3d94`、`fs-8` / `fs-4`、`DT_INIT 0x1000` / `DT_FINI 0x1274` 与 5 行真实 stdout；下方读证据卡与样本分工 / 边界卡，不恢复旧的顶部 intro 面板。
- `02 · Call stack` 标题 `调用堆栈`：不提供单步调试 / 播放 / 步骤点 / 固定高度步骤卡，改为类似 Android Profiler Call Chart 的静态横向时间线（`CallTimelineChart` / `callTimelineModel.ts`）。横轴为逻辑执行点（`runtime` 18 个、`runtime_order` 21 个，明确不是采样耗时或毫秒），纵轴为调用深度（外层调用在上、栈顶在下）；`buildCallTimeline` 将相邻同帧合并为横条，真实 ELF / libc 参考 / 内核分色，横条标签按下划线断行并在 `title` 提供完整帧名 / 地址 / 备注；图下带阶段色带与步骤号。`runtime_order` 用第二张时间线展示优先级构造 / atexit LIFO / 倒序析构。图表容器 `overflow-x-auto` + 最小宽度 760px，窄屏只在自身容器内横向滚动，不造成页面溢出；不做火焰图，不伪造采样频率或耗时。
- `03 · TLS` 标题 `TLS 与线程副本`：上半展示真实 PT_TLS / `.tdata` / `.tbss` / STT_TLS 与 `fs:` 字节及双线程独立副本教学模拟；下半 `IE vs GD` 用真实 `libtls.so.1` / `runtime_tls` 的 `DTPMOD64` / `DTPOFF64` / `TPOFF64` 与 `__tls_get_addr@plt` 证据，GD 子块使用三级标题而非嵌套 `SectionHeading`；窄屏卡片必须换行且无内部横向溢出。
- `04 · Wrap-up` 标题 `小结`：三张链路卡（START & TLS / INIT & FINI / TLS IE vs GD）、真实产物与参考实现边界、复验命令、可折叠的真实构建命令与 `/ch/09` CTA；不恢复 vDSO / 小测或独立的旧数据边界块。

### 第 9 章（安全、调试与 ELF 家族）

- 小节顺序：`01 · Overview → 02 · Hardening dashboard → 03 · Strip lab → 04 · ELF family → 05 · Tool safety → 06 · Wrap-up`；一级小节 eyebrow 统一英文，标题 / 描述 / 正文中文；不再保留无编号面板或顶部独立说明面板。
- 全章沿用既有真实产物：greet 家族 7 个（`greet_lazy`、`greet`、`greet_norelro`、`greet_nopie`、`greet_hardened`、`libgreet.so.1`、`ifunc_demo`）、tiny 家族 2 个（`tiny_merge`、`tiny_flat`）、runtime 家族 4 个（`runtime`、`runtime_stripped`、`runtime_debuglink`、`runtime.debug`）与家族图鉴 9 个真实 ELF + `calc/libcalc.a` 归档；不新增样本或 manifest 字段。
- `01 · Overview` 标题 `先看全貌`，承接第 8 章进程退出并回链 `/ch/08`、`/ch/07`；三卡全局概念图（磁盘 ELF 字段 → 加固徽章与证据链 → strip 变体与家族图鉴）显示从真实数据推导的数量（样本数 / 检查项 / `.symtab` 与 `.debug_*` 变化 / debuglink 字节），下方读证据卡、样本分工与边界卡、真实事实 chip，不保留旧的顶部说明面板；所有数字由 `overviewModel.ts` 纯函数从真实报告 / 变体 / 家族卡片推导，不手写字面地址或计数。
- `02 · Hardening dashboard` 标题 `加固仪表盘`：9 产物 × 8 检查矩阵 + 证据链（字段 / 原始字节 / 符号 / 重定位 / readelf 原文）；徽章判断为启发式、不是完整安全评估。
- `03 · Strip lab` 标题 `strip 实验室`：同一个 `runtime` 的四个真实变体对比 `.symtab` / `.dynsym` / `.debug_*` 与 `.gnu_debuglink`（文件名 + 补齐 + 小端 CRC32，实算比对）；strip 后运行输出不变；真实构建命令来自 manifest。
- `04 · ELF family` 标题 `ELF 家族图鉴`：9 个真实 ELF 与 `libcalc.a`（`ar t` / `nm -s`，明确不是 ELF）对比；ET_CORE / `.ko` / eBPF 只做扩展阅读，不放伪造样本。
- `05 · Tool safety` 标题 `工具安全提醒`：`readelf / objdump / nm` 静态读取、`ldd` 在 glibc 上的执行风险与 `readelf -d` 替代、不可信样本处理顺序。
- `06 · Wrap-up` 标题 `小结`：三张链路卡（HARDENING / STRIP / FAMILY）、真实产物与参考实现边界、复验命令、可折叠的真实构建命令与 `/ch/10` CTA；加深链页脚已移除，由 Overview 回链承担。

### 第 10 章（综合实验室）

- 小节顺序：`01 · Overview → 02 · Life timeline → 03 · Free explorer → 04 · Challenge mode → 05 · Cheat sheet → 06 · Wrap-up`；一级小节 eyebrow 统一英文，标题 / 描述 / 正文中文；不再保留顶部独立说明面板（`chapter10-intro`）与页脚深链导航。
- 全章继续使用 manifest 中的真实样本（6 个家族、52 个产物、46 个 ELF、1 个 ar 归档），不新增样本或 manifest 字段；时间线分层固定为 `真实 ELF 数据` / `真实 + 参考` / `模拟`，`真实 ELF 数据` 站点展示真实字段、字节、符号、重定位与运行输出，参考 / 教学模拟的简化逐站标注。
- `01 · Overview` 标题 `先看全貌`（testid `capstone-overview`）：承接第 9 章并回链 `/ch/09`、`/ch/08`，三卡全局概念图（源码与产物 → Hello 的一生 → 自由探索 / 挑战 / 速查，testid `flow-source` / `flow-timeline` / `flow-explorer`）显示从真实数据推导的数量与字段，下方读面板卡（`overview-read`）、样本分工与边界卡（`overview-samples`）、事实 chip（`overview-facts`）。
- `02 · Life timeline` 标题 `“Hello 的一生”总时间线`：15 站总览与播放，每站同步更新文件 / 地址空间 / 调用栈三联面板，6 个视角透镜切换聚焦；键盘 ← / → 单步，步骤卡固定高度，选择变化只在列 / 容器内滚动。
- `03 · Free explorer` 标题 `自由探索`：本地 ELF 上传或内置真实样本，只在本机内存解析（上限 64 MB，超过 1 MB 交给 Web Worker），不上传、不发网络请求、不执行机器码；仅支持 Linux x86-64 ELF64 小端。
- `04 · Challenge mode` 标题 `挑战模式`：13 道选择题 + 2 个操作任务，答错回跳对应章节或时间线步骤；`localStorage` 仅使用挑战进度键 `elf-anim:challenge:v1`，可随时重置。
- `05 · Cheat sheet` 标题 `命令速查与规范链接`：6 组常用命令（`readelf` / `objdump` / `nm` / `ldd` 安全提醒 / `strace` / `strip` / `objcopy`）与规范 / 手册链接，供复验与延伸阅读。
- `06 · Wrap-up` 标题 `小结`（testid `chapter-summary`）：三张链路卡（ONE LIFE / FREE EXPLORER / CHALLENGE & CHEAT）、真实产物与参考实现的边界、复验命令（`summary-verify`）、可折叠的 `hello` 真实构建命令（`build-commands`）与双 CTA（回看第 9 章 `summary-to-ch09`、回到课程地图 `summary-to-home`）；终章不虚构下一章。
- 所有数字、路径、输出与命令由 `overviewModel.ts` 纯函数从 `CapstoneData`（manifest / 时间线 / 关键 artifacts）、挑战定义与速查数据推导，不在 JSX 手写字面计数或地址。

### 通用交互与响应式

- **2D 优先，3D 仅第 6 章**：Three.js 只在第 6 章、且仅在读者主动切换时懒加载；默认 2D SVG 视图不依赖 WebGL；无 WebGL、减少动效或 3D 加载失败时保持或回退 2D；第 7–10 章无 3D。3D 场景支持鼠标自由视角（左键拖动旋转、滚轮缩放、右键 / Shift 拖动平移、方向键旋转与复位视角），相机变化时投影标签同步更新。
- 桌面宽度 1440 / 1280 / 1024 / 768px 必须无页面级横向溢出，面板、列、图例与卡片均无横向溢出；500px 等窄屏至少不横向溢出（专项移动端交互可按用户要求暂缓，但不能破坏布局）。标签背景必须完整包住文字。
- **源码映射组件**：优先复用 `src/components/SourceMap.tsx`（文件标签页 + 行号源码 + 落点卡片 + 行 / 卡片双向选中）；第 4 章 `03 · Source to ELF` 使用 `CalcLineageWorkbench`（按第 3 章联动形式，四栏为源码与输入对象 / 归档与符号决议 / 合并输入节与布局 / 应用重定位，数据由 `calcLineage.ts` 从真实产物与纯函数推导）；源码文本经 `loadSourceText()` / `useSampleSource()` 从 `public/samples/src/...` 读取，真实地址、大小、段字段由 ELF 解析结果或 manifest 推导，禁止把源码写死在组件里。
- 键盘可达：按钮可聚焦、焦点样式可见、步骤按钮带 `aria-current`，滚动区域 / 地图带 `aria-label`；输入框、下拉框、文本域内不拦截全局按键。
- 自动滚动只滚动所在列 / 容器，不滚动页面；选择变化时可居中显示选中行，避免“高亮了但看不见”。
- `prefers-reduced-motion` 下禁用自动播放与平滑滚动，仍可手动操作。
- 保持路由级代码拆分；首屏 JS 预算约 ≤ 200 KB gzip，新增依赖或页面后检查 `npm run build` 输出。

---

## 五、文案与界面禁忌

- **网站 UI 与根 `README.md` 禁止出现内部开发标记与过程状态**：包括但不限于 M0–M6、里程碑、可交互 / 已可交互、规划中 / 计划中、全部上线、待办、下一里程碑、内部 review 记录、实测流水账。UI 面向读者，只呈现完成后的产品与知识内容。
- **不显示、不持久化章节探索进度**：删除 / 禁止 “Your route”、课程探索进度条、已读章节等；`localStorage` 仅允许第 10 章挑战模式使用 `elf-anim:challenge:v1`（可随时重置），不得新增其他进度存储。
- **根 README 只做读者向介绍**：项目意图、内容结构、样本与下载、项目结构、设计约定、运行 / 部署、样本重建、延伸阅读。内部设计推导、实现备注、历史评审记录只写入 `docs/PLAN.md`；README 不出现内部流程与状态。
- **文案准确克制**：不把未来章节能做的事写成当前章节已经完成；跨章引用要说明对方实际使用的样本 / 实验（例如第 4 章用真实 `calc` 链接实验演示重定位，而不是重新链接 `pipeline.o`）；不把 `manifest` 等内部文件名直接暴露给读者（可写“样本清单”）。
- 格式统一：十六进制小写 `0x...`；负数加数写作 `− 0x4` 并说明是 addend；字节序列小写空格分隔；文件大小用 B / KiB；中英文与数字之间保持可读空格；CTA 使用 `下一章：<章节名>`。

---

## 六、工程结构与质量门禁

- **目录约定**：`src/core/elf/` 纯 ELF 解析器；`src/features/chapterNN/` 每章的页面、纯模型（`*Model.ts` / 领域模型）、组件与测试；`src/components/` 共享 UI；`src/data/` manifest 与下载元数据；`src/lib/` 格式化工具；`public/samples/` 与 `public/downloads/` 静态资源；`tools/samples/` 固定容器构建 / 校验 / 打包脚本。
- **模型纯函数优先**：真实数据解析、推导与映射放在可单测的纯函数里；组件只负责展示与交互；关键数字不在 JSX 里硬编码；测试同时核对真实样本事实（节、符号、字节、重定位、大小）与关键交互。
- **测试**：每个新模型 / 交互补单测或页面集成测试；测试使用真实样本（经 `createSampleFetch`）与真实 manifest；链接在 `MemoryRouter` 下的 `href` 为 `/ch/...`，浏览器 HashRouter 下为 `#/ch/...`。
- **每次改动后必须通过**：`npm run lint`、`npm run typecheck`、`npm test`、`npm run build`。涉及布局 / 交互时，再用 Headless Firefox 在 1440 / 1280 / 1024 / 768 / 640 / 500px 检查：页面与面板无横向溢出、走查步骤高度逐断点恒定且无内部溢出、自动滚动生效、深链正确、相邻章节无回归。
- **样本改动**：不手改样本与 manifest；改构建脚本后按固定容器流程重建、校验、打包并记录哈希；纯 UI / 文档改动不需要重跑 `samples:verify`，但必须确认样本文件与 manifest 未变。
- **文档同步**：UI 行为 / 章节结构变化时更新 `README.md` 对应章节行（保持读者向）与 `docs/PLAN.md`（记录变更、决策、测试与浏览器验证结果）。
- **Git 工作流**：本地里程碑式提交，提交信息清晰（如 `feat: ...` / `fix: ...` / `docs: ...`）；提交前 `git diff --check` 并确认无意外文件；推送仅在用户明确要求时执行；不覆盖、不回滚用户未确认的改动。
- **环境提示**：若编辑后页面空白，先怀疑旧的 Vite 进程 / 缓存，重启 `npm run dev -- --host 127.0.0.1 --port 5173 --strictPort`。

---

## 七、章节验收清单

新增章节或大改章节交付前逐项确认：

- [ ] **主旨**：本章明确回答一个问题，关键动作都落回 ELF 的节 / 段 / 符号 / 重定位 / 字节 / 地址。
- [ ] **结构**：有承接上一章、总览、引导走查、自由实操、数据与边界、小结与下一章 CTA；小节编号不重复。
- [ ] **真实性与源码对应**：真实产物 / 参考实现 / 教学模拟标注清楚；无伪造样本、输出或工具文本；数字来自真实解析并有测试锁定；样本路径与独立样本说明正确；案例源码已贴出，关键函数 / 数据 / 常量与输入 / 输出节、段、地址、权限、符号或重定位的对应可点击验证并带从真实 ELF 推导的测试。
- [ ] **文案**：无内部开发标记、无进度显示 / 持久化、无 “Your route”；README 读者向；跨章引用与边界表述准确。
- [ ] **交互**：步骤卡高度逐断点恒定；联动选中态同步；自动滚动只在容器内；键盘 / 焦点可用；无页面或组件横向溢出；深链可用。
- [ ] **边界**：包含真实构建命令、共用前提 / 简化、`readelf` / `objdump` 等复验方式，以及“本章停在哪、下一章接手什么”。
- [ ] **质量**：`lint`、`typecheck`、`test`、`build` 全绿；Headless Firefox 多宽度验证通过；相邻章节回归正常。
- [ ] **文档**：`README.md` 章节行与 `docs/PLAN.md` 记录已更新；本地提交完成（推送按需）。

---

## 八、评审工作方式

- 先审 **事实与错误**（数字、字节、路径、链接、工具输出、章节承诺），再审 **结构与教学**（总—分—总、承接与收束、走查是否讲清因果），最后审 **视觉与交互细节**（溢出、固定高度、自动滚动、可访问性）。
- 评审输出先给总体结论，再按优先级列出具体问题与可直接使用的文案 / 结构建议；确认后实施，实施后补测试、跑质量门禁、做多宽度验证并更新文档。
- 发现事实错误或误导性表述时优先修复，并补一条回归断言，避免同类问题再次出现。
