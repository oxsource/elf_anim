# ELF 漫游指南：交互式 ELF 学习项目实现计划

> 文档版本：v1.1（M0–M6 全部完成，v1.0 正式发布：解析器、序章、第 1–10 章交互、2D/3D 内存剧场、PLT/GOT 电话交换台、SONAME/搜索路径/版本实验、运行时接力与 TLS 实验室、加固仪表盘与 strip 实验室、“Hello 的一生”总时间线、本地 ELF 自由探索与挑战模式）  
> 日期：2026-12-25  
> 工作目录：`elf_anim`  
> 状态：M6 完成，v1.0 正式版（11 个单元全部可交互）

---

## 1. 项目定位

**一句话**：把“一个 C 程序如何变成 ELF 文件、又如何变成一个 Linux 进程”做成一条可走、可点、可回放的交互式旅程。

**目标读者**

- 读过或正在读《程序员的自我修养——链接、装载与库》的开发者；
- 想系统理解编译、链接、装载、动态链接，但被 `readelf` 输出和抽象概念卡住的人；
- 需要为调试、性能分析、二进制安全打基础的工程师或高年级学生。

**学完后应该能回答**

1. 同一个 ELF 文件，为什么链接器、内核、动态链接器、调试器“看到”的结构不一样？section 和 segment 分别给谁用？
2. 一行 C 代码怎样经过预处理、编译、汇编，变成一个带重定位的 `.o` 文件？
3. 静态链接器如何做符号解析、归档成员提取和重定位？链接控制脚本又如何决定节放在哪些地址、如何组成 segment？
4. 内核怎样把一个 ELF 文件映射成进程地址空间？PIE、ASLR、按需分页在其中起什么作用？
5. `SONAME`、`DT_NEEDED`、搜索路径与符号版本如何决定运行时加载哪个 `.so`？第一次调用 `puts` 为什么要经过 PLT、GOT 和动态链接器？
6. `_start` 到 `main` 之间发生了什么？TLS、构造函数和退出流程在哪里？
7. RELRO、NX、PIE、CET、Build ID 等现代 Linux 特性怎样体现在 ELF 字段里？

**明确不做的事**

- 不是完整编译器、链接器或 x86-64 模拟器；
- 不是生产级 ELF 分析/反汇编工具；
- v1 只深入支持 **Linux x86-64、ELF64、小端、System V ABI + glibc/GNU binutils 参考行为**；
- 不在浏览器里真正执行机器码或启动 Linux 内核；运行时场景是**由真实 ELF 数据驱动的教学模拟**，且会在界面上明确标注。

---

## 2. 规范与技术基线

### 2.1 “最新 ELF 规范”的实际情况

ELF 通用规范并没有一个不断快速迭代的新版本：公开的 System V ELF gABI 最新草案仍是 **4.1（2013-06-10）**，此后新增的大量实用特性主要出现在处理器补充规范、Linux 内核、glibc 和 GNU binutils 中。因此本项目采用“**稳定通用基线 + 可追溯的 Linux 扩展**”策略，而不是笼统地说“按最新规范”。

| 层面 | 采用基线 | 在项目中的用途 |
| --- | --- | --- |
| ELF 通用格式 | System V ELF gABI 4.1（latest draft，2013-06-10） | ELF 头、节、符号、重定位、程序头、动态段等通用结构 |
| x86-64 处理器补充 | System V AMD64 psABI 1.0 / 当前 master（仍在修订） | 重定位类型、PLT/GOT、TLS、CET 属性、栈布局等 |
| Linux ABI | `elf(5)`、`execve(2)`、`ld.so(8)`，内核 `binfmt_elf` 与 glibc 动态链接器行为 | 装载、辅助向量、解释器、动态链接、符号查找 |
| 参考实现 | 固定摘要的 Ubuntu 24.04 容器（实测：Ubuntu 24.04.5 LTS / GCC 13.3.0 / GNU binutils 2.42 / glibc 2.39-0ubuntu8.14） | 所有示例二进制、反汇编、重定位、运行输出都在其中生成并记录版本 |
| 灵感来源 | 《程序员的自我修养——链接、装载与库》 | 章节主题与学习路径的启发；所有图文与动画均为原创 |

**内容真实性标记**：每个关键画面上都提供三种小标签，避免把教学简化误当成 Linux 源码事实。

- `真实产物`：数值直接来自真实 ELF 文件或真实命令输出；
- `参考实现`：描述 glibc/GNU binutils 的具体行为，版本写入清单；
- `教学模拟`：为了可视化而简化的流程或合成地址，明确说明与真实内核/硬件的差异。

### 2.2 示例产物可复现

每个示例都在 Linux 容器中构建，并生成 `manifest.json` 记录：

- 容器镜像摘要、GCC/binutils/glibc 版本；
- 完整编译与链接命令；
- 输入源文件与二进制 SHA-256；
- `readelf -h -l -S -s -r -d -n`、`objdump -dr -M intel` 等输出摘要；
- 预期运行输出（如构造函数/析构函数顺序）。

浏览器端以真实二进制为准，`src/core/elf` 解析结构，预生成的 JSON 只补充反汇编、源码行映射与命令输出，避免“前端图和真实文件各说各话”。

### 2.3 Linux 验证环境：Colima + Ubuntu 24.04 容器（已实测）

开发机为 macOS Intel（`x86_64`），没有本地 `readelf`、GNU ld 或 Docker。因此用 **Colima（Lima + Apple Virtualization.framework）** 启动 Linux 虚拟机，再在虚拟机内用 Docker 运行固定摘要的 **Ubuntu 24.04 容器**，作为示例产物构建与运行时验证环境。

```text
macOS 13.7.8 x86_64
  └─ Colima v0.10.3 / Lima 2.3.1 VM（vmType=vz，virtiofs，2 CPU / 4 GiB RAM / 30 GiB 磁盘）
       │  Ubuntu 24.04.4 LTS，Linux 6.8.0-117-generic（真实 Linux 内核）
       └─ Docker（client 29.10.2 / server 29.5.2 / buildx v0.39.1）
            └─ Ubuntu 24.04.5 LTS 容器（ubuntu:24.04@sha256:541f4bc6…）
                 ├─ GCC 13.3.0 / GNU ld & as 2.42 / glibc 2.39-0ubuntu8.14
                 ├─ tools/samples/build.sh → build.mjs：编译 6 个示例家族并生成 manifest（26 个产物 / 21 个 ELF）
                 ├─ tools/samples/verify.mjs：重跑 readelf/objdump/ar 与运行输出，逐项校验（已通过）
                 └─ tools/samples/smoke.sh：环境冒烟验证（已通过）
```

**为什么分两层**

- **Ubuntu 24.04 容器**锁住用户态工具链：GCC、GNU ld、GNU binutils、glibc 与动态链接器都来自固定基线；加上基础镜像摘要、包版本与产物 SHA-256，构成可复现构建清单。
- **Colima Linux VM** 提供真实 Linux 内核：`execve`、页错误、ASLR、`/proc/<pid>/maps`、`ld.so` 与 `LD_DEBUG` 等运行时观察是真实内核行为，而不是前端模拟。本次 Colima 的 VM 镜像本身就是 Ubuntu 24.04 系（内核 6.8.0-117-generic），但容器与 VM 的内核/用户态版本仍分别记录，不能互相替代。
- `.ko` 模块加载、系统级 core 策略等依赖具体内核配置的能力不在容器内验证（仍作为可选扩展，必要时另起 Lima Ubuntu cloud VM 或 CI）。

**启动与验证命令**

```bash
# 可选：网络受限时在启动 Colima 的 shell 中设置代理
export https_proxy=http://127.0.0.1:7890 http_proxy=http://127.0.0.1:7890 \
       all_proxy=socks5://127.0.0.1:7890 no_proxy=localhost,127.0.0.1,::1

colima start --cpu 2 --memory 4 --disk 30
colima status

# 构建 Ubuntu 24.04 用户态基线（国内网络可用 APT_MIRROR 加速）
docker build --build-arg APT_MIRROR=http://mirrors.tuna.tsinghua.edu.cn/ubuntu \
  -t elf-anim/samples tools/samples

# 冒烟验证：编译/运行 hello，检查 ELF 头、程序头、动态段、LD_DEBUG、maps、ASLR
docker run --rm -v "$PWD":/work -w /work elf-anim/samples \
  bash tools/samples/smoke.sh
```

**本次实测结果（2026-12-24）**

| 项目 | 实测值 / 结论 |
| --- | --- |
| 宿主机 | macOS 13.7.8（Intel `x86_64`，4 核 / 16 GiB，空余磁盘约 165 GiB） |
| Colima / Lima / Docker | Colima v0.10.3、Lima 2.3.1、Docker client 29.10.2、server 29.5.2、buildx v0.39.1 |
| VM 驱动与挂载 | `vmType=vz`（macOS Virtualization.framework）、`mountType=virtiofs`；2 CPU / 4 GiB / 30 GiB |
| VM | Ubuntu 24.04.4 LTS，`Linux 6.8.0-117-generic x86_64` |
| 容器基础镜像 | `ubuntu:24.04@sha256:541f4bc68ba6724c7bbf055e3f8e9fd1be134f690a5521a22e7904249ed82f09`（Ubuntu 24.04.5 LTS） |
| 用户态工具链 | GCC/g++ 13.3.0、GNU ld/as 2.42、glibc 2.39-0ubuntu8.14 |
| 冒烟结果 | `gcc -g -O0 hello.c` 与 `gcc -c` 成功；`readelf` 读出 ELF64 PIE、13 个程序头、`PT_INTERP=/lib64/ld-linux-x86-64.so.2`；两次运行 `main/puts/stack` 地址不同（PIE+ASLR 生效）；`LD_DEBUG=libs` 与 `/proc/self/maps` 可用；`randomize_va_space=2` |
| 默认编译特征 | 该 GCC 默认生成 **PIE + `BIND_NOW`（full RELRO）+ `.plt.sec`/IBT 相关布局**。因此示例要显式构建 `-Wl,-z,lazy` / `-Wl,-z,norelro` 版本才能演示惰性绑定与无 RELRO 对照，并在清单中记录工具链版本 |

**安装备注（Intel macOS 13 实测）**

- Homebrew 在当前 Intel + macOS 13 上没有 `lima` / `colima` / `docker` 的预编译 bottle，会从源码编译 Go、Lima、Docker CLI，实测耗时很长且被中断。因此本机实际使用官方预编译发行包安装：
  - Lima v2.3.1（官方 `Darwin-x86_64` 压缩包）→ `/usr/local/opt/lima`，并链接 `limactl` 与 `lima` 包装脚本到 `/usr/local/bin`（Colima 依赖命令名 `lima`，只装 `limactl` 会报 `lima not found`）；
  - Colima v0.10.3（官方 `Darwin-x86_64` 二进制）→ `/usr/local/opt/colima/colima` → `/usr/local/bin/colima`；
  - Docker CLI 29.10.2（官方静态压缩包）→ `/usr/local/opt/docker-cli/docker` → `/usr/local/bin/docker`；
  - buildx v0.39.1 → `~/.docker/cli-plugins/docker-buildx`。
- 在较新的 macOS（有 bottle）上可直接 `brew install colima docker docker-buildx`，效果相同。官方预编译二进制只是替代安装路径，不改变验证基线。
- 首次 `colima start` 会下载 Colima 的 Ubuntu 24.04 最小云镜像（`ubuntu-24.04-minimal-cloudimg-amd64-docker.raw.gz`，约 358 MB），本次网络约 20 分钟；缓存在 `~/Library/Caches/colima/caches/`，之后启动很快。
- Colima 0.10.x 在 Intel + macOS 13 启动 `vz` 时会打印“Linux 6.12 需要 macOS 15.5+”的通用警告；本次镜像内核为 6.8.0，实际启动、`colima ssh` 与 Docker 均正常。若未来升级到 6.12+ 内核，Intel + 旧 macOS 需要改用 `qemu`（另装 QEMU）或升级 macOS/换机器。

**代理与 APT 镜像（本机网络实测）**

- Colima 启动时会把宿主机的 `127.0.0.1` 代理自动改写为 VM 网关地址（本次日志显示 `http://192.168.5.2:7890`）写入 Docker daemon 配置，`docker pull ubuntu:24.04` 正常。
- 但给 `docker build` 传 `http_proxy=http://192.168.5.2:7890` 时，`apt` 连接该代理超时/极慢。实测容器直连 `http://mirrors.tuna.tsinghua.edu.cn/ubuntu` 可用（约 4.4 MB/s），因此 Dockerfile 提供 `APT_MIRROR` 构建参数：国内网络构建时传入清华镜像，默认仍为 `archive.ubuntu.com`；不要把 `http_proxy` 构建参数塞进 apt 层。
- 代理地址与镜像选择属于本机/网络环境配置，不提交进仓库；`Dockerfile` 只保留通用的 `APT_MIRROR` 参数。

**日常约定**

- 日常前端开发**不需要**启动 Colima；只有重建/校验示例产物和做运行时实验时才需要。空闲时用 `colima stop` 释放资源。
- 仓库位于 `$HOME` 下，`virtiofs` 默认挂载可访问；示例构建统一通过 `-v "$PWD":/work -w /work` 挂载仓库运行。
- `tools/samples/Dockerfile` 固定基础镜像摘要；实际 GCC、GNU ld、binutils、glibc 版本写入 `public/samples/manifest.json`（M0 随示例构建脚本生成）。
- 回退路径：GitHub Actions 的 `ubuntu-24.04` runner、远程 Linux 主机，或直接用 Lima 启动 Ubuntu cloud 镜像（需要验证内核相关能力时）。

**验证边界**

| 能力 | 容器内验证 | 说明 |
| --- | --- | --- |
| GCC 编译、静态链接、重定位 | 可以 | 真实 Ubuntu 24.04 用户态工具链 |
| `ld -T` 链接脚本与真实布局 | 可以 | 真实 GNU ld 2.42；与第 5 章沙盘逐项对照 |
| `SONAME/DT_NEEDED/RUNPATH`、版本脚本 | 可以 | 真实 `readelf -d`、真实 `ld.so`（glibc 2.39） |
| `LD_DEBUG`、lazy/NOW、`/proc/<pid>/maps`、ASLR | 可以 | 在 Colima VM 的真实内核 6.8 上观察；冒烟已覆盖部分能力 |
| 非 root 用户的搜索路径/setuid 特例 | 可配置 | 容器内创建普通用户并设置权限后验证 |
| `.ko` 加载、内核版本相关行为、系统级 core 策略 | 不适用 | 容器内不做；可选扩展另用 Ubuntu VM/CI |

---

## 3. 体验设计：一条主线，多重视角

### 3.1 主线与视角矩阵

```text
C 源码 → 预处理(.i) → 编译(.s) → 汇编(.o) → 静态链接 → 链接控制脚本布局 → ELF → 装载 → 动态链接 → 运行 → 退出
                                                              │
                                                  多视角透镜（文件 / 节 / 段 / 动态表 / 进程）
```

- **文件视角**：偏移、字节、节、符号表、字符串表、重定位表、动态段；
- **运行时视角**：虚拟地址、段/页映射、栈与辅助向量、PLT/GOT、堆/库映射、CPU 寄存器与调用栈；
- **同步关系**：在任一视角选中一个对象（一个符号、一条重定位、一个段、一个页），其他视角自动高亮它的对应物。例如点中 `.rela.plt` 里 `puts` 的重定位，段视图高亮所属 `PT_LOAD`，内存视图高亮对应 GOT 槽位。

同一个 ELF 文件，不同角色只“看见”自己关心的结构。本项目把这些读者做成可切换的**视角透镜**：

| 视角 | 主要读取的结构 | 关心的问题 | 典型工具 / 接口 | 对应章节 |
| --- | --- | --- | --- | --- |
| 文件 / 字节 | ELF 头、偏移、原始字节 | 这些字节是什么？在文件哪里？ | hexdump、`readelf -h` | 1 |
| 链接器 | section、`.symtab`、`.rela.*`、归档、链接控制脚本 | 符号如何决议？输入节如何合并、放在哪个地址？ | GNU ld、`nm`、`readelf -S/-s/-r` | 2、4、5 |
| 装载器（内核） | program header、`PT_LOAD`、`PT_INTERP`、`PT_GNU_*` | 哪些区间以什么权限映射？入口在哪？ | `execve`、`readelf -l`、`/proc/<pid>/maps` | 2、6 |
| 动态链接器 | `PT_DYNAMIC`、`.dynsym/.dynstr`、hash/version 表、`.rela.plt/.rela.dyn`、GOT/PLT、`DT_NEEDED/DT_SONAME/DT_RUNPATH` | 依赖谁？符号从哪来？GOT 何时被改写？ | `ld.so`、`readelf -d`、`ldconfig` | 7 |
| 调试 / 分析 | `.symtab`、`.debug_*`、`.eh_frame`、Build ID、`.gnu_debuglink` | 源码行、函数名、unwind 信息在哪？ | gdb、addr2line、`objdump -g` | 9 |
| 运行时 / 进程 | 页表、VMA、栈与 `auxv`、TLS/TCB、调用栈 | 此刻内存里有什么？CPU 在做什么？ | `/proc/<pid>/maps`、gdb、strace | 6、8 |
| 安全 | `PT_GNU_STACK`、`PT_GNU_RELRO`、`PT_GNU_PROPERTY`、`DT_FLAGS*`、notes | 哪些缓解措施开启？证据是哪几个字段？ | `readelf`、checksec | 7、9 |

> **section 给链接器与调试器看，segment 给内核装载器与动态链接器看。** 两者描述同一份文件的不同切法：第 2 章先建立叠层关系，第 5 章展示链接器如何通过脚本生成节与段，第 6 章展示内核如何按段映射，第 7 章展示动态链接器如何按 `PT_DYNAMIC` 工作。

### 3.2 六种核心交互模式

1. **可回放时间线**：每章是一组确定的步骤快照，支持播放/暂停、单步前进后退、调速、点击事件跳转、键盘操作；每一步都有短说明、对应源码行或真实命令输出。
2. **字节联动**：图、字段卡片、十六进制视图三者双向高亮；点字段跳到字节，点字节反查字段。
3. **视角透镜**：同一示例在文件偏移、section、segment、动态表、进程映射等视图之间切换；选中对象保持不变，只改变“谁在看、看到什么”，帮助理解同一份数据的多重身份。
4. **对比实验**：`-O0` vs `-O2`、默认链接脚本 vs 自定义脚本、PIE vs no-PIE、ASLR 开/关、lazy vs NOW、有/无 SONAME、partial vs full RELRO、strip vs 未 strip。
5. **打开引擎盖**：每个结论旁可展开真实 `readelf` / `objdump` / `ldd` 命令与输出，并标明“在哪个示例文件上运行”。
6. **小测与挑战**：即时反馈，答错时可直接跳回相关步骤，而不是只给对错。

### 3.3 视觉与可访问性

- **视觉方向**：深色“系统实验室”风格，十六进制与表格用等宽字体；文件视图偏冷色蓝图，运行时视图偏暖色机房；统一色义如下：

| 语义 | 建议颜色 | 用途 |
| --- | --- | --- |
| 代码/可执行 | 青蓝 | `.text`、PLT、RX 段 |
| 只读数据 | 青绿 | `.rodata`、R 段 |
| 可写数据 | 琥珀 | `.data`、RW 段 |
| 零填充 | 紫色虚线轮廓 | `.bss`、memsz 超出 filesz 的部分 |
| 动态链接/重定位 | 品红 | `.dynamic`、`.rela.*`、GOT/PLT 跳转 |
| 符号/调试元数据 | 中性灰 | `.symtab`、`.strtab`、`.debug_*` |
| 可写/错误/未解析 | 红/橙红 | 未定义符号、冲突、无 RELRO |

- 颜色之外同时使用纹理/图标/文字标签，保证色觉障碍用户可读；
- 所有动画提供“减少动效”模式（直接跳到终态）和 2D 替代视图；
- 键盘可操作时间线、标签页和十六进制视图；图表和 3D 场景提供文字摘要；
- 中文界面为主，术语保留英文并用悬浮/侧栏解释；不依赖外部 CDN 字体或脚本。

---

## 4. 章节设计

### 4.1 总览

| # | 章节 | 回答的问题 | 标志性交互 | 里程碑 |
| --- | --- | --- | --- | --- |
| 序 | 一张地图，多重视角 | 这门课怎么走？同一个文件为什么有不同读法？ | 全链路地图、视角透镜、示例程序介绍 | M1 |
| 1 | ELF 头：文件的身份证 | 前 64 个字节到底说了什么？ | 字节显微镜、大小端翻转、找入口点 | M1 |
| 2 | 节、段与符号：文件里的地图 | `.text/.data/.bss` 在哪里？section 和 segment 是什么关系？ | 文件地图、符号追踪、section/segment 叠层与视角矩阵 | M1 |
| 3 | 从 C 到机器码：编译流水线 | 一行 C 如何变成带重定位的 `.o`？ | 四栏流水线、`-O0/-O2` 对比、指令字节联动 | M2 |
| 4 | 静态链接：符号决议与重定位 | 多个 `.o` 和归档如何合成可执行文件？ | 链接工作台、归档成员提取、重定位补丁动画 | M2 |
| 5 | 链接控制脚本：谁决定地址与布局 | `.text` 为什么在这个地址？脚本如何影响节与段？ | “布局沙盘”：默认脚本 vs 自定义 `MEMORY/SECTIONS/PHDRS/AT>`，真实 `ld -T` 产物 | M2 |
| 6 | 装载：从文件到进程 | 内核如何把段映射进地址空间？ | Three.js“内存剧场”、页表走查、缺页、ASLR | M3 |
| 7 | 动态链接：第一次调用 `puts` 与 SONAME 链 | 为什么要绕 PLT/GOT？`SONAME` 如何决定加载谁？ | 电话交换台式调用流、SONAME 依赖链、lazy/NOW、搜索路径与符号版本 | M4 |
| 8 | 运行时接力：从 `_start` 到退出 | `main` 前后发生了什么？TLS 在哪里？ | 调用栈时间线、寄存器面板、双线程 TLS 对比 | M5 |
| 9 | 安全、调试与 ELF 家族 | RELRO/NX/PIE 如何从字段看出来？ | 加固仪表盘、strip 实验、ELF 家族图鉴 | M5 |
| 10 | 综合实验室 | 我能不能独立读懂一个 ELF？ | “Hello 的一生”总时间线、上传本地 ELF、挑战模式 | M6 |

### 4.2 分章详述

#### 序章：一张地图，多重视角

- **学什么**：全书路线；`hello` 示例从源码到退出的位置；文件偏移与虚拟地址是两套坐标；链接器、装载器、动态链接器、调试器各自读取哪些表；后续每章会拆开哪一层。
- **交互与效果**：首页是一张可缩放的全链路地图，示例 ELF 文件从左侧“文件”滑入右侧“地址空间”的预览动画；点击任一站点跳到对应章节。用户可以选择“先看文件，再看进程”或按推荐顺序学习。
- **数据与边界**：只做导览，不引入未经解释的数值。
- **验收**：所有章节入口可达；路线图 10 个站点与六组真实样本的关联章节链接均可跳转。

#### 第 1 章：ELF 头——文件的身份证

- **学什么**：`e_ident`（魔数、`EI_CLASS`、`EI_DATA`、`EI_VERSION`、`EI_OSABI`）；`e_type`、`e_machine`、`e_version`、`e_entry`、`e_phoff`、`e_shoff`、`e_flags` 与各表项大小/数量字段；小端字节序；`e_entry` 是虚拟地址而不是文件偏移；ELF64 头 64 字节与 ELF32 头 52 字节的布局差异。
- **交互与效果**：
  - “字节显微镜”：上方是带偏移的十六进制与 ASCII，中间是字段卡片，下方是二进制位与解码结果；悬停/点击任意一侧，其余两侧同步高亮；
  - 点击 `e_entry` 时同时显示它的十六进制值与“如何从程序头找到入口代码”的下一步提示；
  - 小端演示：把 `02 00`、`3e 00` 等字节翻转组合成 `0x0002`、`0x003e` 的过渡动画；
  - 小挑战：“找出 `e_entry` 对应的字节”“这个文件是 ET_REL 还是 ET_DYN？”；
  - 显示真实 `readelf -h` 输出对照。
- **数据与边界**：全部来自真实 `hello` / `calc.o` 的字节，`elf-core` 实时解析；不模拟。
- **验收**：头部所有字段解析正确；截断或非法魔数文件有友好提示；与 `readelf -h` 逐字段一致。

#### 第 2 章：节、段与符号——文件里的地图

- **学什么**：节头表字段（`sh_name/sh_type/sh_flags/sh_addr/sh_offset/sh_size/sh_link/sh_info/sh_addralign/sh_entsize`）；常见节（`.text/.rodata/.data/.bss/.symtab/.strtab/.dynsym/.dynstr/.rela.text/.eh_frame/.comment/.note.*`）；`SHT_NOBITS` 与 `.bss` 不占文件字节；符号表项（`st_name/st_info/st_other/st_shndx/st_value/st_size`）、绑定/类型/可见性、未定义符号；重定位表项的 `r_offset`、`r_info`、`r_addend`；**section 供链接与调试使用，segment 供内核装载使用**，二者不是一一对应；同一文件在链接器、装载器、动态链接器、调试器眼中的不同切面。
- **交互与效果**：
  - “文件地图”：按文件偏移画出节的色块与对齐空隙，支持缩放、筛选和点击；
  - 点击节显示十六进制、ASCII、解析后的表项（如 `.symtab` 显示为可读表格）；悬停符号时只高亮其对应的 `st_name` 字符串字节与定义所在节；
  - “符号追踪”：从 `main` 或未定义符号跳到 `.rela.text` 中的引用；未定义符号用虚线连接到其重定位条目；
  - “section → segment 叠层”：切换后显示每个 `PT_LOAD` 覆盖了哪些节、哪些空隙被一起读入，以及 `.bss` 如何从 `p_memsz > p_filesz` 中“长出来”；
  - “视角透镜”：在文件偏移、section、segment、dynamic 四个视图间切换，保持同一选中对象联动，并用提示卡说明“谁在读这张表、为什么需要它”；
  - 文件大小 vs 内存大小滑杆：拖动显示 `.bss` 只增加内存尺寸，不增加文件尺寸。
- **数据与边界**：真实 `hello` 与目标文件；解析器结果与 `readelf -S -s -r -l` 对照。
- **验收**：节、符号、字符串、重定位解码正确；扩展节数量/越界输入不崩溃；四种视角的同一对象联动高亮一致；颜色与图例一致。

#### 第 3 章：从 C 到机器码——编译流水线

- **学什么**：预处理（宏展开、头文件包含、条件编译）→ 编译（生成汇编）→ 汇编（生成 `ET_REL` 目标文件）→ 链接前的状态；为什么 `.o` 中代码地址从 0 开始、外部符号与字符串引用要靠重定位；编译器优化 `-O0` 与 `-O2` 的差别；调试信息 `-g` 如何帮助源码行对应。
- **交互与效果**：
  - 四栏“流水线”：C 源码 → 预处理输出 → Intel 语法汇编 → `.o`（节地图 + 十六进制 + 重定位列表）；
  - 点“下一步”逐阶段变形，每一步高亮新产生的部分（例如宏在 `.i` 中消失、字符串字面量进入 `.rodata`、`call` 指令留下 `R_X86_64_PLT32`/`PC32` 占位）；
  - 点击某条汇编指令，高亮它对应的二进制字节和（若存在）重定位条目；
  - `-O0` / `-O2` 切换：并排显示汇编行数、代码节大小、被优化掉的指令，并解释“优化不是魔法，是删/换了什么”；
  - 命令抽屉展示真实 `gcc` 命令与 `objdump -dr -M intel` 输出。
- **数据与边界**：真实 GCC 输出与 `.o` 文件预生成；**不在浏览器中编译 C**，界面明确说明这是回放真实构建产物。
- **验收**：源码行、汇编、字节、重定位之间的映射来自构建清单而非手工编造；两种优化级别可切换。

#### 第 4 章：静态链接——符号决议与重定位

- **学什么**：静态链接的完整步骤——符号解析（强符号/弱符号/COMMON/未定义）、静态归档 `.a` 的成员提取规则与顺序敏感性、输入节合并、重定位计算、入口点与 `crt` 目标文件；常见 x86-64 重定位：`R_X86_64_64`、`R_X86_64_PC32`、`R_X86_64_PLT32`、`R_X86_64_32S` 等；地址如何进一步由链接控制脚本决定见第 5 章。
- **交互与效果**：
  - “链接工作台”：左栏放 `main.o`、`add.o` 与 `libcalc.a`，中栏是符号决议表（每个符号来自哪个目标文件、强/弱、保留/丢弃），右栏是逐渐成形的输出节与重定位列表；
  - 逐步播放：合并符号表 → 按需从归档抽取成员（未被引用的成员保持灰色，解释“为什么没有链进来”）→ 合并同名输入节 → 对每条重定位执行“打补丁”：放大显示重定位位置前后字节、公式与代入值；
  - 情景切换：两个强符号冲突 → 链接错误；强符号覆盖弱符号；把 `-lcalc` 放到引用它的目标文件前面 → 未定义引用；循环依赖时用 `--start-group/--end-group`；
  - 可选高级开关：`-ffunction-sections -fdata-sections -Wl,--gc-sections` 的节回收效果。
- **数据与边界**：真实 `.o`、归档与重定位表；重定位计算先使用教学用确定性地址，不保证与 GNU ld 逐字节相同，但公式与结果对照真实 `readelf -r` / `ld` 验证；真实脚本产物与完整布局控制由第 5 章展示。
- **验收**：支持的重定位计算正确；冲突/顺序场景与 GNU ld 语义一致；能明确说出“链接器不是把文件拼在一起，而是在决议符号和改写地址”。

#### 第 5 章：链接控制脚本——谁决定地址与布局

- **学什么**：链接控制脚本（linker script，`ld -T` / `-Wl,-T`）与符号版本脚本（version script，`--version-script`）的区别；GNU ld 默认脚本（`ld --verbose`）；`ENTRY`、`MEMORY` 内存区域、`SECTIONS` 中的输入节与输出节、位置计数器 `.`、`ALIGN`、`KEEP`、`AT>`/`AT`（VMA 与 LMA 分离）、符号定义与 `PROVIDE/HIDDEN`、`/DISCARD/`、`ASSERT`、`INCLUDE`；`PHDRS` 如何显式控制 `PT_LOAD` 等段及其权限；输出节如何被归入段；为什么引导程序、内核、嵌入式项目需要自定义脚本；GNU ld 与 lld 对脚本子集支持的差异（本项目以 GNU ld 为准）。
- **交互与效果（“布局沙盘”）**：
  - 用 `tiny` 示例：左侧切换默认脚本与自定义 `link.ld`，中间显示 `.text/.rodata/.data/.bss` 输出节的地址、大小与对齐空隙，右侧实时生成 `PT_LOAD` 段条带与权限；切换脚本时地址和段的变化以过渡动画呈现；
  - 可调参数：`ENTRY`、`MEMORY` 起始地址/大小、输出节起始地址、对齐、`AT>` 加载地址、是否把 `.data` 放进单独段、`KEEP` 关键节等；每次改动同步显示对 `readelf -S -l` 与 map 文件的影响；
  - “脚本实验”提供若干预置脚本变体（由 Linux 容器中的真实 GNU ld 构建）：如 ROM+RAM 两段布局、`.data` 独立加载地址（LMA ≠ VMA）、显式 `PHDRS`、未对齐导致段合并；浏览器内切换预置变体并对比真实产物，不在浏览器里运行 `ld`；
  - “脚本 vs 版本脚本”对照卡：`-Wl,-T,link.ld` 改变节/段布局与地址，`--version-script=greet.map` 控制符号的导出/隐藏与版本节点（如 `global: greet; local: *;`），混用/混淆时的现象；
  - 常见错误演示：输出节未按页对齐导致权限被合并扩大、`KEEP` 遗漏导致 `--gc-sections` 回收入口或关键节、`AT>` 使用不当导致 LMA 与 VMA 错位。
- **数据与边界**：预置脚本变体全部由 Linux 容器内真实 GNU ld 构建，`readelf -S -l`、`ld -Map` 与加载后的 `readelf -l` 作为校验基准；可交互沙盘运行的是**教学布局模拟器**，只支持脚本语义子集，不替代 GNU ld；界面区分“真实产物”与“教学沙盘”。
- **验收**：每个预置脚本变体的沙盘结果与真实 `readelf -S -l` 的地址、权限、段归属一致；能解释输入节→输出节→段、VMA/LMA 与 `AT>`、`MEMORY`/`SECTIONS`/`PHDRS` 的作用；能区分链接控制脚本与符号版本脚本。

#### 第 6 章：装载——从文件到进程

- **学什么**：承接第 5 章的布局，内核只看 program header：`PT_LOAD`、`PT_INTERP`、`PT_PHDR`、`PT_DYNAMIC`、`PT_TLS`、`PT_GNU_STACK`、`PT_GNU_RELRO`、`PT_GNU_EH_FRAME`、`PT_GNU_PROPERTY`；`p_offset/p_vaddr/p_filesz/p_memsz/p_flags/p_align`；装载偏置（ET_EXEC 无偏置，ET_DYN/PIE 加随机基址）；`p_vaddr ≡ p_offset (mod p_align)`；`.bss` 零填充；`execve` 建立初始栈（`argc/argv/envp/auxv`）与寄存器；`AT_PHDR/AT_ENTRY/AT_BASE`；4 级页表、TLB、按需分页与页错误；`/proc/<pid>/maps` 权限。
- **交互与效果（Three.js 主场景“内存剧场”）**：
  - 2.5D 正交/轻等距场景，从左到右：**ELF 文件与段** → **虚拟地址空间** → **MMU/TLB 与 4 级页表** → **物理内存帧与 CPU**；总线用发光包动画表示取指/页表访问/缺页处理；
  - 时间线步骤：`execve` 校验 → 映射主程序与解释器 → 建立栈与 `auxv` → 设置寄存器并跳入入口 → 第一次取指（页错误）→ 页表走查（PML4→PDPT→PD→PT）→ TLB 命中/未命中 → 后续取指；
  - 可交互：点击任意 `PT_LOAD` 聚焦映射范围；开关 ASLR（重新随机基址，观察入口、GOT、栈地址一起变化）；切换 PIE / no-PIE；点击 `.bss` 或代码页触发按需分页；侧栏同步 `/proc/<pid>/maps` 风格表格与寄存器（`rip/rsp/rbp/rdx`）；通过“视角透镜”一键切回 section 视图，观察同一段代码/数据在链接器眼中的位置；
  - 2D SVG 降级视图保留相同的分段映射、页表走查和地址数值，移动端/无 WebGL/减少动效时自动使用；
  - 配套“小文件”示例 `tiny`（无 libc 的静态 ELF，含默认脚本与自定义脚本版本）让映射关系一目了然，再用真实 PIE `greet` 看 glibc 场景的复杂性。
- **数据与边界**：程序头、段权限、`p_vaddr/p_offset/p_filesz/p_memsz/p_align` 为真实值；**基址随机值、物理帧、页表项、栈地址为教学模拟**，不执行真实机器码；`auxv` 字段含义按 Linux x86-64 参考；明确标注“非内核源码回放”。
- **验收**：所有 `PT_LOAD` 映射区间/权限/零填充由 ELF 计算得出；页表走查结果与虚拟地址一致；ASLR/PIE 切换保持入口与 GOT 地址自洽；从 section 视图切到 segment/映射视图时同一对象正确联动；桌面 60fps 目标，移动端可用降级方案。

#### 第 7 章：动态链接——第一次调用 `puts` 与 SONAME 链

- **学什么**：`ET_DYN` 共享对象与位置无关代码；`PT_INTERP`（`ld-linux-x86-64.so.2`）；`.dynamic`（`DT_NEEDED/DT_SONAME/DT_STRTAB/DT_SYMTAB/DT_JMPREL/DT_PLTGOT/DT_FLAGS/DT_FLAGS_1/DT_RUNPATH/DT_RPATH`）；`SONAME` 的生成与传播链（链接时 `-Wl,-soname,libgreet.so.1` → 开发符号链接 `libgreet.so` → 使用方写入 `DT_NEEDED=libgreet.so.1` → 运行时查找）；`-lgreet` 与 `-l:libgreet.so.1` 的区别、无 SONAME 时的行为、`ldconfig` 缓存与 `ld.so` 搜索顺序（`DT_RPATH` → `LD_LIBRARY_PATH` → `DT_RUNPATH` → 缓存 → 默认目录，setuid 等特例在界面标注）；GOT 与 PLT、`.rela.plt`/`.rela.dyn`、lazy 与 NOW、`.got.plt` 初始布局、解析与回填 GOT；`LD_PRELOAD` 与符号抢占；符号版本脚本（version script）与 `.gnu.version/.gnu.version_d/.gnu.version_r` 的匹配；`dlopen/dlsym`、IFUNC 概念；partial RELRO 与 full RELRO。
- **交互与效果（“电话交换台” + “SONAME 档案链”）**：
  - 调用流时间线：`call puts@plt` → 首次进入 PLT 桩 → 跳到 GOT 槽（初始指向回跳桩）→ 携带重定位索引进入解析器 → 在 `libgreet.so.1`/`libc.so.6` 中查找符号 → 把真实地址写回 GOT → 跳转 `puts`；第二次调用时高亮“GOT 已填好，直接过去”；
  - 右侧实时显示真实 `.plt` 指令字节、GOT 槽内容、对应的 `.rela.plt` 项与解析日志风格输出；
  - 开关：lazy（`-z lazy`，GOT 可写）vs NOW（`-z now`，加载时全部解析，GOT 随后只读），切换后观察惰性解析步骤消失、RELRO 映射权限变成 `r--p` 的差异；
  - “SONAME 链条”：以文件依赖图展示 `greet --DT_NEEDED--> libgreet.so.1`，区分构建期 `-lgreet` 命中的 `libgreet.so` 开发符号链接与运行期实际加载的 `libgreet.so.1`；切换情景：正常 SONAME、未设置 SONAME、SONAME 与文件名不一致、库不在搜索路径、`LD_LIBRARY_PATH`/`RUNPATH` 改变解析结果；每步同步显示 `readelf -d` 的 `SONAME/NEEDED/RUNPATH` 字段与 `ld.so` 实测日志；
  - “库搜索路径实验”：组合切换 `LD_PRELOAD`、`RUNPATH`、`RPATH`、`LD_LIBRARY_PATH`、`ld.so.cache`，看最终选中哪个库；拖动一个同名 `LD_PRELOAD` 库演示符号抢占；
  - “符号版本实验”：用版本脚本 `greet.map` 导出 `GREET_1.0` / `GREET_2.0`，切换依赖库版本，观察 `.gnu.version`、`DT_VERNEED` 的匹配结果与真实 loader 的版本缺失报错；
  - 附加卡片：`dlopen/dlsym`、IFUNC、`LD_DEBUG=bindings` 输出对照。
- **数据与边界**：真实 `greet`/`libgreet.so.1` 的 PLT/GOT 字节、动态段、`DT_NEEDED`/`DT_SONAME`/`DT_RUNPATH`、版本表与重定位项来自解析器与构建清单；`libc` 内部查找、解析器步骤、缓存查找和搜索顺序是简化流程并标 `参考实现`/`教学模拟`；默认目录、`ld.so.cache` 与 setuid 限制因发行版而异，以构建清单记录的容器版本为准；不同 glibc/binutils 版本的 PLT 细节会变化（如 `.plt.sec`、IBT），不把 glibc 内部步骤说成唯一实现。
- **验收**：PLT/GOT/重定位数值与真实文件一致；lazy 与 NOW 的状态转换、GOT 权限差异、搜索路径结果正确；SONAME 链条与真实 `readelf -d`、符号链接和 `ld.so` 行为一致；版本匹配/不匹配场景与容器内真实 loader 报错一致。

#### 第 8 章：运行时接力——从 `_start` 到退出

- **学什么**：可执行文件的入口为什么通常是 `_start` 而非 `main`；`_start` 如何准备参数并调用 `__libc_start_main`；`__libc_start_main` 的初始化职责（简化）；`.init_array`/`.fini_array`、`_init/_fini`；构造函数/析构函数与 `atexit` 顺序；`return` 从 `main` 返回后的 `exit` 流程与 `_exit` 直接退出的区别；x86-64 调用约定中的栈对齐与寄存器；线程局部存储 TLS（`.tdata/.tbss`、`PT_TLS`、`%fs` 基址、不同 TLS 模型）；vDSO 与系统调用边界。
- **交互与效果**：
  - “运行时接力”时间线：调用栈、寄存器（`rip/rsp/rbp/rdi/rsi/rdx`）与相关内存并排；单步显示 `_start → __libc_start_main → 初始化 → init_array → main → exit → atexit → fini_array → _exit`；每步标注“真实 ELF 数据”或“glibc 参考流程（简化）”；
  - TLS 演示：两个模拟线程并排，各自拥有同一份 `.tdata/.tbss` 的独立副本，`%fs` 指向各自 TCB；切换线程时观察 `__thread` 变量地址变化；
  - vDSO 卡片：点击 `clock_gettime` 走 vDSO 快路径，或切换为 `syscall` 慢路径进入内核；
  - “为什么 `printf` 在 `main` 之前不能用？”等小测。
- **数据与边界**：真实示例的构造/析构/`atexit` 输出顺序、`.init_array/.fini_array`、`PT_TLS` 与重定位来自真实二进制；glibc 内部函数名与流程随版本变化，界面用 `参考实现` 标注，不逐指令模拟。
- **验收**：时间线顺序与真实运行输出一致；TLS 镜像、偏移与 `PT_TLS` 数据一致；简化处有说明。

#### 第 9 章：安全、调试与 ELF 家族

- **学什么**：常见二进制加固及其 ELF 字段来源——PIE（ET_DYN + `DF_1_PIE`/入口等）、NX（`PT_GNU_STACK` 无执行位）、RELRO（`PT_GNU_RELRO` + `DF_BIND_NOW/DF_1_NOW`）、栈保护（`__stack_chk_fail` 符号引用，启发式）、FORTIFY（`*_chk` 符号，启发式）、CET（`PT_GNU_PROPERTY` / `.note.gnu.property` 中的 IBT/SHSTK 位）；Build ID（`.note.gnu.build-id`）；符号剥离与独立调试信息（`strip`、`objcopy --only-keep-debug`、`.gnu_debuglink`）；`readelf/objdump/nm/ldd` 的安全使用提醒；ELF 家族：`ET_REL`、`ET_EXEC`、`ET_DYN`、`ET_CORE`，以及 Linux 下的内核模块 `.ko`、eBPF ELF 等扩展。
- **交互与效果**：
  - “加固仪表盘”：对 `greet_lazy`、`greet_now`、`greet_norelro` 等变体显示检查结果；每个徽章可点开“证据链”：对应字段、原始字节、`readelf` 输出、解释以及“这不是完整安全评估”的提示；
  - “strip 实验室”：切换未剥离/已剥离/带 `.gnu_debuglink` 的版本，观察 `.symtab`、`.debug_*` 消失或外置，而 `.dynsym` 仍保留；
  - “ELF 家族图鉴”：用真实 `.o`、静态 EXEC、PIE、共享库、核心转储（可选）、`.ko`/eBPF（可选）卡片对比 `e_type/e_machine/e_entry/phoff/shoff`；未生成真实样本的类别只做“扩展阅读”，不放伪造文件。
- **数据与边界**：仪表盘只根据解析出的真实字段与符号做**启发式**判断，不冒充专业安全扫描器；所有判断都能展开证据。
- **验收**：加固差异能在字段层解释；strip 前后差异正确；所有徽章可追溯。

#### 第 10 章：综合实验室

- **“Hello 的一生”总时间线**：把前面章节串成一条可播放的长时间线，从一行 C 代码、链接脚本布局到进程退出；每个事件可在“文件 / 地址空间 / 调用栈”三个面板间联动跳转，并随时用视角透镜切换读法。
- **自由探索**：上传本地 ELF（仅浏览器本地解析，不上传服务器）；用视角透镜查看头部、节、段、符号、重定位、动态段（含 `SONAME/NEEDED/RUNPATH`）、版本表、notes 与加固启发式结果。对 ELF32/大端/其他架构给出清晰的支持范围提示；文件大小限制（建议 64 MB），大文件放入 Web Worker 解析。
- **挑战模式**：10–15 道题与操作任务，例如“找出 `puts` 对应的 PLT 桩与 GOT 槽”“解释为什么 `.bss` 不占文件空间”“根据链接脚本写出 `.data` 的 VMA/LMA”“解释 `SONAME`、`NEEDED` 与符号链接的关系”“预测 ASLR 后入口地址如何变化”“根据 `readelf -r` 算出一个重定位结果”；答错可一键回到对应章节步骤。
- **命令速查与延伸阅读**：`readelf/objdump/nm/ldd/ldconfig/strace` 常用选项、安全注意事项、规范链接。
- **验收**：上传解析健壮、无网络上传、错误可恢复；总时间线和章节互相跳转；视角透镜在自由探索中可用；完成状态可见。

---

## 5. 示例程序与数据管线

### 5.1 示例家族

| 示例 | 服务章节 | 内容与构建变体 |
| --- | --- | --- |
| `hello` | 序、1、2 | 最小 C 程序（`puts` + 返回值），默认 PIE + `-g`；另有 `-no-pie` 版本便于看固定地址 |
| `pipeline` | 3 | 包含宏、条件编译、静态函数、全局/静态变量、字符串字面量；生成 `.i`、`.s`、`.o`，`-O0` 与 `-O2` 两套 |
| `calc` | 4 | 多翻译单元：`start.S`、`main.c`、`add.c`、`mul.c`、`log.c`、`pick_main.c`、`weak.c`、`strong.c`、`strong2.c` → 9 个目标文件；`libcalc.a` 只含 `mul.o` 与 `log.o`；`main.o` 的 `.rela.text` 含 PLT32/PC32，`.rela.data` 含 3 个 `R_X86_64_64`；真实链接 `calc`（exit 126）与 `calc.map`。M2 追加：`calc_weak`（仅弱定义，最终 WEAK，exit 11）、`calc_strong`（强覆盖弱，最终 GLOBAL，exit 22）、`calc_whole`（`--whole-archive` 让 `log.o` 进入，exit 126）；场景 `scenarios.bad_order`（`-lcalc` 写在目标文件前 → 真实 `undefined reference to calc_mul`）与 `scenarios.duplicate_strong`（两个强 `calc_pick` → 真实 `multiple definition`）。未做 `--gc-sections` 情景，留作后续 |
| `tiny` + `link.ld` 变体 | 5、6 | 无 libc 的 freestanding 静态 ELF（`_start` 直接 `write/exit` 系统调用）。`tiny_default`（GNU ld 默认脚本：4 LOAD + GNU_STACK）、`tiny_flat`（`link_flat.ld`：`MEMORY/SECTIONS/PHDRS`，三个可运行 `PT_LOAD`）、`tiny_lma`（`link_lma.ld`：`.data` VMA 0x410000 / LMA 0x401010，`.bss` 使用独立 `bss` PHDR，4 LOAD，仅用于布局观察）、`tiny_merge`（`link_merge.ld`：省略 MEMORY/PHDRS 且不按页对齐 → 同页四节合并为单个 RWE LOAD，真实 `linkWarnings` 记录 RWX 警告，可运行）、场景 `scenarios.overflow`（`link_overflow.ld`：ROM LENGTH 0x20 → 真实 ld 报 `overflowed by 112 bytes`，不产生输出文件） |
| `greet` + `libgreet.so.1` | 2、6、7、9 | `libgreet.so.1` 设置 `SONAME=libgreet.so.1`，`greet.map` 导出 `GREET_1.0` 的 `greet/greet_version`；构建时临时创建 `libgreet.so` 开发符号链接、链接后删除；四个消费者：`greet`（默认 PIE + full RELRO/BIND_NOW）、`greet_lazy`（`-z relro,-z lazy`）、`greet_norelro`（`-z norelro,-z lazy`）、`greet_nopie`，均带 `DT_RUNPATH=$ORIGIN`。M4 追加：`greet_rpath`（`--disable-new-dtags` → `DT_RPATH=$ORIGIN`）、`greet_badrunpath`（`RUNPATH=$ORIGIN/nowhere`）、`greet_nosoname` + `libgreet_nosoname.so`（无 `DT_SONAME`，用 `-l:libgreet_nosoname.so` 链接）、`libgreet_preload.so`（`LD_PRELOAD` 抢占库）、`alt_good/libgreet.so.1`（GREET_1.0，版本 777）、`alt_badver/libgreet.so.1`（`greet_v2.map` 只导出 GREET_2.0）、`alt_unversioned/libgreet.so.1`（无版本信息）、`greet_dlopen`（dlopen/dlsym 示例）、`ifunc_demo`（GNU IFUNC / `R_X86_64_IRELATIVE`）与 `ld_debug_bindings.txt`（真实 `LD_DEBUG=bindings` 节选）；以及 23 条 `experiments` 真实运行记录。M5 追加：`greet_hardened`（`-O2 -D_FORTIFY_SOURCE=2 -fstack-protector-all` → 真实引用 `__stack_chk_fail@GLIBC_2.4` 与 `__printf_chk@GLIBC_2.3.4`）；strip/独立调试信息等变体放在 `runtime` 家族 |
| `runtime` | 8、9 | 构造函数、析构函数、`atexit`、`__thread` 变量（`-ftls-model=initial-exec`）；M0 已生成并记录真实 stdout 顺序（ctor → main → atexit → dtor），包含 `PT_TLS`、`.tdata/.tbss`。M5 追加：`runtime_order`（constructor 101/102/default、destructor 101/102/default、两个 atexit 处理器，真实 `.init_array/.fini_array` 各 4 项与 LIFO 输出顺序）、`libtls.so.1` + `runtime_tls`（`-fPIC -ftls-model=global-dynamic` 共享库与消费者：`__tls_get_addr@plt`、`DTPMOD64/DTPOFF64`、`TPOFF64` 与真实输出）、`runtime_stripped`（`strip --strip-all`）、`runtime_debuglink`（`strip --strip-debug` + `objcopy --add-gnu-debuglink`）与 `runtime.debug`（`objcopy --only-keep-debug`，装入节 NOBITS） |
| 可选扩展 | 9 | `.ko` 内核模块、`ET_CORE` 核心转储、eBPF ELF；M5 仍未生成真实样本，只作为“扩展阅读 · 无真实样本”文字卡片，不放置伪造 ELF（容器内不构建内核模块） |

**M0 首批产物（2026-12-24）**：6 个示例家族、26 个产物（21 个 ELF、1 个归档、4 个文本）、14 个源文件、10 个可运行输出；`public/samples/manifest.json` 记录固定镜像摘要、GCC 13.3.0 / GNU ld 2.42 / glibc 2.39 基线、构建命令、SHA-256、readelf/objdump 原始输出、由 readelf 解析出的 golden facts 与真实运行 stdout/退出码。`verify.mjs` 的 310 项检查与前端 42 个单测通过，连续两次重建字节级一致。

**M1 golden facts 扩展（2026-12-24）**：`tools/samples/readelf.mjs` 新增解析 readelf 的 symbols、relocations、dynamic、notes 与 GNU versionInfo 输出；manifest（`phase: "M1"`，约 856 KB）的 `facts` 现覆盖 21 个 ELF 的 header、program headers、section headers、symbols、relocations，以及存在时的 dynamic、notes、versions。`verify.mjs` 仍在容器内重跑全部工具输出并重建这些 facts 逐项比较，310 项检查通过。

**M2 样本扩展（2026-12-24）**：manifest（`phase: "M2"`，约 1.0 MB，SHA-256 `8f48bc29b3a296295093066bd041970825b05d23462965d1730bf721b78ee0e4`）现包含 6 个示例家族、34 个产物（29 个 ELF、1 个归档、4 个文本）、20 个源文件、14 个可运行输出；`calc` 与 `tiny` 新增 9 个 ELF、7 个源文件与 3 个真实失败链接 `scenarios`（`bad_order`、`duplicate_strong`、`overflow`）。`tiny_merge` 的 `linkWarnings` 保存真实 RWX 警告。`verify.mjs` 现执行 440 项检查：除原有 readelf/objdump/ar/nm、哈希、golden facts 与运行输出外，还会重跑 3 个失败链接情景，核对退出码、规范化后的 stdout/stderr 与“不残留输出文件”。连续两次重建 manifest SHA-256 一致。

**M3 样本与校验（2026-12-25）**：M3 无需新增或重建样本——直接复用已有真实产物 `tiny_flat`（静态 ET_EXEC，3 LOAD）、`tiny_merge`（单 RWX LOAD + GNU_STACK）、`hello_pie`（动态 PIE，PT_INTERP + RELRO）、`hello_nopie`（动态 no-PIE，固定入口 0x401050）与 `greet`（glibc PIE + 版本脚本），共 5 个 ELF。`verify.mjs` 仍为 440 项检查通过，manifest 与 SHA-256 未变（`8f48bc29…`）。新增验证全部在前端测试与模型测试中：对 5 个真实 ELF 校验每个 PT_LOAD 的页对齐、`p_vaddr ≡ p_offset (mod p_align)`、运行时范围、零填充、VMA 不重叠、entry 在可执行 LOAD 内、节→段归属；并用真实文件字节核对入口指令字节（objdump vs 文件偏移）、用 manifest `readelf -l` 文本核对 PT_INTERP 字符串。页面额外读取 5 个 ELF 的真实 `objdump` 首两条入口指令（如 `hello_pie` 的 `f3 0f 1e fa endbr64` / `31 ed xor ebp,ebp`，`tiny_flat` 的 `48 c7 c0 01 00 00 00 mov rax,0x1` / `48 c7 c7 01 00 00 00 mov rdi,0x1`）。

**M4 样本与校验（2026-12-25）**：`greet` 家族追加 10 个 ELF 与 1 个文本产物（共 11 个新产物；总数 39 个 ELF / 45 个产物 / 27 个源文件 / 18 个可运行输出，1 个归档 + 5 个文本；manifest 约 1.6 MB，`phase: "M4"`，SHA-256 `b389484da945af21dd89de231812a5a791abc2403e43f311a63506dc4226bf97`，连续两次重建一致）：`greet_rpath`、`greet_badrunpath`、`greet_nosoname`、`libgreet_nosoname.so`、`libgreet_preload.so`、`alt_good/libgreet.so.1`、`alt_badver/libgreet.so.1`、`alt_unversioned/libgreet.so.1`、`greet_dlopen`、`ifunc_demo` 与文本 `ld_debug_bindings.txt`；原有 5 个产物字节未变，仅 `greet_lazy` 追加 `readelf -V` 上下文。`readelf.mjs` 修正 `DT_BIND_NOW`（flag-only 动态标签，无 d_val）的解析（`greet_rpath` 因 `--disable-new-dtags` 生成 `BIND_NOW` 标签而不是 `FLAGS BIND_NOW`）。新增 `experiments` 字段与 23 条真实运行记录：`greet_lazy`/`greet_rpath` × LD_LIBRARY_PATH（未设置 / alt_good / alt_badver / alt_unversioned）× LD_PRELOAD 开关（16 条）、`greet_badrunpath` ×（未设置 / `.`）× LD_PRELOAD（4 条）、`greet_nosoname`、`greet_dlopen` 成功/失败（3 条）；全部在 `public/samples/greet` 下以相对 cwd 运行，记录退出码、规范化后的 stdout/stderr。`verify.mjs` 现执行 **677 项检查**：新增 10 个 ELF 的 readelf/facts 校验与文本产物哈希、23 × 3 条实验复现、`LD_DEBUG=bindings ./greet_lazy ELF` 过滤节选的重放与对比（去掉 PID 前缀、仓库路径规范为 `<repo>`）。关键实测：`LD_LIBRARY_PATH=alt_good ./greet_lazy` → alt_good（777）而 `./greet_rpath` → `$ORIGIN`（12）；`alt_badver` → `version \`GREET_1.0' not found`（exit 1）；`alt_unversioned` → `no version information available` 警告后成功；`greet_badrunpath` 无 env → `libgreet.so.1: cannot open shared object file`（exit 127），`LD_LIBRARY_PATH=.` 修复；`LD_PRELOAD=./libgreet_preload.so` 抢占（99）；`greet_nosoname` 的 DT_NEEDED 为 `libgreet_nosoname.so`；`ifunc_demo` 在 0x3fd0 有 `R_X86_64_IRELATIVE`（addend 0x1178 = `resolve_version`），`current_version` 为 `STT_GNU_IFUNC`，真实输出 `ifunc_version=42`。

**M5 样本与校验（2026-12-25）**：`greet` 家族追加 1 个 ELF `greet_hardened`（`-g -O2 -D_FORTIFY_SOURCE=2 -fstack-protector-all -fPIE -pie -Wl,-z,relro,-z,now -Wl,-rpath,$ORIGIN`；真实引用 `__stack_chk_fail@GLIBC_2.4`（JUMP_SLOT GOT `0x3fc0`）与 `__printf_chk@GLIBC_2.3.4`（GOT `0x3fd0`），Build ID `e71b515ed1d8edda…`）；`runtime` 家族追加 6 个 ELF：`runtime_order`（`entry 0x1080`、`main 0x1239`；`.init_array` = `ctor_first 0x1169` / `ctor_second 0x1183` / `frame_dummy 0x1160` / `ctor_default 0x11d1`；`.fini_array` = `dtor_first 0x119d` / `dtor_second 0x11b7` / `__do_global_dtors_aux 0x1120` / `dtor_default 0x11eb`；真实输出 ctor 101 → 102 → default → main → atexit 2 → atexit 1 → dtor default → 102 → 101）、`libtls.so.1`（`PT_TLS vaddr 0x3d9c filesz 4 memsz 8 align 4`；`.tdata 34 12 00 00`；`tls_counter`/`tls_zero` GOT 索引对 `DTPMOD64/DTPOFF64` 在 `0x3fc0/0x3fc8`、`0x3fe8/0x3ff0`；JUMP_SLOT `__tls_get_addr@GLIBC_2.3` 在 `0x3fb8` → `.plt.sec` 桩 `0x1050`；`tls_read` 的 `call @ 0x1131` 为 `66 66 48 e8 1a ff ff ff`）、`runtime_tls`（`DT_NEEDED=libtls.so.1, libc.so.6, ld-linux-x86-64.so.2`、`RUNPATH=$ORIGIN`；`R_X86_64_TPOFF64` 槽 `tls_counter@0x3fe0`、`tls_zero@0x3ff0`；JUMP_SLOT `printf@0x3fa8`、`tls_read@0x3fb0`、`__tls_get_addr@0x3fb8`、`tls_bump@0x3fc0`；真实输出 `tls_read=4660` / `4668`）、`runtime_stripped`（`strip --strip-all`：`.symtab` 不存在、`.debug_*` 0 个、`.dynsym` 9 项保留、大小 14616 B）、`runtime_debuglink`（`strip --strip-debug` + `objcopy --add-gnu-debuglink=public/samples/runtime/runtime.debug`：`.symtab` 39 项、`.debug_*` 0 个、`.gnu_debuglink` 20 B = `runtime.debug\0\0\0` + 小端 CRC32 `e9 29 af 53`）、`runtime.debug`（`objcopy --only-keep-debug`：6696 B、`.symtab` 44 项、6 个 `.debug_*`、装入节变 NOBITS）。新源文件 3 个：`runtime_order.c`、`libtls.c`、`runtime_tls.c`。总数变为 6 家族 / 52 产物（46 ELF，含 1 个调试信息 ELF、1 个归档、5 个文本）/ 30 源文件 / 23 可运行输出 / 23 实验；manifest `phase: "M5"`，约 2.0 MB（2,045,481 B），SHA-256 `806cd77bc900324e88851d6954844ca77859c4ec518332e7e73ae41d50a949e1`，连续两次重建字节一致。`verify.mjs` 现执行 **778 项检查**：新增 7 个 ELF 的 readelf/facts 校验（`runtime.debug` 的 readelf stderr 会提示找不到 program interpreter 名称，但退出码 0、stdout 正常，manifest 只采集 stdout）、`runtime_stripped`/`runtime_debuglink`/`runtime_tls`/`runtime_order`/`greet_hardened` 的运行输出校验。`strip --strip-all`、`objcopy --only-keep-debug`、`objcopy --add-gnu-debuglink` 在容器内重建稳定（两次构建 SHA-256 一致）。未修改前端解析器即通过 46 个 ELF 的 golden 对照（`runtime.debug` 的 `.dynsym`/`.rela.*`/`.dynamic`/`.gnu.version*` 节头类型变为 NOBITS，解析器自然跳过，仅解析 `.symtab` 与 notes，与 readelf 输出一致）。


**M6 样本与校验（2026-12-25）**：M6 不新增样本，manifest 保持 M5 的 6 家族 / 52 产物（46 ELF，含 1 个调试信息 ELF、1 个归档、5 个文本）/ 30 源文件 / 23 可运行输出 / 23 实验，`phase: "M5"`，2,045,481 B，SHA-256 `806cd77bc900324e88851d6954844ca77859c4ec518332e7e73ae41d50a949e1` 不变；`verify.mjs` 仍为 **778 项检查**通过。第 10 章的 15 站时间线完全复用并再次核对已有真实产物：`hello.c`、`hello.o`、`hello_pie`（e_entry `0x1060`、`.plt.sec` `0x1050`、GOT `0x3fd0`、`frame_dummy` `0x1140`、`__do_global_dtors_aux` `0x1100`、`.symtab` 36 项、`.dynsym` 7 项、6 个 `.debug_*`）、`pipeline.i` / `pipeline_O0.s`、`tiny_flat` 与 `link_flat.ld`；自由探索仅复用解析器与第 7/9 章模型，并对 `runtime.debug` 等变体做 NOBITS 兼容验证。


### 5.2 构建与消费流程

```text
tools/samples/ (Dockerfile + docker.sh + build.sh/build.mjs + verify.mjs + smoke.sh + src/)
        │  Linux 容器内真实编译、运行、抓取 readelf/objdump/ar 输出
        ▼
public/samples/
  ├─ manifest.json                  # baseline + 6 samples + 34 artifacts + readelf/objdump/run/facts/linkWarnings/scenarios
  ├─ src/<sample>/…                 # 提交的源文件副本（供前端显示与反汇编行号引用）
  ├─ hello/ pipeline/ calc/ tiny/ greet/ runtime/   # 真实产物
        │  fetch（静态资源）
        ▼
浏览器：elf-core 解析真实字节（结构事实） + manifest 补充反汇编/源码映射/输出 + 章节模拟器生成步骤快照
```

- 源文件与构建脚本进入版本库；产物（二进制、文本与 manifest）一并提交，保证 macOS/Windows 上的前端开发不依赖本地 Linux 工具链；
- 构建可复现：固定镜像摘要、`SOURCE_DATE_EPOCH=1767225600`、`-ffile-prefix-map`、`ar rcsD` 与 `LC_ALL=C`；连续两次重建的文件哈希与 manifest SHA-256 相同；
- `verify.mjs` 在固定容器内重跑所有 `readelf`/`objdump`/`ar`/`nm` 上下文并逐字节比较，重跑 23 个可运行产物比较退出码与 stdout/stderr、重跑 3 个失败链接情景比较退出码/stderr/无输出残留、重跑 23 条动态链接实验（含退出码 / stdout / stderr）并重放 `LD_DEBUG=bindings` 过滤节选，校验工具链基线与全部 SHA-256；CI 再用 `git diff --exit-code -- public/samples` 确认跨环境重建一致；
- 前端 golden 测试（`src/core/elf/samples.golden.test.ts`）用浏览器端解析器读取 46 个真实 ELF，与 manifest 中由 `readelf` 解析得到的 header / program headers / section headers / symbols / relocations / dynamic / notes / versions 逐字段比对（48 个用例，覆盖全部 46 个真实 ELF；动态与版本表 facts 存在于对应文件）；
- 动态链接模型（`src/features/chapter07/dynModel.test.ts`）把 greet 族真实 ELF 的 `.plt`/`.plt.sec`/`.got`/`.got.plt` 字节、`.rela.plt`/`.rela.dyn`、RELRO 页与版本表逐项与文件字节对照；
- 运行时模型（`src/features/chapter08/runtimeModel.test.ts`）核对 `runtime`/`runtime_order` 的 `_start` 指令、GOT 槽、`.init_array`/`.fini_array` 的 `R_X86_64_RELATIVE` addend、`fs:` 指令字节、TLS 偏移与真实 stdout 顺序；安全模型（`src/features/chapter09/secModel.test.ts`）核对加固证据链、strip 差异、`.gnu_debuglink` 文件名/补齐/CRC32 与 ELF 家族字段；
- 静态 glibc 示例体积较大，用无 libc 的 `calc`/`tiny` 保持全部产物轻量（M5 manifest 约 2.0 MB，`public/samples` 整目录约 2.8 MB）；后续大样本按需懒加载（或 gzip/brotli 预压缩）。

---

## 6. 技术架构

### 6.1 技术栈

| 层 | 选择 | 原因 |
| --- | --- | --- |
| 构建 | Vite 5.4 + TypeScript（strict） | 当前机器 Node 18.20.3 可直接运行；生态成熟、构建快；后续可升级 Node/Vite |
| 框架 | React 18.3 + React Router 6 | 组件生态成熟；第 3–6 章路由级懒加载，首屏包与章节包分离 |
| 样式 | Tailwind CSS 3.4 + CSS 变量设计令牌 | 快速建立一致的主题、色义与响应式布局 |
| 动效 | Motion（framer-motion 11 系列） | 2D 过渡、布局动画、`prefers-reduced-motion` 支持 |
| 3D | Three.js 0.188（原生 API，按需懒加载） | 仅第 6 章“内存剧场”使用。未引入 @react-three/fiber / drei：场景较小且需精细控制按需渲染、DPR 与 WebGL 上下文复用；独立 chunk 138.9 KB gzip，只在点击 3D 时加载 |
| 状态 | Zustand（章节局部）+ URL 查询参数（可选深链） | 轻量；步骤、开关可分享、可测试 |
| 图标 | lucide-react | 轻量、风格统一 |
| 测试 | Vitest + Testing Library + Playwright | 解析器/模拟器单测、章节交互 E2E |
| 质量 | ESLint + Prettier + tsc --noEmit | 统一风格与类型检查 |

> 不引入后端服务；可作为纯静态站点部署。上传分析完全在浏览器本地完成。

### 6.2 目录结构（建议）

```text
elf_anim/
├─ docs/PLAN.md
├─ public/samples/…              # 真实 ELF 与构建清单
├─ src/
│  ├─ app/                       # 路由、布局、顶部生命周期条、章节导航
│  ├─ core/
│  │  ├─ elf/                    # 纯 TS 解析器：header/phdr/shdr/symbols/relocs/dynamic/notes
│  │  ├─ sim/                    # link / layout(脚本) / loader / paging / dynlink / runtime 模拟器
│  │  └─ format/                 # hex、枚举名、大端/小端、位域解码
│  ├─ chapters/                  # ch00 … ch10，每章自带步骤模型与面板
│  ├─ components/                # HexViewer、FileMap、Timeline、Inspector、SourceDrawer、Quiz…
│  ├─ three/                     # MemoryTheater 场景、实例化页块、总线动画、2D fallback
│  └─ styles/
├─ tools/samples/                # Dockerfile、build.sh、verify.mjs、源文件
└─ tests/                        # 解析器 golden、模拟器单测、E2E、无障碍检查
```

### 6.3 核心设计：状态快照 + 可回放时间线

每个章节的模拟器是**纯函数状态机**，不直接操作动画或 DOM：

```ts
type Step<S> = {
  id: string;
  title: string;
  caption: string;
  snapshot: S;           // 该步完整的可渲染状态
  highlight?: string[];  // 需要强调的字段/对象 id
  sources?: string[];    // readelf/objdump 命令或源码行引用
};

// 示例：链接/装载/PLT 模拟器输出 Step<S>[]，UI 只负责渲染 snapshot 与过渡
```

- UI 根据 `snapshot` 渲染，Motion/Three.js 只负责在相邻快照间做视觉过渡；
- 播放 = 推进步骤索引；单步/后退/跳转/深链（如 `#/ch06?step=6&pie=0&aslr=1`）都只是改索引；
- 解析器和模拟器与 React/Three.js 解耦，便于单元测试和未来抽取为独立包；
- 3D 场景中**数值和关系永远来自 snapshot**，Three.js 只负责空间布局与流动感，避免“动画好看但讲错”。

### 6.4 解析器范围（`src/core/elf`）

- 支持：ELF64、小端、x86-64 范围内的 ELF 头、程序头、节头、符号表（`.symtab`/`.dynsym`、`SHT_SYMTAB_SHNDX`）、字符串表、重定位表（`RELA` 为主，识别 `REL` 并提示）、动态段、note（GNU Build ID、GNU property、ABI tag）、GNU hash/版本表（读取与展示）；
- 扩展编号处理：`e_shnum == 0` 时读取 section 0 的 `sh_size`；`e_shstrndx == SHN_XINDEX` 时读取 section 0 的 `sh_link`；`e_phnum == PN_XNUM` 的处理；
- 64 位字段在核心层用 `BigInt`/安全转换，避免 JS `Number` 精度问题；所有偏移与长度做边界检查，解析失败返回结构化错误而不是抛异常到 UI；
- 对 ELF32、大端、其他架构：识别魔数与类别，返回“暂不支持深入解析”的说明（后续可扩展）；
- **不负责反汇编**：反汇编与源码行映射来自固定工具链生成并校验的 JSON；
- **不解释链接控制脚本**：第 5 章的 `sim/layout` 只支持教学脚本子集；预置脚本变体由容器内真实 GNU ld 构建，沙盘结果与真实 `readelf -S -l` / `ld -Map` 对照。

### 6.5 Three.js 使用策略

- **只在必要处使用**：第 6 章“内存剧场”是唯一 3D 场景，但 2D SVG 是默认视图；其余章节全部是 HTML/SVG。第 8 章若需要 CPU/调用栈可视化再评估复用（2D 更清晰则不做 3D）。
- **2.5D 轻透视**而非自由漫游：四列（文件段 → VMA → 页表/TLB → 物理帧与 CPU）沿 X 轴排开；中文标签用 DOM 叠加层通过相机投影定位，保证清晰；每个快照只建 ~20 个 box，总线数据包是单个发光球（仅 `trace` 存在时）。
- **按需渲染与上下文复用**：WebGLRenderer 只在组件挂载时创建一次（切步骤只替换轻量 mesh，不泄漏上下文）；DPR 上限 1.5；停止播放后只渲染一帧，仅播放中才以 `requestAnimationFrame` 驱动数据包；标签页隐藏时取消 rAF；ResizeObserver 更新尺寸；监听 `webglcontextlost` 立即切回 2D。
- **降级路径**：2D SVG 是默认视图；无 WebGL、`prefers-reduced-motion`、窄屏或 3D chunk 加载/运行失败时保持或自动切回 2D。2D 与 3D 共用同一份 `LoaderSnapshot`，地址与数值完全一致；reduced-motion 下禁用自动播放与 3D 按钮。
- **懒加载**：`three` 只被 `MemoryTheater3D.tsx` 引用，而该组件通过 `React.lazy(() => import('./MemoryTheater3D'))` 在用户点击“3D 内存剧场”后才加载；第 3–6 章页面本身也做路由级懒加载，首屏 JS 从 193.7 KB gzip 降到 159.6 KB gzip。

### 6.6 性能与无障碍预算

- 首屏路由 JS（gzip，不含懒加载 Three 块）目标 ≤ 200 KB；
- 示例资源按章节懒加载；>1 MB 的上传文件在 Web Worker 解析，主线程无 >50 ms 长任务；
- 桌面中端设备 3D 目标 60fps（最低 30fps 可接受），否则提示切换 2D；
- 键盘可完成全部核心操作；焦点可见；语义化标题与表格；SVG/3D 场景提供文字摘要；
- 颜色对比度 ≥ 4.5:1（正文），颜色不作为唯一信息通道。

### 6.7 测试与内容校验

- **解析器**：以真实 ELF 为夹具，与 `readelf` 关键字段逐项对比（golden JSON）；覆盖截断文件、非法偏移、超大计数、空节表、无节头（stripped）、扩展编号等；对核心解析函数做随机畸形输入测试；
- **模拟器**：装载不变量（段范围、权限、`p_filesz ≤ p_memsz`、零填充、对齐同余、ASLR 自洽）；重定位公式；链接脚本沙盘与真实 `readelf -S -l` 对比；`SONAME/NEEDED` 链与版本匹配；PLT/GOT 状态；TLS/退出顺序；
- **视角一致性**：同一对象（符号、重定位、段、页）在 section/segment/dynamic/运行时视图中的 id 映射有一致性测试，跨视图高亮不得指向不同目标；
- **端到端**：每章至少一个主流程 + 一个对比开关 + 键盘/减少动效流程；上传解析 happy path 与错误路径；
- **内容核查清单**：每个数字可追溯到二进制或命令输出；每个简化步骤有 `教学模拟`/`参考实现` 标记；示例版本变更时重新跑校验并更新截图/文案；
- **CI**：lint、类型检查、单测、构建、示例重建校验；发布前 Playwright 与 Lighthouse 检查。

---

## 7. 路线图与工作量评估

> 估算按“一名熟悉前端与系统编程的开发者、内容脚本已就绪”计；AI 辅助可缩短编码周期，但内容审校、交互打磨和真实产物验证仍需保留。

| 里程碑 | 范围 | 主要交付 | 退出标准 | 估算 |
| --- | --- | --- | --- | --- |
| **M0 工程底座（已完成）** | 脚手架、设计令牌、布局壳、工具链、示例构建管线、解析器骨架与测试框架 | 可运行的导航壳站点；Colima + Ubuntu 24.04 容器（已验证）；6 个示例家族 / 26 个产物 / 首版 `manifest.json`；`verify.mjs` + golden tests；CI 工作流 | `lint/typecheck/test/build` 通过（42 个测试）；`verify.mjs` 310 项检查通过；连续重建字节一致 | 2–3 人日 |
| **M1 文件视角（MVP v0.1，已完成）** | `elf-core` 完整只读解析；序章、第 1–2 章；HexViewer、FileMap、Symbol/Reloc 面板、视角透镜 | 可打开 21 个真实 ELF（含 `hello` / `calc/main.o` / `libgreet.so.1`），从字节读到节、段、符号、重定位、动态项、notes、GNU 版本表；首页实时预览与本地学习进度 | 与 `readelf` 逐字段一致（23 个 golden 用例）；跨视角联动与键盘测试通过；64 个测试、`lint/typecheck/build` 通过；桌面/移动端截图抽查；减少动效由 CSS + `useReducedMotion` 处理 | 5–7 人日 |
| **M2 生成、静态链接与链接脚本（已完成）** | 第 3–5 章；编译流水线查看器；教学链接器与情景；链接脚本布局沙盘与真实 `tiny` 脚本变体 | 真实 `.i/.s/.o` 四栏流水线（-O0/-O2、行号/指令/重定位映射）；`calc` 归档顺序 / `--whole-archive` / 强-弱-重复强符号情景；8 条重定位补丁公式与真实 `calc` 字节核对；布局沙盘 5 个预设 + 开关，与 `tiny_default/flat/lma/merge` 的 readelf facts 逐字段一致；链接控制脚本 vs 版本脚本对照 | 34 个产物 / 29 个 ELF / 3 个失败链接情景，`verify.mjs` 440 项通过且连续重建一致；教学布局与重定位公式经真实 `calc` 字节与 map 验证（8/8 真实字节、教学 6/8 且其余差 0x10 可解释）；沙盘与 4 个真实 `tiny_*` 的 `readelf -S -l` 逐字段一致（53/53、37/37、45/45、29/29），overflow 与真实 ld 112 B 一致；99 个测试、`lint/typecheck/build` 通过 | 10–14 人日 |
| **M3 装载与内存剧场（已完成）** | 第 6 章；loader/paging 模拟；Three.js 场景与 2D 降级 | `loaderModel` 装载时间线（execve 校验 → load_bias → 逐 LOAD 映射 → PT_INTERP → 初始栈/auxv → 寄存器/解释器交接 → 首次取指缺页 → 4 级页表建立 → TLB 回填 → 同页 TLB 命中）；`PageTableLab` 支持 TLB 命中/未命中、按需缺页（P=0）、权限保护错误（P=1）、段错误；2D SVG（默认）与懒加载 Three.js 3D 内存剧场共用 `LoaderSnapshot`；程序头表、section ↔ segment ↔ mapping 透镜、PIE/no-PIE/ASLR 四情景对比与 auxv 表 | 5 个真实 ELF 的映射/页表/ASLR 不变量单测通过（`loaderModel.test.ts` 10 个用例，含入口指令字节对真实文件校验）；第 6 章交互测试 5 个；2D 为默认视图，3D chunk 独立懒加载（138.9 KB gzip）、渲染器只创建一次，DPR≤1.5，仅播放时 rAF；headless Firefox 实测 3D canvas 与 26 个投影标签、播放推进、2D↔3D 互切、reduced-motion 降级；首屏 JS 159.6 KB gzip（≤ 200 KB 预算），总测试 114 个通过 | 7–10 人日 |
| **M4 动态链接与 SONAME（已完成）** | 第 7 章；PLT/GOT 模拟；SONAME 依赖链、库搜索路径、符号版本、RELRO 对比 | `dynModel` 解析真实 `.plt`/`.plt.sec`/`.got`/`.got.plt`/`.rela.plt`/`.rela.dyn`/动态段与版本表；`PltWorkbench` 电话交换台时间线（lazy 首次调用 11 步 / 第二次 6 步，NOW 7 步，no-RELRO 10 步）；SONAME 档案链 4 情景；23 条真实 ld.so 实验的搜索路径矩阵与双列顺序阶梯；VERNEED/VERDEF 匹配实验；dlopen/LD_DEBUG/IFUNC 扩展卡片 | 15 个真实 ELF 的 PLT/GOT/重定位/RELRO/版本事实由 `dynModel.test.ts` 17 个用例逐字节验证；23 条实验与真实输出一致（含 `version \`GREET_1.0' not found` 等）；`Chapter07Page.test.tsx` 7 个用例；`verify.mjs` 677 项通过、23 条实验复现、连续重建一致；1440px 与 500px 截图无页面级横向溢出；首屏 JS 159.8 KB gzip，第 7 章 chunk 30.7 KB gzip，总测试 148 个通过 | 6–9 人日 |
| **M5 运行时与安全（已完成）** | 第 8–9 章；运行时时间线、TLS、加固仪表盘、strip 实验、家族图鉴 | `runtimeModel` 解析 `_start`/GOT/数组/TLS/GD 重定位；`RuntimeRelay` 时间线（`runtime` 18 步 / `runtime_order` 21 步）；`TlsLab` 双线程副本 + IE/GD 真实证据；vDSO/syscall 卡片与小测；`HardeningDashboard` 9 产物 × 8 检查 + 证据链；`StripLab` 四个 `runtime` 变体与 `.gnu_debuglink` CRC32；`ElfFamilyGallery` 9 个真实 ELF + 归档 + 3 张扩展阅读；安全工具提醒 | `runtimeModel.test.ts` 8 个用例核对真实字节/偏移/输出顺序；`secModel.test.ts` 8 个用例核对徽章状态、证据、strip 与 CRC32、家族字段；`Chapter08Page.test.tsx` 5 个、`Chapter09Page.test.tsx` 4 个交互用例；`verify.mjs` 778 项通过、23 个可运行输出、连续重建一致；1440px 与 500px 截图无页面溢出；首屏 JS 160.2 KB gzip，第 8/9 章 chunk 22.3 / 18.0 KB gzip，总测试 180 个通过 | 6–8 人日 |
| **M6 综合与发布（已完成，v1.0 正式版）** | 第 10 章；本地上传解析；挑战/进度；性能/无障碍收尾；部署与文档 | `capstoneModel` 15 站总时间线 + `LifeTimeline` 三联面板 / 6 视角透镜；`uploadModel` + `workerClient` + `elfParse.worker`（本地解析、≤64 MB、>1 MB 用 Worker、ELF32/大端/其它架构友好提示）+ `FreeExplorer` 五透镜；`challengeModel`（13 选择题 + 2 操作任务，localStorage 进度，答错回跳章节/时间线）；`CheatSheet`（6 组命令 + 8 条规范链接）；静态部署说明 | `lint/typecheck/test`（30 文件 / 207 测试）与 `build` 通过；`verify.mjs` 778 项通过、manifest 哈希不变；Headless Firefox 1440/500 无页面级横向溢出；真实 1.01 MiB 上传经 Web Worker 解析（开发服务 83 ms / 生产预览 106 ms）且无网络上传；DOM 审计无未命名控件 / 无重复 id；键盘、减少动效、错误恢复与挑战持久化测试通过；无 P0 缺陷（发布环境无 Chrome，未生成 Lighthouse 分数） | 5–7 人日 |

**合计**：约 **41–58 人日**；加上内容审校和缓冲，按 **45–65 人日**排期。

**三个可评审节点**

1. **MVP v0.1（M0+M1）**：文件视角与视角透镜闭环，验证解析器、数据管线和视觉语言；
2. **核心体验闭环 v0.5（M0–M4）**：从源码、链接与布局，到装载、动态链接与 SONAME 的主线可完整演示；
3. **完整版 v1.0（M0–M6）**：运行时、安全、综合实验室与自由探索全部就位。

**建议启动方式**：先批准并完成 **M0 → M1**，产出第一个可点击评审版本；每个里程碑结束做一次演示和复盘再进入下一阶段。若更想尽早看到“内存剧场”，可在 M1 完成后把 M3 提前做垂直切片，但需先确认解析器与装载状态模型稳定；第 5 章链接脚本的预置变体可与 M3 并行准备。

**当前进展（2026-12-25，M6 完成 · v1.0 正式版）**

- **M0 基线**：Colima v0.10.3（`vz`）+ Ubuntu 24.04.5 容器；GCC 13.3.0 / GNU ld 2.42 / glibc 2.39；首次 git 提交 `9e9ff10` 归档 M0 成果；M1 提交 `27bcab4` 归档文件视角。
- **解析器（`src/core/elf`）**：ELF 头、程序头 / 节头（含扩展编号）、字符串表、`.symtab/.dynsym`、`SHT_SYMTAB_SHNDX`、`RELA/REL`、`.dynamic`、notes、GNU 版本表与统一入口 `parseElf()`；所有错误都转为结构化 `ElfResult`，截断/非法输入不抛异常。48 个 golden 用例将全部 46 个真实 ELF 的已解析字段与 GNU readelf 输出逐项对照。
- **M1（序章、第 1–2 章）**：10 站旅程地图（M6 最终形态）/ 五读者视角矩阵 / 本地进度；第 1 章 ELF 头字节显微镜（真实 `hello_pie`/`hello_nopie`/`hello.o`、字段同步、方向键、小端演示、两道挑战、`e_entry` 定位、readelf 对照）；第 2 章文件地图（全部 46 个真实 ELF、缩放/筛选/空隙/PT_LOAD 叠层、四视角透镜联动、`.bss` 教学滑杆、符号 `st_name` 字节追踪、UND 重定位追踪、重定位表拆解）。
- **M2 样本与验证**：`calc` 追加弱/强/重复强符号对象与 `calc_weak`/`calc_strong`/`calc_whole` 可执行文件，以及 `scenarios.bad_order` / `duplicate_strong` 真实 ld 诊断；`tiny` 追加 `tiny_merge`（RWX 合并 + `linkWarnings`）与 `scenarios.overflow`（真实 112 B 溢出），`link_lma.ld` 改为独立 `bss` PHDR（4 LOAD，VMA 0x410000 / LMA 0x401010 / bss LMA 0x401018）。最终 6 家族 / 34 产物 / 29 ELF / 20 源文件 / 14 可运行输出 / 3 失败情景；`verify.mjs` 440 项检查通过；manifest 约 1.0 MB，SHA-256 `8f48bc29…`，连续重建一致。
- **第 3 章（CH 03）**：`pipelineModel` 解析真实 `pipeline.i` 的 linemarkers 与逻辑行、`.s` 的 `.loc`/段/指令、objdump 的地址/字节/行号/重定位；四栏（C → `.i` → `.s` → `.o`）联动：点击 C 行高亮三栏对应行/指令，点击 `.s` 指令同步 `.o` 字节与重定位详情；`-O0`/`-O2` 切换（内联上下文、`.text.startup`、PLT32 调用消失）；宏展开 diff（`SCALE/BONUS → 3/5`）；可展开 `.debug_*`/`.cfi` 与原始 linemarkers；明确“真实产物回放，不在浏览器里编译 C”。
- **第 4 章（CH 04）**：`linkerModel` 教学模拟器：`simulateArchiveLink` 覆盖正确顺序（抽取 `mul.o`、跳过 `log.o`，与 `calc.map` 一致）、`-lcalc` 超前（未解析 `calc_mul`，与真实 ld 报错一致）、`--whole-archive`（`mul.o + log.o`，与 `calc_whole` 符号一致）；`simulateSymbolResolution` 覆盖仅弱定义（`calc_weak` WEAK / exit 11）、强覆盖弱（`calc_strong` GLOBAL / exit 22）、两个强定义冲突（真实 multiple definition）；`computeTeachingLayout` / `computeTeachingPatches` 生成 8 条补丁（start.o 1 + main.o 7）；`verifyPatchesAgainstReal` 用 `calc.map` 的真实输入节地址、真实符号与 `calc` 文件字节核对：8/8 公式计算与真实字节一致；教学布局 6/8 字节与真实一致，其余 2 条仅因教学 `.data` 基址 0x403000 vs 真实 0x403010 相差 0x10。页面含补丁字节“应用 / 全部应用 / 重置”交互与真实 `calc.map` / 符号 / 反汇编对照。
- **第 5 章（CH 05）**：`sandboxModel` 支持默认脚本与自定义 `MEMORY/SECTIONS/PHDRS/AT>` 教学子集：`default`、`flat`、`lma`、`merge`、`overflow` 五个预设与“按页分离 / 显式 PHDRS / AT> / ROM 容量”开关；与真实 `tiny_default`（53/53）、`tiny_flat`（37/37）、`tiny_lma`（45/45）、`tiny_merge`（29/29）的 `readelf -S -l` facts 逐字段一致（含 Section-to-Segment 映射测试），overflow 预测 112 B / `.text` 与真实 ld stderr 一致；`link_merge` 的 RWX 警告与真实 `linkWarnings` 对照；区域布局可视化、节/段表、逐字段对照明细、readelf 原文、真实脚本文件；独立对照卡片区分链接控制脚本（`-Wl,-T`，`tiny` 的 `.ld`）与版本脚本（`--version-script=greet.map`，`GREET_1.0`），并展示真实 `greet.map`。
- **集成与质量（M2 时点）**：路由/首页/侧栏/序章已接入第 3–5 章与 `M2 · 生成与链接` 标记，首页实时显示 29 个真实 ELF；`lint` / `typecheck` 通过；17 个测试文件共 99 个测试通过（golden、视角映射、序章/第 1–5 章交互、`pipelineModel`/`linkerModel`/`sandboxModel` 单测）；`npm run build` 通过，生产 JS 约 194 KB gzip、CSS 约 8.4 KB gzip；桌面 1440px 与移动 390px 截图抽查无页面级横向溢出。减少动效由全局 CSS 媒体查询与 Framer Motion `useReducedMotion` 处理。
- **CI**：`.github/workflows/ci.yml` 保持不变：`frontend`（Node 20：lint、typecheck、test、build）与 `samples`（Docker 构建 Ubuntu 24.04 镜像 → 重建样本 → `verify.mjs` → `git diff --exit-code -- public/samples`）。
- **M3 装载与内存剧场（第 6 章）**：
  - `src/features/chapter06/loaderModel.ts`（纯函数，与 React/Three.js 解耦）：对真实 ELF 计算 load_bias（ET_EXEC 恒 0；ET_DYN 在 ASLR 开时取按页对齐的教学随机基址，ASLR 关时取固定教学基址）、解释器 AT_BASE（仅动态样本；示意大小 0x30000 / 入口偏移 0x2a000 均标注教学模拟）、栈顶/vDSO、逐 PT_LOAD 的页对齐 VMA（文件页、零填充页、末页尾部零填充、`p_vaddr ≡ p_offset (mod p_align)` 检查、PF 权限与 RWX 警告）、初始 2 页栈与 16 字节对齐的 argc/argv/envp/auxv 布局（AT_PHDR 优先取 PT_PHDR，其次取覆盖程序头表的 LOAD，`tiny_flat` 无映射则教学记 0；AT_ENTRY / AT_PHENT / AT_PHNUM / AT_PAGESZ 等逐项标注 `真实 ELF` / `参考实现` / `教学模拟`）。
  - 时间线 `buildLoaderTimeline`：validate → bias → 逐 LOAD 映射（真实 p_offset/vaddr/filesz/memsz/flags）→ PT_INTERP（仅动态）→ stack → registers（动态样本先到示意解释器入口，再 `handoff` 到主程序 e_entry；静态直接到 e_entry，rdx=0）→ fetch-fault（TLB 空、走查缺在 PML4，`#PF` P=0）→ walk（补 3 个页表页 + 分配帧 + PTE = Present/User/可写/NX，走查 4 级全部命中）→ tlb-fill（重试走查命中后写 TLB）→ tlb-hit（同页下一条真实指令，TLB 命中不访问页表）。`tiny_flat` 11 步、`hello_pie` 14 步、`tiny_merge` 9 步。
  - `walkPageTable` / `accessPage`：x86-64 4 级页表（PML4 47:39 / PDPT 38:30 / PD 29:21 / PT 20:12 / offset 11:0；每级 512 项 × 8 B），结果可重组出原 VA 与物理地址；TLB 为 8 项统一缓存（教学简化，满则淘汰最旧）；`PageTableLab` 从时间线末帧继续，目标页为入口代码页 / 只读数据页 / 数据与 `.bss` 页 / 初始栈页，访问类型为取指/读/写，覆盖：TLB 命中、TLB 未命中但 PTE 已存在（如栈页）、缺页（P=0，补齐页表页或复用已有页表页 + 分配帧 + 重试）、保护错误（P=1，写只读页 / 对 NX 页取指，TLB 命中时同样检查权限）、无 VMA 的 SIGSEGV；并在结果中显示 4 级走查、TLB 表与物理帧表。
  - 2D 与 3D 剧场：`MemoryTheater2D.tsx` 是默认视图（SVG 四列：真实 ELF 文件段 → 已映射 VMA → CR3/4 级页表与 TLB → 物理帧与 CPU 寄存器；点击 VMA 与表格/透镜联动；窄屏在框内横向滑动）；`MemoryTheater3D.tsx` 仅在用户点击“3D 内存剧场”后由 `React.lazy` 懒加载 `three@0.188.0`（独立 chunk 547.8 KB raw / 138.9 KB gzip）。渲染器/相机/共享几何体只创建一次，切步骤只替换 content group 的轻量 mesh；DPR 上限 1.5；仅播放时间线时用 rAF 驱动总线数据包，暂停后按需渲染；标签用 DOM 叠加层按相机投影定位；`webglcontextlost`、初始化失败、reduced-motion 或无 WebGL 时切回/保持 2D；headless Firefox 验证 3D 可运行、切步骤复用同一 canvas、播放推进到步骤 13、2D↔3D 互切后 canvas 被正确移除。
  - 页面其余模块：`/proc/<pid>/maps` 风格渐进 VMA 表（随步骤逐行出现，点击联动透镜/剧场）；寄存器与快照卡（rip/rsp/rdx/cr3/缺页次数/TLB/物理帧）；真实程序头表（13/6/5/4/2 个 p_type、运行时范围与内核/ld.so 用途）；视角透镜（PT_LOAD 真实字段 + SHF_ALLOC 节 `sh_addr + load_bias = 运行时 VA` + 页 + NOBITS 说明；非 SHF_ALLOC 节标为不进入内存）；PIE vs no-PIE 四情景对比（hello_nopie + ASLR 开 / hello_pie + 当前种子 / 下一随机种子 / ASLR 关，实时重算 load_bias、e_entry、AT_BASE、栈顶、vDSO）；auxv 表与初始栈帧视图。
  - 路由与拆分：`ch/06` 接入，`readyChapterIds` 扩为 `00–06`，侧栏 `M3 · 装载与内存剧场`、页脚 v0.8；`App.tsx` 将第 3–6 章改为路由级 `React.lazy`，`vite.config.ts` 将 chunk 警告阈值调到 600 KB（唯一 >500 KB 的是按需 3D chunk）。构建产物：首屏 `index` 492.5 KB raw / **159.6 KB gzip**（≤200 KB 预算，低于 M2 的 193.7 KB）、`Chapter06Page` 108.3 KB raw / 35.7 KB gzip、Three 3D chunk 547.8 KB raw / 138.9 KB gzip、CSS 45.1 KB raw / 9.0 KB gzip。
  - 测试与质量：新增 `loaderModel.test.ts`（10 个用例：5 个真实 ELF 映射不变量与入口字节/PT_INTERP 核对、tiny_flat/tiny_merge/hello_pie/hello_nopie 具体事实、节→段→运行时地址联动、ASLR/PIE/auxv/栈布局、页表走查重组、静态与动态时间线不变量、缺页/保护/TLB/容量淘汰）与 `Chapter06Page.test.tsx`（5 个用例：默认 tiny_flat 时间线 + 键盘 + 2D 降级、hello_pie/hello_nopie/ASLR/种子联动、透镜 + 程序头 + PIE 对比 + auxv、页表 TLB 实验室全流程、reduced-motion 降级）；`App.test.tsx` 规划章节测试改用 `/ch/07`，`chapters.test.ts` 更新到 M3。`lint` / `typecheck` 通过；19 个测试文件共 **114 个测试**通过；`npm run build` 通过（无 chunk 警告）。1440px 与 500px 截图抽查无页面级横向溢出。
- **M4 动态链接与 SONAME 链（第 7 章）**：新增 `dynModel.ts`（PLT/GOT/RELRO/版本/实验模型）、`PltWorkbench` 电话交换台、`SonamePanel`、`SearchLab`、`VersionLab`、`ExtensionCards`；greet 家族追加 10 个 ELF + 1 个文本产物与 23 条真实 `experiments`，`verify.mjs` 677 项通过（连续重建 manifest SHA-256 `b389484d…`）；第 7 章路由级懒加载，总测试 148 个通过（详见 5.1 与第 9 节）。
- **M5 运行时与安全（第 8–9 章）**：新增 `chapter08/runtimeModel.ts`、`RuntimeRelay`、`TlsLab`、`VdsoCard`/`RuntimeQuiz` 与 `chapter09/secModel.ts`、`HardeningDashboard`、`StripLab`、`ElfFamilyGallery`、`SafetyCards`；新增 7 个真实 ELF（`greet_hardened`、`runtime_order`、`libtls.so.1`、`runtime_tls`、`runtime_stripped`、`runtime_debuglink`、`runtime.debug`）与 3 个源文件，`verify.mjs` 778 项通过（连续重建 manifest SHA-256 `806cd77b…`）；第 8/9 章路由级懒加载（chunk 22.31 / 17.96 KB gzip），总测试 180 个通过（详见 5.1 与第 9 节）。
- **M6 综合实验室与发布（第 10 章，v1.0）**：新增 `chapter10/capstoneModel.ts`、`LifeTimeline.tsx`、`uploadModel.ts`、`elfParse.worker.ts`、`workerClient.ts`、`FreeExplorer.tsx`、`challengeModel.ts`、`ChallengeMode.tsx`、`cheatData.ts`、`CheatSheet.tsx`、`navigation.ts` 与 `Chapter10Page.tsx`；没有新增或修改任何样本（manifest 不变）；第 10 章路由级懒加载（chunk 约 54.0 KB gzip，Worker 47.6 KB raw）；总测试 207 个通过；Headless Firefox 1440/500 实测通过；静态部署说明与 v1.0 文档定稿（详见第 9 节）。
- **序章示例工程与规范下载（2026-12-25）**：新增 `src/data/downloads.ts`（`SAMPLE_PACKAGE` / `SPEC_DOWNLOADS` 元数据与固定目录树）与 `src/data/downloads.test.ts`；序章新增“示例工程目录、下载包与 ELF 规范附件”区块：提供 `elf-anim-samples.zip`（84 个文件 = 30 源文件 + 52 真实产物 + `manifest.json` + `README.md`，`tools/samples/package.py` 确定性生成，352,034 B，SHA-256 `982098df…`）与三份官方规范 PDF/快照（gABI 4.1、x86-64 psABI master 快照、TIS ELF 1.2，位于 `public/downloads/specs/` 并附来源与哈希）；固定示例工程目录为 `elf-anim-samples/`（与站内 `/samples/` 同构），站内源码/产物路径统一为 `src/<family>/...` 与 `<family>/...`；修正序章第 1–2 站将第 3 章样本写成 `hello.c` 的错配，明确第 3 章为独立样本 `src/pipeline/pipeline.c`、第 10 章主源码为 `src/hello/hello.c`，并同步第 1/3/4/5/6/7/8/9/10 章的路径展示与速查命令为示例工程根目录相对路径。`npm run samples:package` 已加入 `package.json`；新增下载附件测试后测试为 30 文件 / 207 个。
- **序章路线图留白与路段徽章调整（2026-12-25，v1.0 review）**：One journey 的 Phase I–IV 路段编号徽章由 10% 透明背景改为不透明实色填充（青 / 绿 / 琥珀 / 紫 + 深色文字）；加大路线图留白与节奏：面板内边距、路线图顶部间距、列间距 24px、行间距 40px、路段节点放大到 32px、站点之间增加间距、正文调整为 12px 与更松行高，并精简四段说明避免孤字换行。`lint / typecheck / test`（30 文件 / 207 个测试）与 `build` 通过；Headless Firefox 验证 1440 / 1280 / 768 / 500 宽度无横向溢出且徽章背景为实色不透明。
- **CH01 小端演示定高与精简桥接区（2026-12-25，v1.0 review）**：`LittleEndianDemo` 为权重徽章预留固定 26px 槽位（`mt-1.5 flex h-[26px]`，徽章 `py-0.5 leading-4`），说明区改为固定高度（<640px `h-[66px]`、≥640px `sm:h-[52px]`，`overflow-y-auto`）；实测 1440 / 1024 / 768 / 700 / 640 / 600 / 560 / 500px 下 1. 原始字节 / 2. 拆开权重 / 3. 合成结果 的 demo、卡片行与说明区高度完全一致（1440px：demo 316px、row 105px、explanation 52px、section 459px；500px：demo 462px、row 209px、explanation 66px、section 660px），无文本溢出。`HeaderToTables` 删除“规范原文：两种并行视图”整块（4 段英文引文、中文解读与 PDF 链接），保留标题右侧 `System V gABI 4.1 · Ch.4 / Ch.5` 参考位置、两张视图卡与跳转 CTA。测试更新：断言权重槽位与说明区固定高度类、确认桥接区不再渲染规范原文而保留章节引用；`lint / typecheck / test`（30 文件 / 209 个测试）与 `build` 通过，首屏约 165.6 KB gzip。
- **第 1 章末尾承上启下：从 ELF 头引出程序头表与节头表（2026-12-25，v1.0 review）**：新增 `HeaderToTables.tsx`（CH01 “05 · From header to tables / 头部之后：为什么还需要程序头表和节头表？”），放在 readelf 对照之后：左右两张视图卡对照 Linking View（节头表：给链接器 / 调试器，列出真实 `e_shoff / e_shentsize × e_shnum / e_shstrndx`）与 Execution View（程序头表：给内核 / 动态链接器，列出真实 `e_phoff / e_phentsize × e_phnum`；ET_REL 样本如 hello.o 显示 `0 B × 0 = 0 B` 与“没有程序头表”说明），各自说明后续章节落在第 2 / 4 / 5 / 9 章与第 2 / 6 / 7 章。下方规范原文区引用 System V gABI 4.1 Chapter 4 Object Files 的“parallel views / program header table … process image / section header table … file’s sections / only the ELF header has a fixed position”四段原文与中文解读，并链接序章提供的 gABI 4.1 PDF 下载；底部总结句 + “继续第 2 章：节、段与符号” CTA 携带当前样本 `artifact` 参数跳转。测试新增 `ends with spec quotes and a bridge…` 覆盖 hello_pie 真实数值、四段规范引文、PDF 链接、CTA 与 hello.o 无程序头表分支；`lint / typecheck / test`（30 文件 / 209 个测试）与 `build` 通过，首屏约 166.6 KB gzip；Headless Firefox 验证 1440 / 1280 / 768 / 500 宽度无溢出，CTA 携带当前样本跳转到第 2 章（`#/ch/02?artifact=hello%2Fhello_pie`）。
- **第 1 章解码面板固定高度与字段用途说明（2026-12-25，v1.0 review）**：`HeaderField` 新增 `purpose`（有什么用）与 `when`（什么时候用）字段，覆盖全部 20 个 ELF 头字段；右侧解码面板改为固定高度 708px（`bits-decode-panel`），内部分为固定高度 176px 的原始字节/二进制位区与 `flex-1` 分析区，切换字段时页面高度不再抖动。分析区去掉“按小端解码 / 反过来的字节序”等大小端对比，只保留原始区右上角一行小字字节序提示；解码结果下方显示取值说明，再以“有什么用 / 什么时候用”两张说明卡讲清字段职责与读取时机；e_entry 的入口定位由三张卡片压缩为紧凑摘要行（PT_LOAD 权限、vaddr、所在节、文件偏移 + 第 2 章追踪链接），地图字段块同步增高到 72px 以平衡左右高度。Headless Firefox 遍历全部 20 个字段验证：1440 / 1360 / 1280 / 500px 下小节高度分别恒为 904 / 904 / 1644 / 2298px，分析区与原始字节区均无内部滚动、无页面横向溢出。测试更新为断言“有什么用 / 什么时候用”、不再出现“反过来的字节序”、并校验固定高度容器与 e_entry 摘要。`lint / typecheck / test`（30 文件 / 208 个测试）与 `build` 通过，首屏约 163.7 KB gzip。
- **侧栏折叠与 CH01 小屏排布 / 移除挑战（2026-12-25，v1.0 review）**：左侧课程导航新增折叠按钮（`PanelLeftClose` / `PanelLeftOpen`，带 `aria-expanded`、`aria-controls`），展开 276px / 折叠 72px 窄栏；折叠后仅显示 00–10 编号徽章，并以 `title` 与 `aria-label` 提供完整章节名，页脚只保留图标与读屏文案，主内容区随侧栏宽度自适应。CH01 `Header layout & decode` 排布图支持响应式：≥768px 使用 CSS 变量（`--field-start` / `--field-span`）在 8 列网格中按真实偏移与字节数定位字段块；<768px 改为按 8 字节偏移分组的 2 列（≥640px 为 3 列）紧凑块列表，每块标注字节数、紧凑值与偏移，去掉 `overflow-x-auto` / `min-w-[580px]` 横向滚动；排布图脚注与小节徽章按断点切换说明。移除 CH01 “Check yourself / 两道小挑战”区块与 `HeaderChallenge.tsx`，`HeaderHexViewer` 的 `onActivateOffset` 简化为 `onActivateField`，Little-endian 改为 03 全宽展示，Readelf 对照改为 04。测试新增侧栏折叠/展开用例并更新 CH01 用例（移除挑战用例、断言块跨度与挑战区块不存在）；`lint / typecheck / test`（30 文件 / 208 个测试）与 `build` 通过，首屏约 162.1 KB gzip；Headless Firefox 验证 1440 / 1360 / 1280 / 1024 / 768 / 640 / 500 宽度下 Header layout & decode 无横向滚动（≤640px 自动为 2 / 3 列分组块），侧栏折叠为 72px 后主内容自适应展开。
- **第 1 章字段排布与解码面板重排（2026-12-25，v1.0 review）**：将原“02 · Field cards”卡片网格与“03 · Bits & decode”独立面板合并为“02 · Header layout & decode”同屏工作区。左侧 `HeaderFieldLayoutMap` 用 8 列 × 8 行（ELF64 头部 64 字节；ELF32 自动降为 52 字节并在末行留“头部结束”占位）网格展示内存排布：每列 = 1 字节、一行 8 字节，字段块通过 `grid-column: start / span size` 按真实偏移与字节数精确对齐（如 `e_ident[EI_MAG0..3]` 占 4 列、`e_class` 等单字节字段各占 1 列、`e_entry` / `e_phoff` / `e_shoff` 各占一整行 8 列），块内显示短名、紧凑值与偏移/字节数；点击/hover/键盘聚焦与十六进制字节显微镜、`e_entry` 定位提示同步。右侧 `HeaderFieldInspector` 新增字段下拉选择器与“上一个 / 下一个”按钮，无需回滚到页面顶部切换字段；宽屏（≥1360px）左右并排且解码面板粘性跟随，1280px 以下上下堆叠、移动端排布图在容器内横向滑动并提示滑动方向；旧单字段卡片组件删除，后续小节顺延为 03 Little-endian / 04 Check yourself / 05 Readelf cross-check。测试覆盖 8 行 × 20 字段块、`grid-column` 跨度（magic 4 / class 1 / type 2 / entry 8）、选择器与上/下一个切换及字节联动；`lint / typecheck / test`（30 文件 / 207 个测试）与 `build` 通过，首屏约 163.0 KB gzip。
- **序章 Lens matrix 列宽与块尺寸统一（2026-12-25，v1.0 review）**：视角矩阵表格改为 `table-fixed` 并固定两列列宽（读者 176px / 入口 272px，最小宽度 900px，窄屏在表格容器内横向滚动）；五个读者徽章统一为 148×36px 块（`h-9 w-full`、居中、不换行），五个入口链接统一为 244×40px 块（`h-10 w-full`、文字左对齐、箭头右对齐、不换行），首末两列垂直居中；1440px 实测徽章与链接尺寸完全一致、无文本溢出，1280 / 1024 / 500px 无页面级横向溢出。测试补充固定布局断言；`lint / typecheck / test`（30 文件 / 207 个测试）与 `build` 通过，首屏约 162.1 KB gzip。
- **序章路线图与真实样本卡片统一（2026-12-25，v1.0 review）**：将序章“One journey · ten stations”由卡片网格改为 4 个路段的路线图场景（Phase I 生成 01–03 / Phase II 链接与成品 04–05 / Phase III 装载与运行 06–08 / Phase IV 安全与综合 09–10）：宽屏（≥1360px）横向主路线串联 4 个路段节点并显示方向箭头，1280px 及平板为 2 列、移动端为单列纵向路线；10 个站点全部保留为可点击章节入口与真实样本路径说明，新增 START / END 标识。序章“Real artifacts · sample families”六张家族卡片统一结构：ELF 产物链接统一标注“在第 2 章文件地图打开”，每张卡片底部统一增加由 `manifest.chapters` 派生的“关联章节”链接组，移除仅 hello 卡片独有的“用第 1 章字节显微镜看 hello_pie”链接。更新 `ProloguePage.test.tsx` 覆盖 4 个 Phase、10 个站点、六组关联章节链接与旧单条链接移除；`lint/typecheck/test`（30 文件 / 207 个测试）与 `build` 通过，首屏 JS 约 162.0 KB gzip；Headless Firefox 验证 1440/1280/1024/768/500 宽度无横向溢出，站点与关联章节跳转正常。
- **移除课程进度追踪（2026-12-25，v1.0 review）**：删除序章底部“Your route / 课程地图与本地进度”整段（左侧章节导航已覆盖入口与热点章节），删除序章右上角“已探索章节”与左侧栏“探索进度”条；删除 `src/app/progress.ts` 及 `elf-anim:progress:v1` 本地存储写入，访问任何章节都不再记录学习进度；保留挑战模式自身独立的答题状态（`elf-anim:challenge:v1`）与本地 ELF 上传功能。交互聚焦于展示 ELF 结构与编译、链接、装载、动态链接、运行时等内部流程。测试仍为 30 文件 / 207 个通过；首屏约 160.8 KB gzip。
- **正式发布界面清理（2026-12-25）**：网站 UI 去除全部开发阶段信息——内部里程碑代号 M0–M6、现在可交互 / 已可交互 / 规划中 / 计划中 / 下一里程碑 / 全部上线 / 无新增样本等；章节数据改为直接保存面向读者的 `topic` 标签，删除未上线占位页 `ChapterPage`、`ch/:chapterId` 占位路由与就绪开关 `isChapterReady`/`readyChapterIds`；首页统计改为 11 个章节单元 / 6 个真实示例家族 / 46 个真实 ELF 产物，章节卡片 CTA 统一为“开始探索”；序章 10 站与视角矩阵去掉进度徽章、改为内容入口；章节页眉徽章改为“真实 ELF 驱动”，第 6 章相邻导航去掉“下一里程碑”；新增回归测试防止内部代号与开发进度文字进入 UI；页眉主题胶囊改为内容为空时不渲染（含逐章渲染测试），序章/侧栏/首页同类主题文本同样跳过空值。测试 30 文件 / 207 个通过；构建首屏约 160.8 KB gzip（删除占位页后减小约 2 KB）。
- **v1.0 发布状态（2026-12-25）**：M0–M6 全部完成，11 个章节单元全部可交互；`lint/typecheck/test/build` 通过，`verify.mjs` 778 项通过，manifest 哈希 `806cd77b…` 未变；真实浏览器验证本地 ELF 上传、Web Worker、错误恢复与挑战持久化；静态站点可直接部署 `dist/`。v1.x 可选方向仅限扩展阅读（`.ko`/ET_CORE/eBPF 真实样本、更多架构解析等），不影响当前发布。
- **CH05 二次重构：单脚本 + 源码去向 + 流程动画（2026-12-26，v1.0 review）**：按用户第二轮意见，把第 5 章从“三份脚本两两控制变量”进一步收束为“一份真实源码 tiny.S + 一份真实脚本 link_flat.ld → 真实 tiny_flat”：`01 Overview` 保留第 4 章承接与真实 / 教学徽章，新增链接流程动画 `ScriptFlowDemo`（编译不参与脚本 → 链接读脚本 → 布局计算 → 输出 ELF，可播放 / 单步 / 复位并尊重 reduced-motion），新增真实 `tiny.S` 源码去向面板 `SourceMap`（`message` L3–L6 → `.rodata 0x401000/0x10` + `PT_LOAD[1] R--`、`magic` L8–L11 → `.data 0x402000/0x8`、`scratch` L13–L16 → `.bss 0x402010/0x40 NOBITS`、`_start` L18–L31 → `.text 0x400000/0x2a` + `e_entry`，源码行 / 卡片双向选中）；`02 逐行走查` 改为 6 步（源码 → 变量 `.` 与 `MEMORY` → `SECTIONS + ALIGN(0x1000)` → `.data` 与 `.bss NOLOAD` → `PHDRS` → `ENTRY / /DISCARD/`），步骤卡固定高度 570 / 710 / 740 / 980px（≥1280 / 768–1279 / 640–767 / <640），并同步 `03` 脚本特性高亮；`03 布局沙盘` 只保留这一份真实 `link_flat.ld`，去掉多脚本预设 / 控制变量表 / 自定义开关，改为 `ScriptExplorer`（完整真实脚本 + 五组特性：变量 `.` 与 `MEMORY`、`SECTIONS` 与 `ALIGN`、`.data` 与 `.bss (NOLOAD)`、`PHDRS`、`ENTRY` 与 `/DISCARD/`，点击脚本行或特性卡片同步）与逐节放置动画 `LayoutFlowPlayer`，保留 3 个 PT_LOAD / 37 / 37 项 readelf 逐字段对照、真实运行与 2 条构建命令；`04` 保留链接脚本 / 版本脚本对照表；`05 数据与边界` 收束为这一组真实案例（其余 tiny 变体仅作为示例包边界折叠说明）；`06 Wrap-up` 改为“源码 → 脚本 → ELF”一条链。移除上一轮未提交的多脚本卡片、`buildPairComparison` / `buildFlowScriptCards` 等结构，`flowModel.ts` 改为 `buildLinkingFlow` / `buildScriptFeatures` / `buildTinySourceMap` / `buildLayoutFlow`；`useTinyScriptData` 增加真实 `src/tiny/tiny.S` 文本加载；新增 `flowModel.test.ts`（4 个真实数据用例）并重写 `Chapter05Page.test.tsx`（8 个用例，覆盖源码映射、脚本特性、走查同步、布局动画、reduced-motion、对照表、边界、CTA 与页脚规范下载）。
- **CH01–CH04 源码去向补齐与共享 `SourceMap`（2026-12-26，v1.0 review）**：新增共享组件 `src/components/SourceMap.tsx`（文件标签页、行号源码、落点卡片、源码行 ↔ 卡片双向选中，窄行优先匹配）与 `src/data/useSource.ts`（`useSampleSource`，经 `loadSourceText` 读取 `public/samples/src/...`），以及 `src/lib/elfSource.ts`（节地址 / 大小、所在 `PT_LOAD` 与 flags、符号定位等纯函数）；`docs/CONSTITUTION.md` 新增“案例源码必须贴出并对应到 ELF”的硬要求、组件复用规则与验收清单条目。各章补齐真实源码到节 / 段 / 地址的映射：CH01 `helloSourceMap.ts` 把 `hello.c` 的 `main()` / 字符串字面量 / `#include <stdio.h>` 与 `puts` 对应到 `.text 0x1060/263 B`（`main @ 0x1149`、`PT_LOAD[3] R-E`）、`.rodata 0x2000/20 B`（`PT_LOAD[4] R--`）、`.dynsym puts@GLIBC_2.2.5` 与 `.rela.plt R_X86_64_JUMP_SLOT puts @ 0x3fd0`，切到 `hello.o` 时更新为 `sh_addr = 0`、`.rela.text R_X86_64_PLT32 puts − 0x4 @ 0x13`；CH02 `sourceMap.ts` 按当前样本提供 `hello.c` / `pipeline.c` / `tiny.S` / `calc` 源文件（含 `calc/main.o` 与 `calc` 各源文件映射）并在 `Chapter02Page` 中实时随选择器更新；CH03 `sourceMap.ts` 把 `pipeline.c` 的 `banner` / `global_seed` / `helper` / `compute` / `main` 对应到 `pipeline_O0.o` 的 `.rodata 0xd8/14 B`、`.data 0xd4/4 B（07 00 00 00）`、`.text` 符号偏移与 `R_X86_64_PC32 global_seed − 0x4 @ 0x47` / `R_X86_64_PLT32 compute − 0x4 @ 0x78`；CH04 `useCalcLinkData` 加载全部真实 `src/calc/*.c|*.S`，`sourceMap.ts` 以标签页展示 `start.S` / `main.c` / `add.c` / `mul.c` / `log.c` 对应最终 `calc` 的 `.text 0x401000/0xaf`（`_start @ 0x401000`、`main @ 0x40100f`、`calc_add @ 0x401062`、`calc_mul @ 0x40107a`）、`.data 0x403010/0x18`（`names @ 0x403010`）、`.bss 0x403028/0x8 NOBITS`（`calc_accumulator @ 0x403028`）与 `.rodata 0x402000/0xd`，并明确 `log.c` 作为未抽取归档成员“不进入最终 ELF”；同时清理 CH01 / CH02 等界面里的 “golden” 内部措辞与若干加载错误文案。四章测试各新增 1 个真实源码映射用例；CH03 / CH04 首次加载等待时间上调到 5s。
- **文末标准规范下载收口（2026-12-26）**：按用户确认，标准规范下载不逐章重复、不写入工程宪法，只保留在文末：`AppShell.tsx` 页脚新增 `footer-spec-downloads`，复用 `SPEC_DOWNLOADS` 提供 System V gABI 4.1、x86-64 psABI、TIS ELF 1.2 三份 PDF 的下载链接与官方规范链接，并注明“教程用于帮助理解入门；完整字段与规则以标准规范为准”。`Chapter05Page.test.tsx` 增加页脚下载用例。
- **移除章节页脚重复的规范下载（2026-12-26）**：序章已统一提供示例包与三份规范 PDF 下载，删除 `AppShell.tsx` 页脚 `footer-spec-downloads` 区块及未使用的 `SPEC_DOWNLOADS` / `formatDownloadSize` 引用，页脚只保留版本与技术基线说明；`Chapter05Page.test.tsx` 页脚用例改为断言不再渲染规范下载；`README.md` 同步为“下载入口统一放在序章”。
- **CH02 移除查找过程最外层框（2026-12-26）**：`StructureTrace` 去掉整块 `rounded-2xl border/padding` 外框与“查找过程 · 左：内存结构 / 右：步骤记录”标题行（`title` / `subtitle` props 一并移除），左右两栏直接并排，目标地址与第 n / 5 步分别由左栏 target-address 徽章和右栏 `当前查询与步骤记录` 头部保留；更新 CH02 测试断言外框不存在并改用目标地址 / 步数文本；同步 README 与工程宪法；测试 37 文件 / 247 项通过。
- **CH02 事实与交互复审修正（2026-12-26）**：①总览拆分 `.symtab`（不装载、不随进程）与 `.dynsym`（装入内存、随 PT_LOAD），修正原先合并标注“通常不装载”的错误；②`SymbolRelocationPanel` 修正动态重定位 `r_offset` 说明：对 ET_DYN 明确为虚拟地址并落到 `.data` / `.got` 等真实节，不再误写成“相对目标节的偏移”，同时展示 `sh_info`、重定位表列名改为 `sh_info / 目标`；③链接近 `.data` 第 4 步说明装载视角以 `e_entry` 演示同一 PT_LOAD 规则，不再暗示装载视角会直接追踪 `.data`；④装载第 2 步改为“进程内存镜像按 PT_LOAD 映射”，`.symtab` 说明改为不参与运行时装载；⑤小结清单由“p_memsz 之后多出的部分”修正为“p_filesz 之后到 p_memsz 的部分（memsz − filesz）”；⑥`.bss` 标题由“数据段”改为“节”，摘要 `SONAME?` 改为 `SONAME`；⑦`FileMap` 补齐窄屏 / 选中节自动滚入地图视野（1× 时也生效，改用直接设置 `scrollLeft` 以兼容 reduced-motion 与无头验证）与节列表选中行自动滚入列表视野；⑧左栏 SVG 最大宽度由 450px 放宽到 540px（高度 432px，左右栏仍等高且 1440/1280 下控制按钮在 900px 视口内可见），`load-trace-node-zero-tail` 左侧地址由 `mem [0x4010, 0x4018)` 改为 `mem 0x4010–0x4018` 防止超出 viewBox；测试新增动态重定位虚拟地址断言与 `.symtab/.dynsym`、小结清单断言；`lint / typecheck / test`（37 文件 / 248 项）与 `build` 通过，Headless Firefox 1440 / 1280 / 1024 / 768 / 640 / 500px 页面无横向溢出，SVG 无 viewBox 文本溢出，节列表自动滚入生效。
- **CH02 双栏等高与右栏紧凑化（2026-12-26）**：左栏 SVG 容器最大宽度收至 540px（高度约 360px），左右两栏去掉 `items-start` 改为等高 `h-full`；右栏字号与间距整体收紧（当前卡标题 11.5px、结构 / 地址 / 结果 9.5px、说明 10px、公式 9px，步骤记录 9.5px、行高与内边距减小），控制区上边距收紧；左右栏高度一致，整块在常见桌面视口内可直接点击步进按钮；测试补充左栏 `max-w-[540px]` 与双栏 `h-full` 断言，同步 README / 工程宪法；测试 37 文件 / 247 项通过。
- **CH02 内存区定高与细节调整（2026-12-26）**：两张内存结构 SVG 统一 `viewBox="0 0 680 544"`，`StructureTrace` 左栏内层以 `aspect-ratio: 680 / 544` 预留固定高度并由 `items-start` 保持不随右栏文字长短抖动；移除 SVG 外层内嵌边框面板，减少一层框；`TraceArrow` 增加 `number` / `badgeX` / `badgeY`，Link / Load 四条箭头分别显示 1–4 圆形编号；左右两栏改为 `minmax(0,1.18fr) / minmax(0,0.82fr)` 使右栏更窄；测试补充固定 viewBox 与 1–4 编号断言；同步 README 与工程宪法；测试 37 文件 / 247 项通过。
- **CH02 查找过程统一为单一内存查询视图（2026-12-26）**：按用户要求，内存查找显示直接替代原“第 n / 5 步 …”的 `ValueTile` 方块与公式卡片——`TraceStep` 扩展 `description` / `formula` 字段，原 Link / Load 各 5 步的说明文字、公式与关联备注迁入 `AddressingDiagrams.tsx` 的步骤数据，由 `StructureTrace` 右栏当前查询卡统一渲染；`LinkViewWalkthrough` / `LoadViewWalkthrough` 精简为只保留标题、目标选择、图表控件与说明，删除 `ValueTile` / `FormulaBox` 与全部步骤 if-else 分支；步进控制保持在整块底部，步骤记录保持紧凑 2 列；更新 CH02 测试改从 `link-trace-log-current` / `load-trace-log-current` 读取统一步骤内容；README 与工程宪法同步；测试 37 文件 / 247 项通过。
- **CH02 内存图地址左置与一体化两栏布局（2026-12-26）**：`TraceNode` / `TraceGap` 的地址文本移到内存块左侧地址列（`x - 12`、`text-anchor=end`，非当前重点灰色、当前强调色），主块缩至 320px 宽、`viewBox` 宽 680；左栏 SVG 居中自适应缩放；`StructureTrace` 新增 `detail` 与 `controls` 插槽：右栏依次为当前查询卡、紧凑 2 列寻址步骤记录、当前步骤详情（`link-walkthrough-step` / `load-walkthrough-step`），步进控制固定在整块底部（`link-addressing-view-controls` / `load-addressing-view-controls`），移除原独立全宽步骤卡与 700/518/432/362px 固定高度，两栏自 `min-[1200px]` 起并排；测试补充地址在块左侧、步骤详情与控制在右栏 / 底部的断言；汇总 37 文件 / 247 项测试通过。
- **CH02 内存结构补齐不连续区间并自适应居中（2026-12-26）**：Link 视图按文件地址排序（ELF 头 → 目标节 → `.shstrtab` → 节头表），在相邻结构间自动插入灰色 `TraceGap` 块（`[0x0040, 0x1060) 4,128 B`、`[0x1167, 0x385b) 9,972 B`、`[0x39c5, 0x39c8) 3 B`）；Load 视图在程序头表与目标映射之间插入 `3,304 B`、在目标映射与 `.bss` 尾部之间插入 `11,931 B` 灰色不相关区间（`TraceGap` 加入共享 `StructureTrace.tsx`）；移除左栏 `overflow-x-auto` 与 `min-w-[680px]`，SVG 改为 `mx-auto block h-auto w-full`、容器 `flex justify-center overflow-hidden`，左右两栏改为 `min-[1360px]` 起并排，避免横向滚动条并让图居中缩放；同步测试断言灰色区间范围 / 字节数与无横向滚动，更新 README 与工程宪法。测试 37 文件 / 247 项通过。
- **CH02 内存结构改为连续紧凑空间 + 侧边箭头（2026-12-26）**：两张 SVG 的内存结构块改为无缝相接的连续纵向空间（Link `viewBox` 760×424：ELF 头 72 + 节头表 96 + `.shstrtab` 74 + 目标节 74 + 关联节 68；Load 760×480：70 + 136 + 86 + 72 + 72），`TraceNode` 增加 `flush` 模式取消圆角与行间距，不相干 / 未到的结构使用灰色填充、灰色标题与说明，已完成结构保持低饱和，当前结构使用强调色；所有关联箭头移到右侧边栏走廊（x=540 / 552 / 596 / 700 等），以直角折线连接源与目标块右侧边缘，标签位于侧边走廊；同步 README 与工程宪法。测试 37 文件 / 247 项通过。
- **CH02 内存结构图改为自上而下排布（2026-12-26）**：两张 SVG 内存结构图由横向流程改为纵向单列（`viewBox` 680×530 / 680×600，左侧 `StructureTrace` 面板内可横向滚动）：Link 视图依次为 ELF 头 → 节头表 → `.shstrtab` → 目标节 → 关联节（`sh_link / sh_info` 与目标节用右侧曲线箭头），Load 视图依次为 ELF 头 → 程序头表 → 目标地址映射 → 文件中的目标字节 → 零填充尾部；`TraceNode` 新增右上角 `address` 字段，非当前节点地址用 `#8aa3ad` 灰色、当前节点用强调色，结构名与说明按要求层级展示；测试补充非重点 / 当前节点地址颜色断言；同步 README 与工程宪法。测试 37 文件 / 247 项通过。
- **查找过程改为左右两栏并抽出共享 `StructureTrace`（2026-12-26）**：新增 `src/components/StructureTrace.tsx`，提供 `StructureTrace`（左栏内存结构视图 + 目标位置地址徽章 + 箭头动画，右栏当前查询结构 / 地址 / 结果 + 纵向寻址步骤记录）与 `TraceNode` / `TraceArrow` / `TRACE_TONES`，供后续章节复用；`AddressingDiagrams.tsx` 重构为只组合该组件与 CH02 两张 SVG 内存结构图，步骤数据补充 `structure` / `address` 字段，左栏的 `target-address` 随当前步骤更新；CH02 测试补充左右栏结构、目标地址与当前查询断言；测试 37 文件 / 247 项通过。
- **CH02 简化与寻址动画（2026-12-26）**：按用户确认，第 2 章固定使用 `hello_pie`：移除顶部样本选择器与样本摘要中的切换入口、忽略 URL `artifact` 参数、删除“源码去向”区块与 `chapter02/sourceMap.ts` / `chapter01/helloSourceMap.ts`，`load-etrel-fallback` 切换按钮一并移除；`01 Overview` 删除开头两张节 / 段定义卡，保留常见节 / 段成员列表与 hello_pie 实例，标题改为“常见节与段：成员速查与当前文件实例”；新增 `AddressingDiagrams.tsx`：Link / Load 两个查找过程各配 920×430 内存结构视图（ELF 头、节头表 / 程序头表、`.shstrtab` / 目标映射 / 目标字节 / 关联节 / 零填充尾部），箭头线用 SVG `pathLength=1` + `stroke-dashoffset` CSS 动画逐步出现，节点按步骤高亮，下方 5 步“寻址步骤记录”列表显示已完成 / 当前 / 待进行状态与 `已记录 n / 5 步`；`index.css` 增加 `trace-draw` 动画并沿用 reduced-motion 降级；同步把第 1、3、4、5、6、10 章及序章指向 `/ch/02?artifact=...` 的深链改为 `/ch/02`，序章样本卡片产物 chip 改为非链接文本，相应文案与测试同步更新；CH02 新增内存结构动画用例、固定样本忽略参数用例；测试 37 文件 / 247 项通过。
- **CH01 小端演示改为 2D 字节动画（2026-12-26）**：重写 `LittleEndianDemo.tsx`：去掉权重 / 乘积卡片，固定高度 `endian-scene`（286px）用两块 2D 字节卡片从“文件中的字节（低地址 → 高地址）”通过 framer-motion `layoutId` 滑入 16 位值槽（高字节进 bits 15–8、低字节进 bits 7–0），第三步在底部显示 16 位读取结果；`e_type` / `e_machine` 切回文件顺序并保持 reduced-motion 支持；数学计算过程仅作为场景下方 `endian-note` 文本备注（`0x03×256^0 + 0x00×256^1 = 0x0003` 与大端误读对照）；更新 CH01 小端测试（无权重卡片、场景固定高度、三步状态与字段切换）并同步 README / 工程宪法。测试 37 文件 / 248 项通过。
- **CH01 整章去样本化：改为通用 ELF64 头结构说明（2026-12-26）**：按用户确认，移除顶部“选择真实样本”与样本摘要（文件 / 类型 / 入口 / readelf 具体值），`headerFields.ts` 改为 20 个通用 ELF64 字段定义（偏移、宽度、类型、含义与用途，无样本值）；`01 Header layout & decode` 解码面板改为字段宽度与字节位置、C 类型、取值与用途，`e_entry` 提示改为通用说明并链接 `/ch/02?focus=entry`；`02 Little-endian` 用 `e_type=ET_DYN(3)` / `e_machine=EM_X86_64(62)` 规范常量做教学示例；`03 Readelf cross-check` 改为 readelf 输出格式示意（明确标注非真实文件输出）+ 19 行 readelf 行 ↔ 字段对照表；`04 HeaderToTables` 去掉 hello_pie 的 `e_shoff/e_phoff/项数` 数值，改为通用两视图字段说明与 ET_REL 无程序头表说明；`ChapterHeader` 支持 `badgeLabel`，CH01 显示“规范结构 · System V gABI 4.1”；重写 `headerFields.test.ts`（2 个用例）与 `Chapter01Page.test.tsx`（4 个用例），断言页面不再出现 `hello_pie` 与样本切换；`README.md` 与 `docs/CONSTITUTION.md` 第 1 章基准同步。测试 37 文件 / 248 项通过。
- **CH01 精简：移除独立字节显微镜与 hello.c 源码去向（2026-12-26）**：按用户意见删除 `01 · Byte microscope`（`HeaderHexViewer.tsx`）和 `源码去向 · hello.c` 区块，字节与字段对照统一由 `Header layout & decode` 的字段排布图 + 同屏解码面板承担；小节顺延为 `01 Header layout & decode → 02 Little-endian → 03 Readelf cross-check → 04 From header to tables`；`helloSourceMap.ts` 保留供第 2 章按当前样本复用；CH01 测试重写为字段卡片选择 / 悬停 / 选择器同步并断言移除项不再渲染，删除源码映射用例；测试 37 文件 / 249 项通过；`README.md` 与 `docs/CONSTITUTION.md` 第 1 章基准同步更新。
- **序章下载说明精简（2026-12-26）**：删除序章下载区顶部重复的 `elf-anim-samples.zip`、第 3 章 `src/pipeline/pipeline.c` 与第 10 章 `src/hello/hello.c` 说明（roadmap 已详细列出），说明段收束为一句“目录同构 + 源码 / 产物与 manifest 相对路径”约定。
- **CH06 总—分—总重排：围绕 ELF 程序头讲清 execve 装载、页表与 TLB（2026-12-25，v1.0 review）**：把第 6 章重排为“01 Overview → 02 逐行走查 → 03 装载时间线与内存剧场 → 04 页表走查与 TLB → 05 程序头表 → 06 视角透镜 → 07 PIE / no-PIE / ASLR → 08 初始栈与 auxv → 09 数据与边界 → 10 Wrap-up”。新增 `loadFacts.ts`（纯函数）：`buildRealSpecFacts` 从真实 ELF 与 manifest 运行记录派生类型 / PT_LOAD 字段 / 权限 / PT_INTERP / e_entry / 入口字节 / 运行输出（tiny_flat 3 LOAD、`e_entry 0x400000`、入口 `48 c7 c0 01 00 00 00`、LOAD[2] filesz `0x8` / memsz `0x50` / 零填充 `0x48`；tiny_merge 1 个 `rwxp` LOAD；hello_pie ET_DYN + `/lib64/ld-linux-x86-64.so.2` + `e_entry 0x1060` + `f3 0f 1e fa`；hello_nopie `e_entry 0x401050`；greet `e_entry 0x10a0`），`findRealSection` / `loadByIndex` / `runSummary` / `layoutBlurb` 供页面复用。新增 `OverviewSection.tsx`（01）：承接第 5 章 `tiny_flat` 的三个 PT_LOAD 并说明节头表不参与装载，提供 `/ch/05` 与 `/ch/02?artifact=hello%2Fhello_pie` 深链；保留原有真实 / 教学模拟徽章并补充“参考实现 · auxv 与页表格式”；五张装载流水线卡（校验 → load_bias → 逐 PT_LOAD 建 VMA → PT_INTERP / 初始栈与 auxv → 第一次取指缺页与 TLB）；内核装载器读什么 / 写什么两卡（读 ELF 头、程序头、PT_LOAD 文件页，不读节头表；写 VMA、页表 / 物理帧、初始栈、寄存器）；五张真实 ELF 卡；`tiny_flat` 落点卡（LOAD[0] `0x400000–0x401000 r-xp`、LOAD[1] `0x401000–0x402000 r--p`、LOAD[2] `0x402000–0x403000 rw-p` 与 `.bss 0x402010/0x40 + 8 B 对齐间隙`、入口 / 初始栈 / auxv、9 个非 SHF_ALLOC 节、真实运行 `hello from tiny` 退出码 0）；PIE 额外一步与 `tiny_merge` 单 RWX LOAD 说明。新增 `LoadWalkthrough.tsx`（02，6 步：输入 → 偏置 → 映射 → 栈与入口 → 首取指 → PIE）：用真实 `tiny_flat` / `hello_pie` 数据逐步展示 ELF 头与 3 个 PT_LOAD、ET_EXEC 与 ET_DYN 的 load_bias 规则、三个 LOAD 的页对齐与零填充、`rsp` 16 字节对齐 / `AT_ENTRY 0x400000` / `AT_PHDR 0`、第一次取指 PML4 缺失 → 4 个页表页 + 帧 #2 → TLB 回填 → 同页下一条指令命中，以及 hello_pie 的 `PT_INTERP` / `ld.so` 交接与 `load_bias + 0x1060`；步骤切换同步 03 的样本与时间线步骤（tiny_flat validate / bias / map-2 / registers / fetch-fault，hello_pie handoff）；步骤卡固定高度（≥1280px 460px、768–1279px 580px、640–767px 620px、<640px 820px）。重构 `Chapter06Page.tsx`：拆出 `SampleControls`（样本选择、ASLR、当前样本 readelf 原文）放入 03；移除原顶部大段声明与底部相邻导航；`loader-timeline` 区块加 `03 · 装载时间线与内存剧场` eyebrow 与说明；页表、程序头、透镜、PIE/ASLR、auxv 各节统一编号 `04`–`08`；`ProgramHeaderSection` / `SegmentLens` / `PieAslrCompare` / `AuxvSection` 的 `aria-labelledby` 指向 sr-only 占位改为 `aria-label` 并移除占位；`ChapterHeader note` 去掉 “golden facts” 内部措辞。新增 `BoundarySection.tsx`（09）：真实 / 教学 / 参考实现边界（5 个真实 ELF、load_bias / 解释器大小与入口偏移 / 初始栈 / auxv 地址 / 页表与 TLB 为教学模拟；AT_PHDR 对 tiny_flat 记 0 的教学简化；无 PT_GNU_STACK 的样本按 NX 栈显示；PT_GNU_RELRO 由 ld.so 在重定位后保护；Linux 不使用 p_paddr；tiny_lma 不在本章装载样本内）、真实运行结果、tiny_merge 真实 RWX 警告、5 个真实 ELF 的装载事实表、`readelf` / `objdump` 复验命令与 5 条构建命令、`/ch/05` 与 `/ch/02?artifact=hello%2Fhello_pie` 深链。新增 `Chapter06Summary.tsx`（10）：三张链路卡（校验与偏置 / 映射与初始栈 / 首取指与页表）、tiny_flat 与 hello_pie 等真实装载落点、三条清单，CTA `/ch/07`（`data-testid="summary-to-ch07"`，“下一章：动态链接 · 第一次调用 puts 与 SONAME 链”）。`PageTableLab` eyebrow 改为 `04 · 页表走查与 TLB`；`MemoryTheater` 2D 徽章改为“2D SVG · 默认视图”；`loaderModel` 修正零填充文案（含 .bss 与对齐间隙）、保护错误文案与 “manifest” 内部措辞。测试新增 `loadFacts.test.ts`（2 个真实数据用例），`Chapter06Page.test.tsx` 新增 1 个总览 / 6 步走查同步 / 边界 / 小结 CTA 集成用例（共 6 个页面用例）；`lint / typecheck / test`（36 个文件 / 241 个测试）与 `build` 通过。Headless Firefox 在 1440 / 1280 / 1024 / 768 / 640 / 500px 下页面、section 与子元素无横向溢出，走查步骤卡高度逐断点恒定（460 / 580 / 620 / 820）且无内部溢出；实测走查同步（第 2 步 tiny_flat 2/11、第 3 步 5/11 映射 LOAD[2]、第 4 步 7/11 设置寄存器、第 5 步 8/11 第一次取指、第 6 步切到 hello_pie 10/14 ld.so 交接）、5 条构建命令、`/ch/05`、`/ch/02?artifact=hello%2Fhello_pie` 与 `/ch/07` 深链均正常。样本与 manifest 未改动。
- **CH05 总—分—总重排：围绕 ELF 讲清链接脚本如何决定地址、布局与段（2026-12-25，v1.0 review）**：把第 5 章重排为“01 Overview → 02 逐行走查 → 03 布局沙盘 → 04 链接脚本 ≠ 版本脚本 → 05 数据与边界 → 06 Wrap-up”。新增 `tinyFacts.ts`（纯函数）：`findRealSection` / `realLoadSegments` / `realNonLoadHeaders` / `realLoadForSection` 从真实 readelf 事实定位节与所属 `PT_LOAD`；`buildDefaultScriptSnippet` 用真实 `tiny_default` 地址 / 偏移 / flags 生成默认脚本参考节选（`0x400000 + SIZEOF_HEADERS`、`0x158 B`、`.text 0x401000 → LOAD[1] R-E`、`.rodata 0x402000 → LOAD[2] R--`、`.data 0x403010` 偏移 `0x2010` → `LOAD[3] RW-`、`.bss 0x403020` 并入 `memsz`）；`findTinyTextRelocation` 读取真实 `tiny.o` 的 `.rela.text` 唯一条目（`R_X86_64_PC32 .rodata − 0x4 @ 0x11`），`tinyRelocationExpression` 生成表达式，`tinyTextPatchHex` 从真实产物读取该重定位写入的 4 字节（`tiny_flat` / `tiny_default` 为 `eb 0f 00 00`，`tiny_merge` 为 `15 00 00 00`，因 `.rodata` 移到 `0x40002a`）；`packedFootprintBytes` 从真实 `tiny_merge` LOAD `memsz` 取紧凑排列占用 `0x90 B`。`sandboxModel.ts` 把 `buildCustomSnippet` 从页面移入模型并补测试；修正 `overflowFor`：当 `AT> ROM` 把 `.data` / `.bss` 的 LMA 放进 ROM 时也计入 ROM 容量（`lma` + ROM `0x20` 预测溢出 `0x1038 B`、四个节都放不下）；修正 `compareSimulationWithReal` 注释与表格说明，明确实际对照的是节的 addr / size / offset 与程序头全部字段（含 `p_paddr`），`.bss` 的占位 `sh_offset` 也列入且四个真实产物恰好一致。新增 `OverviewSection.tsx`（01）：承接第 4 章 `calc` 的 `0x401000` / `0x402000` / `0x403010`（`+0x10`）并说明本章使用独立 `tiny` 家族（不重新链接 `calc`），提供 `/ch/04` 与 `/ch/02?artifact=tiny%2Ftiny_flat` 深链；四张控制卡（`MEMORY` / `SECTIONS` / `PHDRS` / `AT>`：脚本语句 → ELF 字段 → tiny 证据）；溢出提示条（`0x20` / `0x90` / `112 bytes` / 退出码 1）；五张真实脚本结果卡（`tiny_default` 9880 B 4 LOAD + GNU_STACK、`tiny_flat` 13864 B 3 LOAD、`tiny_lma` 13864 B 4 LOAD 且 `.data` VMA `0x410000` / LMA `0x401010`、`.bss` VMA `0x410010` / LMA `0x401018`、`tiny_merge` 5736 B 1 个 RWE LOAD + GNU_STACK 与真实 RWX 警告、`link_overflow` 无输出文件 / 退出码 1）；链接脚本读 / 写卡；`tiny_flat` 输出落点卡（`.text 0x400000/0x2a` 偏移 `0x1000`、`.rodata 0x401000/0x10` 偏移 `0x2000`、`.data 0x402000/0x8` 偏移 `0x3000`、`.bss 0x402010/0x40` 并入 `memsz 0x50`、3 个 `PT_LOAD`、`e_entry 0x400000` 与真实运行输出 `hello from tiny` 退出码 0）；重定位字节对照与默认脚本节选。新增 `LayoutWalkthrough.tsx`（02，6 步：输入 → 默认脚本 → 区域与对齐 → 段与权限 → VMA/LMA → 溢出）：用真实 `tiny.o` / `tiny_default` / `tiny_flat` / `tiny_lma` / `tiny_merge` / `link_overflow` 数据逐步展示输入节与重定位、默认脚本四页布局与 `0x403010` 的 `+0x10` 解释、`MEMORY` + `ALIGN(0x1000)`、`PHDRS` 三个 LOAD 对比 `link_merge` 单个 RWE LOAD 与真实 RWX 警告、`AT>` 的 VMA/LMA 分离与独立 bss PHDR、ROM `0x20` 放不下 `0x90` 的真实 ld 诊断（`112 bytes`、退出码 1）；步骤切换同步 03 沙盘预设（flat / default / flat / merge / lma / overflow）；步骤卡固定高度（≥1280px 460px、768–1279px 580px、640–767px 620px、<640px 820px）。重构 `Chapter05Page.tsx`：拆出 `LayoutSandboxLab` 与 `LayoutSandboxSection`，章节顺序按 01–06；沙盘标题、预设组与标签中文化；默认脚本徽章改为“参考实现 · 默认脚本节选”；`tiny.o` 摘要 chip 与默认脚本节选改由真实数据推导；修正默认预设摘要（原先把 GNU ld 默认脚本描述成 MEMORY + SECTIONS + 显式 PHDRS）；修正节表说明与溢出退出码取值；`VersionScriptContrast` 去掉指向内容容器的 `aria-labelledby` 改为 `aria-label`，两卡加 `min-w-0` 修复 500px 横向溢出，选项改为 `-Wl,-T,src/tiny/link_flat.ld`。新增 `BoundarySection.tsx`（05）：真实 / 教学边界（`tiny` 独立样本、四个真实产物与真实脚本、默认脚本节选为参考实现、四个预设逐字段一致 `default 53/53 · flat 37/37 · lma 45/45 · merge 29/29` 含 Section to Segment 映射）、真实运行结果（`tiny_default` / `tiny_flat` / `tiny_merge` 输出 `hello from tiny`、退出码 0；`tiny_lma` 不在 Linux 运行）、真实 ld 诊断（`tiny_merge` RWX 警告、`link_overflow` 退出码 1 与 `112 bytes`）、`readelf` / `objdump` 复验命令、6 条构建命令、`/ch/02?artifact=tiny%2Ftiny_flat` 与 `/ch/04` 深链，并写明第 6 章用 `tiny_flat` / `tiny_merge` 接手。新增 `Chapter05Summary.tsx`（06）：三张链路卡（输入与脚本 / 地址与 VMA/LMA / 段与边界）、四个真实布局落点卡 + 溢出条、三条清单，CTA `/ch/06`（`data-testid="summary-to-ch06"`，“下一章：装载 · 从文件到进程”）。测试新增 `tinyFacts.test.ts`（4 个真实数据用例），`sandboxModel.test.ts` 新增 1 个自定义脚本片段用例并补 `AT> ROM` 小容量溢出断言（共 7 个），`Chapter05Page.test.tsx` 新增 1 个总览 / 6 步走查同步 / 边界 / 小结 CTA 集成用例（共 7 个页面用例）；`lint / typecheck / test`（35 个文件 / 238 个测试）与 `build` 通过。Headless Firefox 在 1440 / 1280 / 1024 / 768 / 640 / 500px 下页面、全部 section 与子元素无横向溢出，走查步骤卡高度逐断点恒定（460 / 580 / 620 / 820）且无内部溢出；实测步骤同步（第 2 步 `tiny_default` 53/53、第 4 步 `tiny_merge` 真实 RWX 警告、第 5 步 `tiny_lma` 45/45、第 6 步溢出 112 B 与真实 stderr）、第 2 章 `tiny_flat` / `libgreet.so.1` 深链、第 4 / 6 章路由与 500px 对照卡均正常。样本与 manifest 未改动。
- **CH03 章节改名“编译”，并在 02 后新增完整编译产物 ELF 文件 / 内存布局（2026-12-26）**：按用户意见，① `src/app/chapters.ts` 第 3 章 `shortTitle` 由 `编译流水线` 改为 `编译`、`title` 改为 `从 C 到机器码：编译`；同步 App / Home / CH02 CTA / CH04 回链 / CH10 标签与文案 / downloads / ChapterHeader / Overview 文案及测试。② 新增 `src/features/chapter03/ElfLayoutSection.tsx`（eyebrow `03 · ELF layout`）：从真实 `pipeline_O0.o` 解析，左侧按文件偏移构造完整文件布局（ELF 头 64 B → 22 个真实节按偏移排序并显示偏移 / 大小 / 类型 / 权限 / NOBITS，补齐节间对齐间隙 → 节头表 23×64 B），右侧为 ET_REL 内存视图（`e_phoff = 0` / 无程序头 / 无 PT_LOAD、全部 `sh_addr = 0`、5 个 SHF_ALLOC 节按大小条显示、真实符号节内偏移、不可分配节清单）与“最后看这张图”总结；总览重命名 `编译与 ELF 落点` / `编译：三件事`。③ `ElfLayoutSection` 插在 02 后，原 Wrap-up 顺延为 `04 · Wrap-up`。测试新增布局断言（22 个节、ELF 头 / 节头表、偏移 `0x0040`/`0x00d4`/`0x0c00`、5 个内存节、`helper @ 0x0` / `compute @ 0x19` / `main @ 0x56` / `banner @ 0x0` / `global_seed @ 0x0`、15 项符号、198 B 可分配节）；同步 README / 宪法 / PLAN。`lint / typecheck / test`（37 文件 / 246 项）与 `build` 通过；Headless Firefox 1440 / 1280 / 1024 / 768 / 640 / 500px 无横向溢出（ELF layout section 高 1288 / 1389 / 2131 / 2131 / 2215 / 2628px，文件区 22 个节与内存区 5 个可分配节均无内部横向溢出）。
- **CH03 移除“当前选择”面板、独立 -O0 vs -O2 对比与 Data & boundaries，并精简 Wrap-up（2026-12-26）**：按用户意见，① 删除 `Chapter03Page.tsx` 的 `SelectionPanel`（当前选择 / 源码行详情 / .o 指令详情）及其专用 `selectedSource` / `relatedInstructions` 状态，只保留四列内的选中 / 关联高亮与自动滚动；清理 `GitCompareArrows` / `FlaskConical` 图标。② 删除 `ComparePanel` / `OptCard`（原 `03 · -O0 vs -O2`），`-O0 / -O2` 切换仍留在 02 工作台；删除 `BoundarySection.tsx`（原 `04 · Data & boundaries`）及页面引用。③ `Chapter03Summary` 精简：eyebrow 改为 `03 · Wrap-up`，标题 `小结：C 变成 .o`，保留三张阶段卡（预处理 / 编译 / 汇编）与 `/ch/04` CTA，删除“代码与数据在 ELF 里的落点”六张卡、`helper/rodata/data/rela` 明细及三条清单；`pipelinePlacement` 仍由 `.test` 覆盖。测试调整：选中同步用例改用 `data-source-row` / `data-asm-line` / `data-disasm-index` 的 `data-active` / `data-related` 断言并断言 `pipeline-selection` / `instruction-detail` / `related-instructions` 不存在；框架用例删除 compare / boundary / placement / checklist 断言并断言旧区块不存在、Wrap-up 为 `03` 与精简后文案；同步 README 第 3 章行与 `docs/CONSTITUTION.md` 第 3 章基准。`lint / typecheck / test`（37 文件 / 246 项）与 `build` 通过。
- **CH03 移除 Overview 的“C 里的东西 → ELF 落点”并精简 02 描述（2026-12-26）**：按用户意见，① 删除 `OverviewSection.tsx` 的 `placements` 数据与整块 `elf-placement` 卡片（含 `.text` / `.rodata` / `.data` / `.bss` / `.symtab` / `.rela.text` / `.debug_*` 落点卡与结尾地图提示），清理 `fmtAddend` / `TONE_TEXT` / `findPlacedSymbol` / `o2Facts` / `hexRaw` / `FileCode2` 等不再使用的代码，保留流水线阶段卡、`ET_REL` 事实条与承接桥；② `02 · Source linkage` 去掉“四栏联动”措辞：标题改为 `点一行 C，追到 .s 与 .o 字节`，描述改为 `点击任意源码行或指令，按真实行号与字节映射同步定位；选中项自动滚入视野，.o 列可跳到第 2 章文件地图继续对照。`，`aria-label` 改为 `源码对照`；Overview 描述同步去掉“四栏联动”。测试删除 Overview 落点卡断言并断言 `elf-placement` / “C 里的东西” 不存在，新增 02 新标题 / 描述与不含“四栏联动”断言；同步 README 第 3 章行与 `docs/CONSTITUTION.md` 第 3 章基准。`lint / typecheck / test`（37 文件 / 246 项）与 `build` 通过。
- **CH03 移除 Overview 的 Source map · pipeline.c 面板（2026-12-26）**：按用户意见删除 `OverviewSection.tsx` 中的 `SourceMap` 块及 `buildPipelineSourceMap` / `useMemo` 派生，移除对 `chapter03/sourceMap.ts` 的依赖并删除该文件；源码到节的对照仍由 `02 · Source linkage` 四栏联动承担，Overview 保留流水线阶段、ET_REL 事实条与 ELF 落点卡。测试删除 `pipeline-source-map` 映射用例并在整体框架测试中断言 `pipeline-source-map` 不存在；同步 README 第 3 章行与 `docs/CONSTITUTION.md` 第 3 章基准。`lint / typecheck / test`（37 文件 / 246 项）与 `build` 通过。
- **CH04 重定位两块恢复边框并改名“汇编片段”（2026-12-26）**：按用户意见，为 `RelocationFlow.tsx` 的 `汇编片段`（原 `重定位条目`）与 `代入公式` 恢复 `rounded-xl border border-line/70 bg-ink/50 p-2.5` 内层框以区分内容，条目块标题改为 `汇编片段`；仅保留这两块，输出块仍保持移除。测试更新为断言 `汇编片段` 标题与条目 / 公式块均带 `border` 类；同步 README / 宪法 / PLAN。`lint / typecheck / test`（37 文件 / 246 项）与 `build` 通过。
- **CH04 重定位结果块整体移除，仅保留条目与公式并去掉内层框（2026-12-26）**：按用户澄清，删除 `RelocationFlow.tsx` 原第三条结果块（真实字节 / 文件字节一致 / 占位 → 写入）及 `ByteChips` / `FlowChevron`，每列只保留 `重定位条目` 与 `代入公式`，两者都移除 `rounded-xl border bg-ink/50` 内层框（只留外层列卡与小块标题）；顶部 `patch-summary` 仍汇总真实字节 8 / 8。测试删除输出块与字节断言，新增 `relocation-output-*` / `relocation-bytes-*` 不存在及两块无 border 类断言；同步 README / 宪法 / PLAN。`lint / typecheck / test`（37 文件 / 246 项）与 `build` 通过。
- **CH04 移除重定位结果块的“写入真实 calc · 小端 N B”标题（2026-12-26）**：按用户意见删除 `RelocationFlow.tsx` 输出块头部标签，保留真实字节、`文件字节一致` 标记与 `占位 → 写入` 一行；测试去掉旧标题断言并断言不再出现“写入真实 calc / 小端”；同步 README 与宪法。`lint / typecheck / test`（37 文件 / 246 项）与 `build` 通过。
- **CH04 重定位最终值突出显示，取消 S/A/P 分色（2026-12-26）**：按用户意见，`RelocationFlow.tsx` 取消 `PART_CLASS` / S/A/P 分色：顶部图例改为无背景文字 `S = 符号地址 · A = 加数 · P = 补丁位置`；公式规则 `S + A − P` / `S + A` 与数值代入全部保持中性文字色；最终结果加 `data-testid="relocation-result-{slug}"` 并使用 `text-rodata` 独立颜色；目标指令中的目标字节不再使用 P 专用色，改为同节色高亮（`.text` code / `.data` data）并标记 `data-target-byte="true"`。测试同步断言结果颜色、无 `data-part` 分色、目标字节数量与不含 dyn 色；`lint / typecheck / test`（37 文件 / 246 项）与 `build` 通过。
- **CH04 重定位公式去掉彩色背景，改为规则 + 具体值（2026-12-26）**：按用户意见，删除 `PartValue` 彩色背景徽章；`代入公式` 第一行仅用 S / A / P 字母（文字色区分，无 border / 背景）表达规则 `S + A − P` / `S + A`，第二行用无背景的等宽数值代入（如 `0x0040100f + (−0x4) − 0x00401001 = 0x0000000a`）得到结果；负加数加括号避免 `+ −` 歧义；顶部图例也改为无背景文字色。测试同步断言规则文本、具体值表达式与 `data-part` 字母不含 `bg-` 类；`lint / typecheck / test`（37 文件 / 246 项）与 `build` 通过。
- **CH04 重定位卡片进一步压缩：条目仅保留汇编，公式合并为一行（2026-12-26）**：按用户意见精简 `RelocationFlow.tsx`：① `重定位条目` 块删除对象 / `.rela` / 目标节、S/A/P 徽章、链接前占位与嵌套的“附近汇编 / 起始”面板，只保留目标附近 4 行真实汇编 / `.quad` 伪指令（逐行地址 + 字节 + 指令，目标行背景高亮、目标字节 P 色）；② `代入公式` 删除独立 formula token 行与 3 格 P/S/A 字段，改为一行彩色数值 `S + A − P`（或 `S + A`）= 结果；③ `写入真实 calc` 压缩为字节、`文件字节一致` 标记与一行 `占位 → 写入`；`FlowChevron` 高度减为 16px，卡片间距 / 内边距收紧。测试同步为：条目只含汇编与无占位 / 无 `附近汇编` / 无 `S 0x` 断言；公式断言彩色 S/A/P 数值与类别；旧 context / placeholder testid 不存在。README 与宪法同步。`lint / typecheck / test`（37 文件 / 246 项）与 `build` 通过；Headless Firefox 1440 / 1280 / 1024 / 768 / 640 / 500px 无横向溢出，重定位 section 高度由 1092 降至 643px（1280/1024/768/640/500 分别 778 / 1404 / 1404 / 1442 / 1472px）。
- **CH04 重定位条目改为真实相邻汇编指令与 S/A/P 统一配色（2026-12-26）**：按用户意见重写 `RelocationFlow.tsx` 的条目与公式阶段：① 移除原始附近字节块，改为 `collectRelatedRows` 从 `calc.finals.calc` 读取真实节字节并解码相邻 4 条指令——PLT32 起始于 `realPlace - 1`（`call 0x0040100f <main>`、`mov edi,eax`、`mov eax,0x3c`、`syscall`），PC32 起始于 `realPlace - 5`（`mov eax,DWORD PTR [rbp-0x8]`、`mov DWORD PTR [rip+0x1fe0],eax # 0x00403028 <calc_accumulator>`、`mov rax,QWORD PTR [rip+0x1fc9] # 0x00403018`、`movzx eax,BYTE PTR [rax]`），R_X86_64_64 读取 `.data` 三个 8 字节槽位为 `.quad 0x00402000 / 0x00402005 / 0x00402009`；目标指令 / 槽位整行背景高亮（`.text` 用 `bg-code/10`，`.data` 用 `bg-data/10`），目标 4 / 8 字节用 P 色。② 统一 S / A / P 颜色：`S` = code 青色、`A` = data 琥珀色、`P` = dyn 粉色；在 `重定位条目` 的 S/A/P 徽章、`代入公式` 的 token 与数值、3 格 P/S/A 字段、目标指令字节中使用同一组 `PART_CLASS`；条目卡片头部仅显示 width；公式阶段单独显示彩色公式与计算结果。测试断言更新为真实指令 / `.quad` 文本、目标行 `data-target="true"` 与背景类、P 色字节数量（4 / 4 / 8）以及 S/A/P 颜色类；`lint / typecheck / test`（37 文件 / 246 项）与 `build` 通过；Headless Firefox 1440 / 1280 / 1024 / 768 / 640 / 500px 无横向溢出（重定位 section 高 1092 / 1277 / 2578 / 2554 / 2598 / 2622px，指令行均无内部横向溢出）。
- **统一章节一级小节 eyebrow 为英文；重定位流程补充真实附近指令 / 数据（2026-12-26）**：① 按用户意见，把 CH03 / CH04 / CH05 / CH06 中中文一级小节 eyebrow 全部改为英文（编号 + 英文标题）：CH03 `02 · Source linkage`、`04 · Data & boundaries`、SourceMap eyebrow `Source map · pipeline.c`；CH04 `02 · Module puzzle`、`03 · Source to ELF`、`04 · Symbol resolution`、`05 · Relocation`；CH05 `02 · Walkthrough`、`03 · Layout sandbox`、`04 · Linker script vs version script`、`05 · Data & boundaries`、SourceMap `Source map · tiny.S`；CH06 `02 · Walkthrough`、`03 · Loading timeline & memory theater`、`04 · Page table & TLB`、`05 · Program headers`、`06 · Perspective lens`、`08 · Initial stack & auxv`、`09 · Data & boundaries`（页表小步骤 eyebrow 同步英文）；共享 `SourceMap` 默认 eyebrow 改为 `Source map`。更新相关测试断言与宪法 / README / PLAN；`docs/CONSTITUTION.md` 增补“一级小节 eyebrow 统一英文，标题 / 描述 / 正文中文”规则。② `RelocationFlow` 新增 `data: CalcLinkData` prop 与 `collectContext`：以真实 `calc.finals.calc.elf` / `bytes` 从补丁目标节截取上下文，PLT32 取 `start.o` `.text` 的 `e8 [0a 00 00 00]` 及邻接指令（P 前 4 B / 后 8 B）、PC32 取 `main.o` `.text` 的 `89 05 [e0 1f 00 00]` 及邻接指令、R_X86_64_64 取 `.data` 中 `names` 第一个 8 字节指针槽及相邻指针（`.data` 全 24 B），高亮补丁字节并显示起始地址 / 提示；每列“重定位条目”内新增 `附近指令 / 数据 · 真实 calc {section}` 面板与 `data-testid="relocation-context-{slug}"` / `data-highlighted-count`（4 / 4 / 8）。测试新增真实上下文断言（`e8 0a 00 00 00`、`89 05 e0 1f 00 00`、`00 20 40 00 00 00 00 00` 与高亮字节数）。`lint / typecheck / test`（37 文件 / 247 项）与 `build` 通过；Headless Firefox 1440 / 1280 / 1024 / 768 / 640 / 500px 无横向溢出（重定位 section 高 879 / 1034 / 2034 / 2034 / 2054 / 2117px，各滚动宽度均 ≤ 容器宽度；CH03 / CH05 / CH06 一级 eyebrow 已全部英文且 1280px 无横向溢出）。
- **CH04 简化小结、移除输出落点，并把重定位改为经典类型三列流程（2026-12-26）**：按用户意见：① 重写 `Chapter04Summary.tsx`（`06 · Wrap-up`）：标题改为 `小结：符号决议与重定位`，删除原三条链路大卡、`输出 ELF 里的落点` 六张卡、三条清单和布局对照数字；只保留 `summary-symbol`（强定义覆盖弱定义 / 只有弱定义 / 两个强定义及真实退出码）与 `summary-relocation`（`S + A − P` / `S + A`、8 条重定位数量、真实 `start.o PLT32 main` 与 `main.o PC32 calc_accumulator` 写入字节、`8 / 8` 真实字节校验）两张卡 + `/ch/05` CTA；`Chapter04Summary` props 精简为 `data / patches / realChecks`。② 删除 `Chapter04Page.tsx` 内旧 `PatchSection` / `ByteChips` / `PatchResult` / `RealPatchCheck` / `layout` / `calcElf` / `selectedPatchKey` 逐条交互工作台，新增 `RelocationFlow.tsx`（`05 · 重定位打补丁`）：以 `R_X86_64_PLT32`、`R_X86_64_PC32`、`R_X86_64_64` 各一条经典重定位为例，三列并列呈现 `重定位条目 → 代入公式（P / S / A）→ 写入真实 calc 小端字节` 竖向流程，直接使用 `realChecks` 的真实 `P / S / 值 / 字节` 与 `8 / 8` 校验；删除页面及组件中“教学 / 教学决议 / 教学布局”字样（`SymbolResolutionFlow` 的匹配提示也改为“决议结果与真实 … 一致”），同步调整 `symbol-flow` 测试断言。③ 测试重写重定位用例为三列流程与真实字节核对断言（PLT32 `0a 00 00 00`、PC32 `e0 1f 00 00`、abs64 8 字节、无“教学”字样、无旧 apply 按钮），小结用例改为两张总结卡与无落点 / 无清单断言；`waitForLab` 改为等待 `relocation-flow` 与 `patch-summary`。同步 `README.md` 第 4 章行与 `docs/CONSTITUTION.md` 第 4 章基准。`lint / typecheck / test`（37 文件 / 247 项）与 `build` 通过；Headless Firefox 1440 / 1280 / 1024 / 768 / 640 / 500px 无横向溢出（重定位 section 高 745 / 866 / 1753 / 1753 / 1773 / 1812px，总结 section 高 430 / 476 / 599 / 579 / 687 / 759px，重定位区无“教学”字样）。
- **CH04 改名“模块拼图 / 源码到 ELF”，符号决议改并列三列流程动画，并删除布局与数据边界小节（2026-12-26）**：按用户意见：① 小节 `03 · 四栏联动` 改名 `03 · 源码到 ELF`，标题改为 `源码到 ELF：calc 静态链接四栏对照`（同步 `OverviewSection`、`ModuleFlow` 的“下一节 03 源码到 ELF”、`aria-label`、测试与文档）；`02` 保持 `模块拼图`。② 重写 `SymbolResolutionSection` 为独立 `SymbolResolutionFlow.tsx`：移除情景切换按钮、对比表与单列真实面板，改为三种情况并列三联（`xl:grid-cols-3`，1280px 以下单列堆叠）流程动画卡片——`只有弱定义`（`weak.o · WEAK` → 弱定义被选中 → `calc_weak · WEAK · 退出码 11`）、`强定义覆盖弱定义`（`weak.o · WEAK` + `strong.o · GLOBAL` → 强定义获胜 / 胜出 `strong.o` → `calc_strong · GLOBAL · 退出码 22`）、`两个强定义`（`strong.o · GLOBAL` + `strong2.o · GLOBAL` → 多个强定义冲突 → 未生成可执行文件 · 退出码 1 + 真实 `multiple definition` 诊断）；每张卡片按“输入定义 → 链接器选择 → 最终输出”组织，两条连接线上用 `@framer-motion` 脉冲小圆点循环流动（延迟随列错开），`usePrefersReducedMotion` 下不渲染动画；卡片内含真实产物校验与完整命令；修复真实 `ld` 诊断取首行导致只显示 `/usr/bin/ld: ... in function` 的问题（改为优先取含 `multiple definition` 的一行）。③ 删除页面内 `LayoutSection`（原 `05 · 合并输入节与布局` 及其布局对照表 / 两栏节卡）；④ 删除 `BoundarySection.tsx`（原 `07 · 数据与边界`）；⑤ 小节顺延为 `01 Overview → 02 模块拼图 → 03 源码到 ELF → 04 强 / 弱符号决议 → 05 重定位打补丁 → 06 Wrap-up`，`PatchSection` 增加 `data-testid="patch-section"` 并改 eyebrow `05`，`Chapter04Summary` eyebrow 改 `06`；未使用的图标 / 模型 / 工具函数从 `Chapter04Page.tsx` 清理，`BoundarySection.tsx` 删除。测试重写强 / 弱符号用例为三列流程同时可见断言（含真实输出、决策与错误诊断），删除布局对照 / 边界 / 命令断言并加入旧布局与边界区块不存在断言，同步 `waitForLab` 与小节标题；`README.md` 第 4 章行与 `docs/CONSTITUTION.md` 第 4 章基准同步。`lint / typecheck / test`（37 文件 / 247 项）与 `build` 通过；Headless Firefox 1440 / 1280 / 1024 / 768 / 640 / 500px 无横向溢出（符号流程 section 高 776 / 917 / 1587，1440px 三卡片各 332px、1280px 各 278px；1024px 以下单列堆叠且卡片宽 603px）。
- **CH04 移除“输入顺序与 libcalc.a”实验区，并把 02 模块拼图改为不分步的静态三栏流程（2026-12-26）**：按用户意见，① 删除 `Chapter04Page.tsx` 的整个 `ArchiveSection`（原 `04 · 归档抽取与输入顺序`：正确 / 错误顺序 / `--whole-archive` 三情景、教学扫描轨迹、归档清单、真实 `calc.map` / stderr 对照）及相关同步状态 `archiveMode` / `useCallback` / `symbolNames` / `parseMapArchiveExtractions` / `ArchiveMode` 导入；归档抽取只作为 02 流程中的事实（`libcalc.a` 抽取需求 `mul.o`、跳过 `log.o`），真实 `bad_order` / `duplicate_strong` 情景仍保留在 07 数据与边界。② 删除 `LinkWalkthrough.tsx` 与 `usePrefersReducedMotion.ts`，新增 `ModuleFlow.tsx`（`02 · 模块拼图`）：静态三栏流程图同时展示真实输入模块及贡献片段（`start.o` / `main.o` / `add.o` / `libcalc.a(mul.o / log.o)`，不进入输出的 `log.o` 虚线显示）、链接器处理（符号决议唯一提供者、同名节合并地址 / 大小 / 来源模块、8 条重定位真实 8/8 / 教学 6/8 校验）、输出 `calc` 的 `.text` / `.rodata` / `.data` / `.bss` 节拼图片段与最终事实；无步骤按钮 / 播放 / 自动切换 / framer-motion 位移，所有关系同时可见。③ 小节顺延为 `01 Overview → 02 模块拼图 → 03 四栏联动 → 04 强 / 弱符号 → 05 合并输入节与布局 → 06 重定位打补丁 → 07 数据与边界 → 08 Wrap-up`，同步 `BoundarySection` / `Chapter04Summary` eyebrow、`OverviewSection` 说明与测试断言（移除归档实验 / 走查步骤 / reduced-motion 步骤用例，新增无分步控件与静态流程断言）。同步 `README.md` 第 4 章行与 `docs/CONSTITUTION.md` 第 4 章基准。`lint / typecheck / test`（37 文件 / 247 项）与 `build` 通过；Headless Firefox 1440 / 1280 / 1024 / 768 / 640 / 500px 无横向溢出（1440px 模块拼图 section 926px，窄屏纵向堆叠不溢出）。
- **CH04 重排为“01 Overview → 02 模块拼图走查 → 03 四栏联动 → 04–07 实验区 → 08 边界 → 09 Wrap-up”（2026-12-26）**：按用户意见重排 Overview / 走查 / 联动的整体到细节顺序。新增 `modulePuzzle.ts` 纯函数 `buildModulePuzzle`：从真实 `start.o` / `main.o` / `add.o` / `libcalc.a(mul.o)`、`calc.map`、`calc` 符号表与真实重定位校验派生模块卡片（定义 / 引用 / 抽取 / 跳过）、输出节拼图片段（`.text` 4 块 `_start 15 B / main 83 B / calc_add 24 B / calc_mul 53 B`、`.rodata` `"zero" / "one" / "two"` 13 B、`.data` `names` 24 B、`.bss` `calc_accumulator` 4 B 槽位总 8 B）、符号决议提供者与输出事实摘要。重写 `LinkWalkthrough`（保留 `02 · 逐行走查`）：改为 `LayoutGroup` + `motion` `layoutId` 模块拼图卡片动画，四步（输入与归档 / 符号决议 / 拼合节与布局 / 重定位与输出），拼图片段从模块卡片移入输出节槽位，新增播放 / 暂停 / 上一步 / 下一步 / 复位 / 四步按钮、底部阶段详情与 reduced-motion 禁用自动播放（`usePrefersReducedMotion`）；切换步骤保持同步 `04` 归档为 ok 与 `07` 选中 `calc_accumulator` 补丁。`OverviewSection` 精简为承接桥 / 输出事实条 / 读写卡；`CalcLineageWorkbench` 不再含顶部标题与汇总，移入新 `03 · 四栏联动` section，标题与 `calc-lineage-summary` 由 `SectionHeading` 承担；旧 03–08 依次顺延为 04 归档、05 符号、06 布局、07 补丁、08 边界、09 Wrap-up，并同步页面 / 测试 / 文案编号。测试更新：总览不再断言联动在 Overview 内；新走查断言模块 / 归档抽取 / 跳过 / 拼图块移动至输出槽 / 阶段同步 / 最终输出；新增 reduced-motion 手动步骤用例；四栏联动断言移至 `calc-lineage-section`；边界 / 小结编号更新。`lint / typecheck / test`（37 文件 / 249 项）与 `build` 通过；Headless Firefox 1440 / 1280 / 1024 / 768 / 640 / 500px 无横向溢出（1440px 走查 section 1087px、步骤区 795px，窄屏纵向堆叠不溢出）。同步 README 与工程宪法。
- **CH04 联动标题改名并移除重复的输出落点卡（2026-12-26）**：按用户意见，将 `CalcLineageWorkbench` 标题由“源码去向 · 静态链接四步联动”改为“静态链接四栏联动：从 calc 源码到 ELF”；删除 Overview 底部重复的“输出 ELF 里的落点”区块（标题 / “以真实 calc 为例：节头、符号表与 calc.map 读取”副标题 / “教学布局：4 个符号地址一致 · names / calc_accumulator 相差 +0x10” / 六张 `overview-output-*` 落点卡 / 底部说明）——这些信息已在四栏联动中展示；保留 `overview-calc-facts` 输出 `calc` 真实事实条与其他读写卡。清理 `OverviewSection` 未使用的 `compareLayout*` / `outputCards` / `TONE_*` / `fmtDelta` 等代码；测试更新标题与断言 `overview-output-sections` 不存在、页面不再出现“输出 ELF 里的落点” / “教学布局：4 个符号地址一致”；`lint / typecheck / test`（37 文件 / 248 项）与 `build` 通过；同步 README、工程宪法与 PLAN。
- **CH04 四栏联动取消缩进（2026-12-26）**：按用户意见移除第 2 栏 `ar` 下 `Elf64_Sym` 分组的 `ml-2 / pl-2 / border-l-2` 缩进，以及第 3 栏 `Elf64_Phdr` / `calc.map` 相对 `Elf64_Shdr` 的 `ml-3 / pl-2 / border-l-2` 缩进，各 ELF 结构块左缘对齐；保留节色左条（`Elf64_Shdr` 与同节 `Elf64_Phdr`、输出字节、`Elf64_Rela` 同色）、同名符号 chip、`Elf64_Rela` 的 `目标 .data` 与 `r_info` 符号名等无缩进关联方式。测试保持无箭头断言与节色 / 目标关系断言；`lint / typecheck / test`（37 文件 / 248 项）与 `build` 通过；Headless Firefox 1440–500px 无横向溢出。同步 README 与工程宪法。
- **CH04 四栏联动移除序号箭头，改用嵌套与同色归属（2026-12-26）**：按用户意见，撤销 `ColumnArrow` / `StructArrow` / `BlockSequence` 与所有 `data-testid="lineage-col-arrow-*"` / `data-struct-arrow` 序号箭头，恢复 `grid` 四栏（`md:grid-cols-2 xl:grid-cols-4`），不占用栏宽 / 高度；改用更直接的关联表达：①第 2 栏 `ar` 下将输入 / 输出 `Elf64_Sym` 用左侧缩进竖条分组，并在展示符号名的 `st_name` 使用相同蓝色 chip；②第 3 栏 `Elf64_Shdr` 带按节语义色的左边框（`.text` 青 / `.rodata` 绿 / `.data` 橙 / `.bss` 紫），其 `Elf64_Phdr` 与 `calc.map` 贡献缩进在同色左边框下，直观表达节 → 段 / 输入贡献归属；③第 4 栏输出字节块与每条 `Elf64_Rela` 使用目标节同色左边框，`Elf64_Rela` 副标题写明 `目标 .data` / `目标 .text`，`r_info` 附符号名（如 `#3 .rodata`、`#11 calc_accumulator`），与第 2 / 3 栏同名字段 / 色彩呼应；④顶部提示更新为“同名符号、节与地址以相同字段值对应，同色竖条表示所属节”。`ElfFields` 新增 `accentClass` 支持节色左条；测试删除箭头数量断言，新增无 `lineage-col-arrow-*` / 无 `data-struct-arrow`、节色左条（`.data` / `.bss` / `.text`）与 `Elf64_Rela` 目标节副标题 / 符号名断言；`lint / typecheck / test`（37 文件 / 248 项）与 `build` 通过；Headless Firefox 1440 / 1280 / 1024 / 768 / 640 / 500px 无横向溢出，1440px 四栏 246px × 728px、工作台高 925px。同步 README 与工程宪法。
- **CH04 四栏联动补充顺序箭头（2026-12-26）**：按用户意见，为四栏及各栏内 ELF 结构块补充带序号的流程箭头：`CalcLineageWorkbench` 外层由 grid 改为 `flex`（`xl:flex-row` 横向并排、窄屏纵向堆叠），相邻四栏之间插入 `ColumnArrow`（`data-testid="lineage-col-arrow-02/03/04"`，桌面显示 `→ + 目标序号` 圆角徽章，窄屏显示 `↓ + 序号` 徽章）；栏内新增 `BlockSequence` / `StructArrow`（`data-struct-arrow="1…n"`）在相邻结构块间自动插入向下箭头 + 局部序号：列 2 串联 `ar → Elf64_Sym(输入) → Elf64_Sym(输出)`，列 3 依次串联 `Elf64_Shdr → Elf64_Phdr → calc.map`（多节时继续编号），列 4 串联 `输出字节 → Elf64_Rela[0] → [1] → …`；`sh_flags` 改用去掉 `SHF_` 前缀的短名以适配箭头占位后的栏宽。测试补充四栏间 3 个箭头、列 2 / 列 3 / 列 4 内部箭头数量与顺序（names 为 2 / 5 / 3，log 为 2 / 0 / 1）断言；`lint / typecheck / test`（37 文件 / 248 项）与 `build` 通过；Headless Firefox 1440 / 1280 / 1024 / 768 / 640 / 500px 无横向溢出，1440px 四栏等宽等高（237px × 792px），工作台含箭头总高 989px；同步 README 与工程宪法。
- **CH04 四栏联动改用 ELF 结构字段表达（2026-12-26）**：按用户意见，将第 2–4 栏从说明性文字改为 ELF 数据结构的字段-值网格：第 2 栏 `ar`（`archive / member / action / satisfies / referenced_by / unused`）+ 输入 `.symtab` 与输出 `calc/.symtab` 的 `Elf64_Sym` 字段（`st_name / st_info / st_shndx / st_value / st_size / defined_in / reloc_from`，输入 / 输出 `st_info` 由真实 `bind/type` 合成，`st_shndx` 使用真实节索引）；第 3 栏 `Elf64_Shdr`（`sh_type / sh_flags / sh_addr / sh_offset / sh_size / sh_addralign`，标题带真实节号、教学基址与 Δ）+ `Elf64_Phdr`（`p_offset / p_vaddr / p_filesz / p_memsz / p_flags`，标题带 `PT_LOAD` 与 `p_align`）+ `calc.map` 贡献行；第 4 栏输出符号真实字节块与 `Elf64_Rela` 字段（`r_offset（真实 P）/ r_info（真实原始值、符号索引与类型名）/ r_addend / placeholder / teaching / real`，`SHT_NOBITS` 显示仅内存无文件字节）；`calcLineage.ts` 补读原始重定位条目（`info / symbolIndex / type`）、符号绑定与类型、节与程序头原始字段、真实 / 教学 P、S、A 和输出字节偏移；`CalcLineageWorkbench` 新增 `ElfFields` 字段网格。测试更新为断言结构字段值（`0x11（GLOBAL OBJECT）`、`.data #4`、`SHT_PROGBITS（1）`、`sh_offset 0x00002010`、`p_filesz`/`p_memsz`、`.bss` `SHT_NOBITS（8）`、`r_info 0x0000000300000001 → #3 R_X86_64_64`、`0x0000000b00000002 → #11 R_X86_64_PC32` 等）与文件标签 / 源码行联动；`lint / typecheck / test`（37 文件 / 248 项）与 `build` 通过；Headless Firefox 1440 / 1280 / 1024 / 768 / 640 / 500px 无横向溢出（1440px 工作台高 922px，四栏等高）。同步 README 与工程宪法。
- **CH04 Overview 源码去向与四步流水线改为四栏联动（2026-12-26）**：按用户意见参考 CH03 联动形式，将 `OverviewSection` 中 `SourceMap` 文件标签页与静态四步卡片合并为 `CalcLineageWorkbench`：四栏为 `01 源码与输入对象`（5 个真实 `src/calc/*.c|*.S` 文件标签、真实源码行号、选中行 / 文件联动，`.o` 定义 / 引用摘要）、`02 归档与符号决议`（`libcalc.a` 抽取 / 跳过详情、符号绑定与提供者、引用者、本对象引用）、`03 合并输入节与布局`（真实落点 / 段、教学 vs 真实基址差值、`calc.map` 合并贡献）、`04 应用重定位`（输出符号真实字节、重定位占位 / 教学 / 真实字节与匹配状态）；顶部显示当前源码项与 `8 条可写重定位 · 真实 8 / 8 · 教学 6 / 8` 汇总，底部注释随选中源码项变化。新增纯函数 `calcLineage.ts`（复用 `buildCalcSourceMaps`、`parseMapInputSections`、`buildCalcOutputFacts`、`compareLayoutSections`、`computeTeachingPatches` 数据，派生物件 / 归档 / 符号提供者 / 引用者 / 布局 / 补丁校验与真实字节，不写死地址）；`OverviewSection` 不再单独渲染 `SourceMap` / 旧四步卡片，保留 `overview-calc-facts`、读写卡、输出落点卡与第 2 / 3 / 5 章深链；页面把 `okLink` 传入 Overview。测试更新：总览断言新工作台四栏 / 汇总 / 真实文件源码；源码映射用例改为点击源码行（`calc_accumulator`）与文件标签（`start.S` / `add.c` / `mul.c` / `log.c`）联动断言，保留 `log.c` 归档跳过与未进入输出 ELF、`+0x10` 教学差值、真实 / 教学补丁字节；`lint / typecheck / test`（37 文件 / 248 项）与 `build` 通过；Headless Firefox 1440 / 1280 / 1024 / 768 / 640 / 500px 无页面 / 工作台横向溢出，1440px 四栏等高且工作台高 704px。同步 README、工程宪法（新增第 4 章基准并记录 SourceMap 复用例外）与 PLAN。
- **CH04 总—分—总重排：围绕 ELF 讲清静态链接的输入、决议、布局与重定位（2026-12-25，v1.0 review）**：把第 4 章重排为“01 Overview → 02 逐行走查 → 03 归档抽取与输入顺序 → 04 强 / 弱符号决议 → 05 合并输入节与布局 → 06 重定位打补丁 → 07 数据与边界 → 08 Wrap-up”。新增 `linkFacts.ts`（纯函数）：`buildCalcOutputFacts` 从真实 `calc` 读取节 / 符号 / 入口 / 程序头（`ET_EXEC`、`e_entry 0x401000`、`.text 0x401000/0xaf`、`.rodata 0x402000/0xd`、`.data 0x403010/0x18`、`.bss 0x403028/0x8` NOBITS、`.symtab 0x138`、4 个 `PT_LOAD`，RW 段 `filesz 0x18 / memsz 0x20`）；`compareLayoutSections` / `compareLayoutSymbols` 对照教学布局与真实 `calc`（`.text` / `.rodata` 差 0，`.data` / `.bss` 差 `+0x10`；`_start` / `main` / `calc_add` / `calc_mul` 4 个函数地址一致，`names` / `calc_accumulator` 差 `+0x10`）；`findFinalSymbol` / `findOutputSection` 供页面复用。新增 `OverviewSection.tsx`（01）：承接第 3 章 `.rela.text` 的 0 占位并说明本章用真实 `calc` 家族而非重新链接 `pipeline.o`，提供 `/ch/03` 与 `/ch/02?artifact=calc%2Fmain.o` 深链；四张阶段卡（读取输入与归档 → 符号决议 → 合并输入节与布局 → 应用重定位）；输出 `calc` 事实条；链接器“读什么 / 写什么”两卡；六张输出 ELF 落点卡（`.text` / `.rodata` / `.data` / `.bss` / `.symtab` / `.rela.*（输入）`）。新增 `LinkWalkthrough.tsx`（02，6 步：输入 → 归档 → 符号 → 合并 → 补丁 → 输出）：用真实 `calc` 数据展示 `start.o` / `main.o` / `add.o` / `libcalc.a` 的定义与引用、正确顺序抽取 `mul.o` 跳过 `log.o` 与错误顺序真实 `undefined reference to calc_mul`、`calc_weak`（WEAK / 退出码 11）/ `calc_strong`（GLOBAL / 22）/ `duplicate_strong`（退出码 1）、`calc.map` 的 `.text` 贡献（start.o +0x0、main.o +0xf、add.o +0x62、mul.o +0x7a）、真实与教学 `.data` / `.bss` 的 `+0x10`、`start.o PLT32 main −4` → `0a 00 00 00`、`main.o PC32 calc_accumulator` 教学 `d0 1f 00 00` vs 真实 `e0 1f 00 00`、3 条 `R_X86_64_64 .rodata`、真实字节校验 8 / 8 与教学 6 / 8，以及输出 `calc` 12136 B / `ET_EXEC` / 4 个 `PT_LOAD` / 退出码 126；步骤卡固定高度（≥1280px 460px、768–1279px 540px、640–767px 620px、<640px 820px）；切换步骤同步 03 归档情景（切回正确顺序）与 06 补丁选中行（第 5 步选中 `calc_accumulator` 补丁）。重构 `Chapter04Page.tsx`：`ArchiveMode` 与 `selectedPatchKey` 提升到 `StaticLinkLab` 受控，供走查同步；移除顶部大段声明与底部小字边界条，原四个实验区改为 `03`–`06` 并统一中文 / 中英混排 eyebrow；四个实验 section 的 `aria-labelledby`（原指向包住整块内容的 div）改为 `aria-label`；`PatchSection` 的 P / S / A / 写入值网格由 `sm:grid-cols-4` 改为 `xl:grid-cols-4`，修复 1024px 时地址 `dd` 超出单元格的问题（实测 1024px 无溢出）；`LayoutSection` 与 `PatchSection` 的教学 / 真实基址、差异符号与计数改由 `compareLayout*` / `findOutputSection` 推导，不再在 JSX 写死 `0x403000 / 0x403010` 与固定符号数；`ChapterHeader note` 精简。新增 `BoundarySection.tsx`（07）：说明真实 / 教学边界（`calc` 独立样本、固定教学基址 `.text 0x401000 / .rodata 0x402000 / .data 0x403000`、真实 `.data 0x403010` / `.bss 0x403028`、8 / 8 真实公式校验与 6 / 8 教学一致、迷你静态链接器覆盖范围）、真实运行退出码（calc 126 / calc_weak 11 / calc_strong 22 / calc_whole 126）、`bad_order` 与 `duplicate_strong` 命令与退出码、`readelf` / `objdump` / `ar` / `calc.map` 复验命令、14 条真实构建命令（`<details>`）与第 2 章 / 第 3 章深链。新增 `Chapter04Summary.tsx`（08）：三张链路卡（输入与归档 / 决议与布局 / 重定位与输出，含真实数字与重定位字节）、输出 ELF 落点汇总、三条清单（归档为什么看顺序 / 强 / 弱符号怎么选 / 重定位怎么写字节），并以“基址为什么是 0x401000 / 0x402000 / 0x403010、为什么 `.data` 高 0x10”自然引出第 5 章 CTA `/ch/05`（`data-testid="summary-to-ch05"`）。测试新增 `linkFacts.test.ts`（2 个真实输出 / 布局对照用例），`Chapter04Page.test.tsx` 新增 1 个总览 / 6 步走查同步 / 边界 / 小结 CTA 集成用例（共 4 个页面用例）；`lint / typecheck / test`（34 个文件 / 232 个测试）与 `build` 通过，首屏 JS 约 182.72 KB gzip。Headless Firefox 在 1440 / 1280 / 1024 / 768 / 640 / 500px 下页面、8 个 section 与子元素均无横向溢出，走查步骤卡高度逐断点恒定（460 / 540 / 620 / 820）且无内部溢出；实测 03 切到错误顺序后点击走查第 2 步会恢复正确顺序并成功抽取，第 5 步同步选中 `calc_accumulator` 补丁（`R_X86_64_PC32 · calc_accumulator − 0x4`），第 2 章 / 第 3 章 / 第 5 章深链正确，1024px 补丁参数卡片不再溢出。样本与 manifest 未改动。
- **CH03 复审修正与深链回归（2026-12-25，v1.0 review）**：复审 CH03 时修正四处表述 / 细节：① `BoundarySection` 将“`.o` 里 global_seed 与 call compute 仍是占位 0”限定为 `-O0`，并补充 `-O2` 中 `call compute` 被内联、只剩两条 `global_seed` 的 `PC32`，避免与 04 对比区矛盾；② “当前选择”无指令提示改为“这一行没有对应的 `.text` 指令：数据定义会进入 `.rodata` / `.data` 等数据节；宏定义、条件编译指令与空行也不会生成机器码”，与第 5 步数据走查呼应；③ 走查第 2 步 linemarker 示例改为 `# 1 "…/pipeline.c"`，不再暗示原始 `.i` 路径就是 `pipeline.c`；④ 总览“汇编”阶段卡右上角大小改为 `O0 4544 / O2 5920 B`，避免只显示 `4544 / 5920 B` 产生歧义。Headless Firefox 实测第 2 章深链 `/ch/02?artifact=pipeline%2Fpipeline_O0.o` 与 `pipeline_O2.o` 均可正常打开（文件地图 / 总览 / 装载视角 ET_REL 回退 / `.bss` 只读说明均存在、无页面溢出），CH03 总览与走查无溢出、步骤卡高度 460px；`lint / typecheck / test`（33 个文件 / 229 个测试）与 `build` 通过，首屏 JS 约 182.7 KB gzip。另将 `ComparePanel` 的 `aria-labelledby`（原先指向卡片容器，无障碍名称会读出整块内容）改为 `aria-label="-O0 与 -O2 对比"`；样本与 manifest 未改动。
- **工程宪法与维护入口固化（2026-12-25）**：新增 `docs/CONSTITUTION.md`，把此前口头与评审中反复强调的主旨、真实性边界、章节“总—分—总”规范、承接 / 收束 / 下一章 CTA、已确立的序章与第 1–3 章样式基准（含走查固定高度、自动滚动、地图键盘交互、PT_LOAD 叠层 / 图例、`.bss` 只读说明等）、2D / Three.js 约束、UI 与 README 禁忌（无内部开发标记、无 “Your route” / 进度、挑战模式唯一 `localStorage`）、样本目录契约、质量门禁与章节验收清单写入工程宪法；新增根目录 `AGENTS.md` 作为后续维护者 / 编码代理入口并指向宪法；`README.md` 项目结构与延伸阅读加入宪法与 AGENTS 链接（保持读者向，不含内部过程）。后续章节评审与实现以宪法为准，无需重复口头强调。
- **CH03 移除独立 02 逐行走查（2026-12-26）**：按用户意见，删除 `CompileWalkthrough.tsx`（helper 第 20 行 6 步 ValueTile 走查）及页面引用 / `WalkthroughSyncTarget` 同步函数；源码到 `.i` / `.s` / `.o` / 数据 / 重定位的对照由 `02 四栏联动`（默认锁定 L20 首条真实指令）与总览的 `pipeline.c` 源码去向面板承担。小节顺延为 `01 Overview → 02 四栏联动 → 03 -O0 vs -O2 → 04 数据与边界 → 05 Wrap-up`，同步 Overview / Boundary / Summary 的编号与说明、`README.md` 章节行、`docs/CONSTITUTION.md` 第 3 章基准与 CH03 测试（删除走查用例断言、断言 `compile-walkthrough` 不存在、`pipeline-workbench` 为 02 四栏、Wrap-up 为 05，并保留四栏点击 / 原始 .i / 优化切换 / 第 2 章深链用例）；`lint / typecheck / test` 与 `build` 通过。
- **CH03 总—分—总重排：围绕 ELF 讲清编译落点与重定位（2026-12-25，v1.0 review）**：把第 3 章重排为“01 Overview → 02 逐行走查 → 03 四栏联动 → 04 -O0 vs -O2 → 05 数据与边界 → 06 Wrap-up”（走查放在自由联动前，与第 2 章风格一致）。新增 `OverviewSection.tsx`：以“承接第 2 章”桥接 `.text` / `.rodata` / `.data` / `.bss` / `.symtab` / `.rela.text` 并深链 `/ch/02?artifact=pipeline%2Fpipeline_O0.o`；用四张阶段卡说明预处理 `gcc -E`（cpp）→ 编译 `gcc -S`（cc1）→ 汇编 `gcc -c`（as）→ 链接 `ld`（虚线“本章不执行”），标注真实产物大小；ET_REL 事实条列出 `e_type = ET_REL(1)`、`e_entry = 0`、`e_phoff = 0 / e_phnum = 0`、所有节 `sh_addr = 0`、22 个有效节；新增 `pipelinePlacement.ts`（纯函数 `buildPlacementFacts` / `findPlacedSymbol`）从真实 ELF 读取落点，并在“C 里的东西，在 ELF 里落到哪里？”卡片中展示：`.text` #1 148 B（helper @ 0x0 25 B、compute @ 0x19 61 B、main @ 0x56 62 B）、`.rodata` #5 14 B（banner，字节 `70 69 70 65 6c 69 6e 65 20 64 65 6d 6f 00`）、`.data` #3 4 B（global_seed，字节 `07 00 00 00`）、`.bss` #4 0 B（SHT_NOBITS）、`.symtab` #20 + `.strtab` #21 360 + 51 B（15 项条目含 0 号空项）、`.rela.text` #2 48 B（`R_X86_64_PC32 global_seed − 0x4 @ 0x47`、`R_X86_64_PLT32 compute − 0x4 @ 0x78`）、`.debug_*` 7 个节（不分配、不装载），并注明 `-O2` 的 `.text 28 B + .text.startup 14 B` 变化。新增 `CompileWalkthrough.tsx`（02，6 步：C 源码 → `.i` → `.s` → `.o` → 数据 → 重定位）：以真实 `-O0` helper 第 20 行为例，展示宏 `SCALE / BONUS → 3 / 5`、`.loc 1 20` 与 5 条 Intel 汇编、机器码字节 `8b 55 fc / 89 d0 / 01 c0 / 01 d0 / 83 c0 05`、helper 符号 25 B 与 ET_REL 状态、banner → `.rodata` / global_seed → `.data` / `.bss` 0 B / `.symtab` 登记、`global_seed` 的 PC32（占位 `8b 15 00 00 00 00`，偏移 0x47，addend −4）、`call compute` 的 PLT32（占位 `e8 00 00 00 00`，偏移 0x78，addend −4）与 `call helper` 无需重定位（`e8 cc ff ff ff`）的对照；步骤切换同步 03 四栏选中态并切回 `-O0`（步骤 4 锁定 L20 首条指令、步骤 5 选中 L15、步骤 6 选中 L26 与 global_seed 指令）；步骤卡固定高度 `min-h-[820px] sm:min-h-[590px] md:min-h-[540px] xl:min-h-[460px]`，各断点步间高度一致。四栏联动改为 `03 · 四栏联动` 并压缩顶部声明：列标题由 01–04 编号改为阶段名（C 源码 / 预处理 .i / 编译 .s / 汇编 .o），消除与对比区重复的“04”；新增 `scrollSync.ts`（`centeredScrollTop` / `revealInContainer`），选择变化时在各列自己的滚动容器内把选中行居中而不滚动页面；初始锁定 L20 首条真实指令（`mov edx, DWORD PTR [rbp-0x4]`，字节 `8b 55 fc`），取消锁定时在“当前选择”右卡列出该行对应的 `.o` 指令列表可点击锁定；原始 `.i` 模式新增 linemarker 解释并标记活动行；`.o` 列新增“在第 2 章文件地图查看此 .o”深链（随 `-O0` / `-O2` 切换）。`ComparePanel` 修正“右侧真实产物”文案，补全真实重定位明细（`-O0`：PC32 global_seed + PLT32 compute；`-O2`：两条 PC32 global_seed × 2，PLT32 消失、main 进入 `.text.startup`）、文本节拆分（148 B → 42 B = `.text 28 B + .text.startup 14 B`）与 `.s` 行数提醒（`-O0` 605 行 / 8877 B，`-O2` 922 行 / 13260 B，因 `.loc` 与调试信息更多，不代表代码更大）。新增 `BoundarySection.tsx`（05）：说明独立样本与第 10 章 `hello.c` 的区别、共用 `pipeline.i` 的前提（真实 `-O2` 会定义 `__OPTIMIZE__`，本样本未使用）、`.s` / `.o` 分别由 `gcc -S` / `gcc -c` 直接生成、`-g` 的 `.loc` / `.cfi` / `.debug_*`、linemarker 构建机路径；给出 5 条真实构建命令（`<details>`，含 `<repo>` 占位说明）、`readelf -h -S -s -r` / `objdump -dr -M intel` 自查命令，并修正“第 4 章由链接器打补丁”的表述为第 4 章用真实 `calc` 链接实验演示 `S + A − P` 回填（不是重新链接 `pipeline.o`）。新增 `Chapter03Summary.tsx`（06）：三张链路卡（预处理 / 编译 / 汇编，含真实指令数、函数符号数、节大小）、`pipeline_O0.o` 落点汇总、三条清单（宏去哪了 / 代码和数据去哪了 / 为什么 `.o` 里还有 0），并以“编译器和汇编器停在 `.o`，`.rela.text` 只留下施工单”自然引出第 4 章静态链接 CTA（`/ch/04`，`data-testid="summary-to-ch04"`）。共享组件 `WalkthroughUi.tsx` 由 `chapter02/` 移到 `src/components/`（更新第 2 章两处引用）；`PipelineStats` 增加 `textSectionSizes` 与 `relocationDetails`。测试新增 `pipelinePlacement.test.ts`（2 个真实 `.o` 落点用例）与 `scrollSync.test.ts`（2 个居中滚动用例），扩展 `pipelineModel.test.ts` 与 `Chapter03Page.test.tsx`（共 4 个集成用例，覆盖总览、6 步走查同步、对比事实、边界命令、小结 CTA、初始指令锁定、关联指令列表、原始 `.i` linemarker 与第 2 章深链）；`lint / typecheck / test`（33 个文件 / 229 个测试）与 `build` 通过，首屏 JS 约 182.7 KB gzip。Headless Firefox 在 1440 / 1280 / 1024 / 768 / 640 / 500px 下页面、总览、走查、四栏、对比、边界与小结均无横向溢出，走查步骤卡高度逐断点恒定（460 / 540 / 590 / 820）且无内部溢出；实测点击 L34 时 `.i` / `.s` / `.o` 目标行均滚入各自视口（`scrollTop` 261 / 1329 / 2153），走查步骤切换正确同步选中态并在 `-O2` 下自动切回 `-O0`，第 2 章与第 4 章深链正确；移动端标签页 / 粘性摘要按用户要求暂不做。
- **CH02 文件地图交互与 .bss 说明调整（2026-12-25，v1.0 review）**：`FileMap` 修复 PT_LOAD 文件叠层文字溢出：滚动视图内保留按真实文件偏移对齐的无文字色带（`segment-overlay`，`data-load-segment` 仍保留点击、`data-active`、`data-selected`），其下新增两列全宽背景图例卡片 `pt-load-legend`（`data-load-legend`），完整容纳 `PT_LOAD[i] · 权限 · offset / filesz / memsz · vaddr / +N B 仅内存` 文本，不再出现标签跑出彩色背景的问题。缩放交互由 1×/2×/4× 固定按钮改为类 profiler 的连续控制：聚焦或点击地图后 `W` / `S` 以 1.5 倍步进在 1×–32× 间缩放（以视口中心为锚点，`useLayoutEffect` 重设 scrollLeft），`A` / `D` 按视口宽度 20%（最小 120px）左右移动；保留 − / + 按钮、复位按钮（回到 1× 且 scrollLeft = 0）、当前缩放读数与键盘提示，偏移轴改为 8 等分刻度；仅在选中对象变化时自动滚动到选中节（键盘缩放不再回中），输入框 / 下拉框 / 文本域内不拦截按键，滚动区域可聚焦并带 `aria-label` 与 focus-visible 样式。`BssLab` 移除 `bss-extra-slider` 滑杆、重置按钮与模拟追加逻辑，改为只读说明面板：三张真实数字卡（磁盘 ELF、.bss 占磁盘 0 B、.bss 占内存 N B）、`PT_LOAD[i]` 真实组成条（p_filesz 与 p_memsz − p_filesz 差值的全宽堆叠条及真实数值）、历史卡（BSS 通常源自 1950 年代 IBM 704 汇编器伪指令 Block Started by Symbol，ELF 编码为 SHT_NOBITS 且 sh_offset 仅占位）与作用卡（为未初始化或初值为 0 的全局 / 静态变量预留内存，只记 sh_size，装载器按 PT_LOAD 的 memsz − filesz 清零，与 .data 同属可写段）以及 readelf -S / readelf -l 自查提示；章节小节名由 `06 · .bss lab` 改为 `06 · .bss`「文件里不存内容的数据段：.bss 的来历与作用」。测试更新 .bss 用例（无滑杆 / 重置按钮 / 教学模拟文案，断言历史与真实 PT_LOAD 数字）并新增 1 个文件地图用例（固定倍数按钮移除、叠层无文字、图例 4 张卡片文本与透镜联动、W / S 连续缩放与中心锚定、A / D 平移、− / + 与复位）；`lint / typecheck / test`（31 个文件 / 223 个测试）与 `build` 通过，首屏 JS 约 182.6 KB gzip。Headless Firefox 在 1440 / 1280 / 1024 / 768 / 640 / 500px 下页面、地图、图例与卡片均无溢出，`.bss` 面板无输入控件；实测 W×2 → 2.25×（中心锚定 scrollLeft 252 → 630）、D×2 前进 240px、A 回退 120px、S 缩回 1.5×、复位回 1× 且 scrollLeft = 0，下拉框聚焦时按 W 不触发，点击筛选后按 W 生效，ET_REL 样本无叠层 / 图例且 .bss 面板仍只读。\n- **CH02 总—分—总重排：先分清节与段，再沿 ELF 头走链接 / 装载视角（2026-12-25，v1.0 review）**：把第 2 章重排为“01 总览 → 02 链接视角 → 03 装载视角 → 04 文件地图 → 05 视角透镜 → 06 .bss lab → 07 符号与重定位 → 08 小结”。新增 `OverviewSection.tsx`：先用两张定义卡说明节（链接视图，e_shoff，读者为编译器 / 链接器 / 调试器）与段（执行视图，e_phoff，读者为内核 execve / ld.so），再列出 8 类常见节（.text / .rodata / .data / .bss / .symtab·.dynsym / .rela.* / .dynamic / .debug_*）与 6 类常见段（PT_LOAD / PT_INTERP / PT_DYNAMIC / PT_NOTE / PT_GNU_STACK / PT_GNU_RELRO）的作用与去向，末尾用当前真实样本给出“节与段不是一一对应”的实例（如 hello_pie 的 PT_LOAD[3] 同时覆盖 .init / .plt / .plt.got / .plt.sec / .text / .fini；ET_REL 显示无程序头表）。新增 `walkthroughModel.ts`（纯函数）：`buildLinkWalkthrough()` 从 e_shoff / e_shentsize / e_shnum / e_shstrndx 计算目标节头位置、sh_name 到 .shstrtab 的绝对偏移与原始字节、文件范围、sh_addr / sh_flags、sh_link / sh_info、修补该节的重定位节与已定义符号；`buildLoadWalkthrough()` 从 e_phoff / e_phentsize / e_phnum 与 e_entry（共享库回退 .text 起始）定位 PT_LOAD，计算段内偏移、文件偏移、目标处真实字节、p_filesz→p_memsz 映射与对齐校验、PT_INTERP / PT_DYNAMIC 与 .bss 零填充尾部，ET_REL 返回 null。新增 `LinkViewWalkthrough.tsx`（02，默认 .text，可切 .data；5 步：ELF 头 → 节头表项 → 读名字 → 内容与地址 → 关联节；步骤切换同步下方视角透镜并选中节）与 `LoadViewWalkthrough.tsx`（03，5 步：ELF 头 → 找 PT_LOAD → 映射规则 → 反推偏移 → 零填充尾部；持久展示当前文件全部 PT_LOAD 表并可点击同步透镜；ET_REL 显示说明与“切到 hello_pie 看装载视角”按钮）；两者底部均提示其余节 / 段按同一套路查阅 gABI 4.1 Ch.4 / Ch.5 或 readelf，并固定步骤区高度（≥1280px 362px、768–1279px 432px、640–767px 518px、<640px 700px，步间高度一致）。新增 `Chapter02Summary.tsx`（08）：并排归纳链接视角与装载视角两条路线、三条判断清单（字节在哪 / 内存在哪 / 和谁有关），随后以“.text 的指令来自编译器”自然引出第 3 章编译流水线 CTA（`/ch/03`）。原有 FileMap / LensPanel / BssLab / SymbolRelocationPanel 保留为 04–07 动手对照区，数据与边界说明移至小结之前。测试新增 `walkthroughModel.test.ts`（11 个用例，覆盖 hello_pie .text/.data、hello.o ET_REL、calc/main.o .data、runtime.debug NOBITS、libgreet.so.1、tiny_flat、runtime.debug 装载边界）与第 2 章页面 2 个集成用例（覆盖总览、两个走查、PT_LOAD 表联动、ET_REL 切换与小结 CTA）；`lint / typecheck / test`（31 个文件 / 222 个测试）与 `build` 通过，首屏 JS 约 180.2 KB gzip（预算 ≤ 200 KB）。Headless Firefox 在 1440 / 1280 / 1024 / 768 / 640 / 600 / 500px 下无页面级横向溢出，两个走查的步骤切换高度逐断点一致、无内部溢出；500px 截图检查总览 / 链接 / 装载排布正常。\n- **README 面向读者重写（2026-12-25，v1.0 review）**：重写根目录 `README.md`，去掉内部里程碑（M0–M6）、开发阶段、当前状态、实现备注、发布与实测流水记录；改为按“项目简介 / 项目意图 / 内容结构（序章 + 10 章表）/ 真实样本与规范附件 / 项目结构 / 设计约定 / 本地运行 / 静态部署 / 重新生成与校验样本 / 延伸阅读”组织，保留真实样本规模、下载附件、设计边界与常用命令等对读者有用的信息。代码与测试未变。

---

## 8. 方案评估：取舍、风险与边界

### 8.1 关键取舍

| 议题 | 备选方案 | 选择 | 理由 |
| --- | --- | --- | --- |
| 2D 还是全 3D | 全 Three.js / 纯 2D / 混合 | **2D 为主，Three.js 只做内存与总线场景** | 文本、字节、表格用 2D 最清晰、可访问、易测试；3D 留给“空间关系 + 流动感”真正有价值的地方，避免炫技拖累性能和可读性 |
| 真实编译还是预构建 | 浏览器内 WASM 编译器 / 预构建真实产物 + 回放 | **预构建 + 版本锁定** | 浏览器内编译体积大、慢且会分散重点；预构建产物可完全真实、可复现、可校验。后续若确需“改代码看结果”，再评估远程编译服务或 WASM 子集 |
| 真实虚拟机还是教学模拟 | 浏览器内 x86 模拟器 / 教学模拟 | **教学模拟** | 全系统模拟过重且会掩盖 ELF 概念；模拟层保留真实 ELF 字段/地址关系，同时明确标注合成部分 |
| 支持架构 | 多架构同时 / x86-64 优先 | **x86-64 优先** | 与《程序员的自我修养》和 Linux 服务器/桌面主流一致；psABI 成熟；解析器结构预留后续扩展 ARM64/ELF32 的空间 |
| 视角组织 | 只做“文件 / 运行”两栏 / 显式多视角透镜 | **以 section/segment 为骨架的多视角透镜** | section 给链接器/调试器，segment 给内核/动态链接器；不把同一文件的不同读法混成一张图，也不拆成互不关联的章节 |
| 链接控制脚本 | 只提概念 / 浏览器内运行完整 ld / 真实脚本产物 + 教学沙盘子集 | **真实脚本产物 + 教学沙盘子集** | 链接脚本是布局与段的来源，值得独立一章；浏览器内跑 GNU ld 不现实，用预置真实变体校验沙盘，既准确又可交互 |
| 数据来源 | 手工写示例数据 / 解析真实文件 | **解析真实文件 + 工具链注释** | 避免“教学数据与真实 ELF 不符”；解析器本身也可测试、可复用 |
| 部署形态 | 前后端 / 纯静态 | **纯静态、无后端** | 成本低、易部署、上传文件不出浏览器，隐私友好 |

### 8.2 主要风险与应对

| 风险 | 影响 | 应对 |
| --- | --- | --- |
| 规范/工具链版本漂移 | 文案、截图、二进制行为对不上 | 固定容器与示例清单；所有命令写入 `manifest.json`；章节标注参考版本；升级工具链作为显式任务重新生成并跑 golden tests |
| 简化流程被误认为真实 | 学到错误心智模型 | 三级标签（真实产物/参考实现/教学模拟）；关键简化点旁直接说明；复杂步骤优先展示真实字段，再讲简化流程 |
| glibc 内部细节随版本变化 | 动态链接/启动流程讲解过时 | 只把 `_start→__libc_start_main→main` 等稳定骨架写成主线，内部函数名和优化路径标为“参考实现”；不逐指令模拟 glibc |
| 链接脚本方言差异 | GNU ld 与 lld/不同版本对脚本子集支持不同，沙盘结果与实际不符 | 以清单中的 GNU ld 版本为准；预置脚本变体全部真实构建并用 `readelf -S -l`/`ld -Map` 校验；沙盘只支持声明的子集并明确标注；不承诺任意脚本兼容 |
| SONAME/搜索路径的发行版差异 | 搜索顺序、默认目录、`ld.so.cache`、setuid 行为被误解 | 以固定容器 glibc 为参考并记录版本；区分稳定规则与特例；构建期开发符号链接与运行期实际文件都展示；用真实 `ld.so` 输出验证关键情景 |
| 多视角联动不一致 | 同一对象在不同视图指向不同节/段/槽位 | 统一由 `elf-core` 的 section/program header 索引与 symbol/reloc id 派生视图模型；共享对象 id；加入跨视角高亮一致性测试 |
| 3D 性能与移动端体验 | 卡顿、耗电、低端机不可用 | Three.js 懒加载、实例化、按需渲染、DPR 上限；2D 等价降级；性能预算纳入验收 |
| 范围膨胀 | 无限加特性，主线做不完 | 明确 v1 非目标；可选扩展（`.ko`、core、eBPF、AArch64、远程编译）单列，不阻塞 M0–M6；链接脚本只做教学子集；里程碑门禁 |
| 本机缺少 Linux 工具链 | 示例产物难生成 | 已采用 **Colima（`vz`）+ Ubuntu 24.04 容器**（见 2.3，已验证）：容器内真实 GCC/binutils/glibc 构建并校验，Colima VM 提供真实 Linux 内核跑运行时实验；产物与清单提交，日常开发消费静态产物；CI 用同一 Dockerfile 复验。`.ko` 等内核相关验证不放入容器 |
| 不可信上传文件 | 解析崩溃、内存占用 | 边界检查、结构化错误、BigInt 安全转换、Web Worker、文件大小限制、优先测试畸形输入；不执行上传文件中的任何代码 |
| 内容版权 | 侵权风险 | 只参考规范、man-pages、工具文档与书籍的章节思路；图表、动画、文案全部原创；参考链接集中列出 |

### 8.3 方案结论

方案在教学目标、真实性和前端可实现性之间取得了较好的平衡：**真实 ELF 产物保证“讲的是真的”，多视角透镜保证“不同读者看到的结构不混在一起”，确定性快照状态机保证“动画讲得准”，混合 2D/3D 保证“看得懂、跑得动”**。最大风险不是前端技术，而是内容准确性与范围控制；因此里程碑中把解析器 golden tests、示例版本清单、真实 `ld`/`ld.so` 对照和内容标签作为硬性退出标准。

---

## 9. 当前进展与下一步

**v1.0 逐章评审进度（截至 2026-12-26）**

- **已完成复审与修复**：序章、第 1–6 章；其中第 5 章按用户第二轮意见二次重构，第 1–4 章补齐“源码 → 节 → 段”映射。关键本地提交：`13103c6`、`8d73948`、`f09d0ff`、`8e5354e`、`baabdd2`、`6d58ea3`、`ae08433`、`19c0f0a`、`a556972`（最新）。
- **最近完成（2026-12-26，`a556972`）**：第 5 章收束为“一份真实源码 `tiny.S` + 一份真实脚本 `link_flat.ld` → `tiny_flat`”，新增共享 `SourceMap`、`ScriptFlowDemo`、`ScriptExplorer`、`LayoutFlowPlayer`，版本脚本对照表与页脚标准规范下载收口；第 1–4 章补齐真实源码 → 节 / 段 / 地址映射；`docs/CONSTITUTION.md` 新增“案例源码必须贴出并对应到 ELF”的强制要求。详见上方对应条目。
- **质量门禁**：`npm run lint`、`npm run typecheck`、`npm test`（37 个测试文件 / 247 个测试）、`npm run build` 全部通过；首屏 JS 约 189.21 KB gzip（≤200 KB 预算），`Chapter05Page` 约 25.82 KB gzip，Three.js 仍为独立懒加载 chunk。Headless Firefox 在 1440 / 1280 / 1024 / 768 / 640 / 500px 验证第 1–5 章无页面 / 面板横向溢出，第 5 章走查步骤卡高度逐断点恒定（570 / 710 / 740 / 980），源码行 / 卡片双向选中、走查 ↔ 脚本特性高亮同步、布局流程播放与 reduced-motion 均正常。
- **样本状态**：`public/samples/` 与 `public/samples/manifest.json` 未改动；`samples:verify` 本轮未重跑（仅 UI / 文档改动）。
- **Git 状态**：本次进度文档提交后工作树保持干净；`main` 领先 `origin/main` 9 个提交，尚未推送（仅在用户明确要求时推送）。
- **下一步**：继续按宪法 review 第 7 章《动态链接：第一次调用 puts 与 SONAME 链》，并在后续章节复审时落实“案例源码 → 节 / 段”要求。

**M0–M6 全部完成（2026-12-25，v1.0 正式版）**：M0 交付 Linux 验证环境、工程壳、首批真实样本、`manifest.json`、`verify.mjs` 与 CI；M1 交付完整只读 ELF 解析器、扩展 golden facts、序章、第 1–2 章交互、视角透镜、符号/重定位追踪与本地学习进度；M2 交付第 3–5 章交互（编译流水线四栏回放、静态链接工作台、链接脚本布局沙盘）、`calc` 弱/强符号与归档顺序情景、`tiny` 合并/溢出/LMA 变体；M3 交付第 6 章“装载与内存剧场”（`loaderModel` 纯函数装载模拟、execve 时间线、2D SVG 默认视图 + 懒加载 Three.js 3D 场景、4 级页表/TLB/缺页/保护错误实验室、section↔segment↔映射透镜、PIE/ASLR 四情景对比、auxv 与初始栈视图、路由级代码拆分）；M4 交付第 7 章“动态链接与 SONAME 链”（PLT/GOT 电话交换台、SONAME 档案链、真实 ld.so 搜索路径矩阵、符号版本实验、dlopen/LD_DEBUG/IFUNC 扩展卡片）与 greet 家族 10 个新 ELF + 1 个文本产物 + 23 条真实运行实验；M5 交付第 8 章“运行时接力”（`runtimeModel`、`RuntimeRelay` 时间线、`TlsLab` 双线程副本与 IE/GD 真实证据、vDSO/syscall 卡片与小测）与第 9 章“安全、调试与 ELF 家族”（`secModel`、`HardeningDashboard` 证据链、`StripLab` 与 `.gnu_debuglink` CRC32、`ElfFamilyGallery`、`SafetyCards`），以及 `greet_hardened` 与 `runtime` 家族 6 个新 ELF、778 项容器校验与 180 个前端测试（详见 2.3、5.1 与第 7 节进展）。M6 交付第 10 章“综合实验室”（`capstoneModel` 15 站总时间线、`LifeTimeline` 文件/地址空间/调用栈三联面板与 6 视角透镜、`FreeExplorer` 本地 ELF 上传/内置样本五透镜、`ChallengeMode` 13+2 挑战与 localStorage 进度、`CheatSheet` 命令速查与规范链接、Worker 本地解析）；未新增样本，778 项容器校验与 manifest 哈希保持不变；29 个测试文件 / 202 个前端测试通过；Headless Firefox 1440/500 与真实 1.01 MiB Worker 上传验证通过。当前 `npm run dev` 即可在真实产物上体验序章与第 1–10 章全部内容。

**当前进展（2026-12-25，M5 完成）**

- **M6 综合实验室与发布（第 10 章）**：
  - **总时间线模型**（`src/features/chapter10/capstoneModel.ts`，纯函数）：从真实 `hello.c`、`pipeline.i`/`pipeline_O0.s`、`hello.o`、`tiny_flat`/`link_flat.ld`、`hello_pie` 与真实 `run`（stdout `Hello from ELF!`、exitCode 0）生成 **15 站**：`source → compile → object → layout → link → elf → load → dynamic → start → init → main → exit → security → debug → review`。真实事实链：`hello.o` ET_REL、`.rela.text` 的 `R_X86_64_PC32 .rodata`（偏移 0xb）与 `R_X86_64_PLT32 puts`（偏移 0x13）；`tiny_flat` 的 3 个 PT_LOAD 与 `.data` VMA = LMA = `0x402000`；`hello_pie` 4 个 PT_LOAD（R/RX/R/RW）、e_entry `0x1060`、`.bss` NOBITS（memsz 0x260 > filesz 0x258）；装载步骤把 RVA 映射到固定演示基址 `0x555555554000`（→ 入口 `0x555555555060`，标教学模拟）；动态步骤核对 `DT_NEEDED libc.so.6`、`BIND_NOW`、`NOW|PIE`、`.plt.sec 0x1050` 字节 `f3 0f 1e fa ff 25 76 2f 00 00`、`.rela.plt` `R_X86_64_JUMP_SLOT puts@GLIBC_2.2.5 @ GOT 0x3fd0`、GOT 文件初值 `0x1030`（`.plt` push 0 桩）、main 调用点 `0x115b: e8 f0 fe ff ff`；`_start` 的 `lea rdi → main 0x1149`、GOT `0x3fd8 → __libc_start_main@GLIBC_2.34`、hlt `0x1085`；`.init_array 0x3db8 → frame_dummy 0x1140`、`.fini_array 0x3dc0 → __do_global_dtors_aux 0x1100`（`R_X86_64_RELATIVE`）、`DT_INIT 0x1000`、`DT_FINI 0x1168`；加固步骤复用 `analyzeHardening(hello_pie)`（PIE/NX/full RELRO/W^X/CET IBT+SHSTK 通过，Canary/FORTIFY 未命中，Build ID `11058ccc…`）；调试步骤核对 `.symtab` 36 项、`.dynsym` 7 项、6 个 `.debug_*`。每站带 `layer`、`layerNote`、`realBasis`、`chapterHref`、`chapterPrompt`、文件/地址/调用栈三联面板、6 个视角透镜说明、累计 stdout 与本步新增输出；glibc 内部流程与固定基址逐项标注。
  - **总时间线 UI**（`LifeTimeline.tsx`）：阶段色带、15 个步骤点、上一步/下一步/播放/暂停/重置、键盘 `←/→/Home/End`、reduced-motion 禁用自动播放；当前事件卡片标出层（真实 ELF 数据 / 真实数据 + 参考 / 模拟 / 参考实现 / 教学模拟）、真实依据、章节链接与章节提示；6 个透镜按钮切换强调面板（文件/链接器 → 文件；装载器 → 地址空间；动态链接器 → 文件+地址；运行时 → 调用栈；安全/调试 → 文件+调用栈）并更新当前透镜说明；三联面板同步显示真实行、chips、代码/字节、映射、帧与寄存器；累计 stdout 面板高亮本步新增输出；最后回望站提供“去自由探索 / 去挑战模式”按钮。
  - **自由探索模型与 Worker**（`uploadModel.ts` / `elfParse.worker.ts` / `workerClient.ts`）：`preflightElfUpload` 对 >64 MB、空文件、过短、非 ELF、ELF32（`EI_CLASS=1`）、大端（`ELFDATA2MSB`）、其它架构（如 `EM_AARCH64`）返回 `code/title/message/hint/bytesHex` 结构化中文提示；通过后 `buildUploadAnalysis` 复用 `parseElf()`、`summarizeDynamic`、`versionNeeds/versionDefs/dynVersionRows`、`buildFamilyCards` 与 `analyzeHardening`，输出可结构化克隆的视图（头字段+原始字节、前 64 字节、节表（SHT_NOBITS 偏移显示 `—`）、程序头（权限 r/w/x 与 memsz−filesz 提示）、符号表（dynsym 在前，cap 240，保留版本）、重定位（cap 220，空符号显示 `—`）、动态段（SONAME/NEEDED/RUNPATH/RPATH/BIND_NOW/标签表）、版本 needs/defs/行数、notes（Build ID/ABI/GNU property）、加固报告、家族分类与警告）。`analyzeElfUpload` 对 ≤1 MB 或 `Worker` 不可用的情况在主线程解析；>1 MB 创建同源 module Worker 并转移字节副本，Worker 失败/报错回退主线程，解析完成或失败后立即 `terminate`；`resetSamplesCache` 仍覆盖所有真实样本读取。
  - **自由探索 UI**（`FreeExplorer.tsx`）：拖拽/文件选择上传本地 ELF（`accept=.elf/.o/.so/.bin/.out/.debug`）、8 个内置真实样本按钮（`greet_hardened`、`hello_pie`、`greet_lazy`、`runtime`、`libtls.so.1`、`runtime.debug`、`hello.o`、`tiny_flat`）、解析状态（主线程 / Web Worker + 耗时）、隐私与范围声明（仅 `File.arrayBuffer()` 本地解析、不上传、不执行）；五个视角透镜（文件/头部、节/符号/重定位、段·装载器、动态段/版本、安全/加固 + Notes），符号名实时过滤；错误面板含错误码、前 16 字节、中文提示与恢复指引，切内置样本即可恢复；请求序号防止快速连续选择时旧解析结果覆盖新选择；上传成功并打开“安全 / 加固”透镜时回调父级完成任务。
  - **挑战模式**（`challengeModel.ts` / `ChallengeMode.tsx`）：**13 道选择题 + 2 个操作任务 = 15 项**。选择题覆盖节/段、`.bss`、`hello.o` 的 `R_X86_64_PLT32 puts`、`tiny_flat` `.data` VMA/LMA、`-T` vs `--version-script`、`greet` GOT `0x3fc0` + `.plt.sec 0x1070`、SONAME/NEEDED 与符号链接、PIE + ASLR、`R_X86_64_RELATIVE` 计算（`0x555555554000 + 0x1140 = 0x555555555140`）、`_start` 的 `rdi`、`runtime` 初始化顺序、`greet_hardened` FORTIFY 证据、`strip --strip-all` 保留 `.dynsym`；每题带 4 选项、解释、章节链接与可选时间线步骤跳转。操作任务为“走到总时间线的装载站”和“在自由探索解析 ELF 并打开安全/加固透镜”，由真实操作自动完成。UI 逐题导航（对/错/未作答状态）、选项可重试、`role=status` 反馈、答错可回看章节或跳到时间线步骤、`localStorage` `elf-anim:challenge:v1` 持久化（读取时清洗非法值）、重置与全完成提示。
  - **命令速查与规范**（`cheatData.ts` / `CheatSheet.tsx`）：6 组真实样本命令（`readelf`、`objdump`、`nm`、`ldd`/`ldconfig`、`strace`、`strip`/`objcopy`/`gdb`），`ldd` 条目明确提示可能以 `LD_TRACE_LOADED_OBJECTS` 触发执行、不可信样本优先 `readelf -d`；8 条规范/手册外链（gABI 4.1、x86-64 psABI、elf(5)、ld.so(8)、GNU ld Scripts、GNU binutils、ldd(1)、strace(1)、GDB）。
  - **路由与集成**：`ch/10` 路由级懒加载（`App.tsx`）；`readyChapterIds` 扩为 `00–10`（11 个单元全部就绪）；侧栏 `M6 · 综合与发布`、页脚 `v1.0 正式版 · M0–M6 全部上线`；序章 10 站旅程 / 文案 / 快捷键同步；首页统计改为 11 个可交互章节（00–10）并更新介绍；第 9 章 → 第 10 章导航不再标“规划中”；`index.html` 描述更新。构建产物：首屏 `index` 496.62 KB raw / **160.69 KB gzip**（≤200 KB 预算）、`Chapter10Page` 143.80 KB raw / 53.99 KB gzip、`elfParse.worker` 47.55 KB raw、共享 `runtimeModel` / `dynModel` / `secModel` 25.93 / 16.51 / 13.78 KB raw（11.33 / 7.56 / 7.07 KB gzip）、CSS 49.84 KB raw / 9.68 KB gzip、3D chunk 138.95 KB gzip。
  - **测试与质量**：新增 `capstoneModel.test.ts` 3 个（15 站顺序/层/章节链接/6 透镜非空、真实 `.o`/脚本/地址、真实 `hello_pie` PLT/GOT/`_start`/init_array/exit/加固/调试事实、实际 hlt `0x1085`）、`uploadModel.test.ts` 8 个（预检 8 类错误与范围提示、`hello_pie` 全视图、ET_REL/`greet_hardened`/`libtls.so.1`/`runtime_stripped`/`runtime.debug` 鲁棒性、Worker 路径与 `terminate`、Worker 构造失败回退、主线程小文件与解析错误）、`challengeModel.test.ts` 3 个（13+2 题面/链接/时间线事件存在性、localStorage 清洗/完成态/重置、速查表与规范链接）、`Chapter10Page.test.tsx` 8 个（15 站时间线+透镜+键盘+播放/暂停/重置、reduced-motion、内置样本五透镜+安全任务、ET_REL/共享库/调试样本提示、真实本地 ELF 上传且无网络请求+5 类错误恢复、挑战答题/回跳/持久化/重置、操作任务自动完成+完成横幅、速查表/ldd 提醒/规范链接）；`App.test.tsx` 改为验证 `/ch/10` 可交互、`chapters.test.ts` 更新为 M6、`Chapter09Page.test.tsx` 去掉“M6 规划中”。`lint` / `typecheck` 通过；**30 个测试文件 / 207 个测试**通过；`npm run build` 通过无 chunk 警告；`verify.mjs` 778 项通过、manifest 哈希 `806cd77b…` 未变。
  - **发布验证与部署**：Headless Firefox 在 1440×1000 与 500×900 下实测第 10 章（`scrollWidth === clientWidth`，无页面级横向溢出）：15 站时间线、透镜切换、内置样本五透镜、本地 ELF 上传、5 类错误恢复、1.01 MiB 本地 ELF 经 Web Worker 解析（开发服务 83 ms / 生产预览 106 ms）、挑战答错→跳转→答对、操作任务自动完成、速查表与规范链接；真实上传阶段 `fetch` 调用计数不变。DOM 审计：75 个按钮 / 27 个链接均有可访问名称，输入框有标签，无重复 id，单 h1，标题层级 h1→h2→h3→h4 连贯，跳过链接聚焦可见；减少动效下自动播放禁用仍可手动单步。发布环境没有 Chrome / Lighthouse 运行器，未生成 Lighthouse 分数（以构建体积、真实浏览器交互、DOM 审计与减少动效检查替代并在 README 记录）。静态部署：`vite.config.ts` 使用 `base: './'`，HashRouter 无需 SPA 重写；`npm run build` 产出 `dist/`（含 `samples/`、`assets/elfParse.worker-*.js`），Worker 使用相对 `import.meta.url` 路径，子路径部署可用。
  - **边界**：`hello_pie` 的 PIE 演示基址 `0x555555554000`、栈/vDSO/解释器地址为教学模拟；glibc 启动 / 退出内部函数名与调用顺序为参考实现；`_start` 的 hlt 实际为 `0x1085`（不是 runtime 的 `0x10c5`）；自由探索只支持 Linux x86-64 ELF64 小端，ELF32 / 大端 / 其它架构仅返回范围提示，不解析；硬核启发式不是安全评估；不新增 ET_CORE / `.ko` / eBPF 样本；上传分析不执行任何机器码、不发网络请求；M6 未新增样本，manifest 保持 M5。
- **M5 运行时与安全（第 8–9 章）**：
  - **样本与校验**：`greet` 追加 `greet_hardened`（`-O2 -D_FORTIFY_SOURCE=2 -fstack-protector-all`，真实引用 `__stack_chk_fail@GLIBC_2.4`（GOT `0x3fc0`）与 `__printf_chk@GLIBC_2.3.4`（GOT `0x3fd0`））；`runtime` 追加 `runtime_order`（多构造/析构优先级 + 两个 atexit，真实输出 ctor 101 → 102 → default → main → atexit 2 → atexit 1 → dtor default → 102 → 101）、`libtls.so.1` + `runtime_tls`（global-dynamic TLS：`__tls_get_addr@plt`、`DTPMOD64/DTPOFF64` GOT 对 `0x3fc0/0x3fc8` 与 `0x3fe8/0x3ff0`、`TPOFF64` 槽 `0x3fe0/0x3ff0`，真实输出 `tls_read=4660/4668`）、`runtime_stripped`、`runtime_debuglink` 与 `runtime.debug`；新增源文件 `runtime_order.c`、`libtls.c`、`runtime_tls.c`。总数 6 家族 / 52 产物（46 ELF，含 1 个调试信息 ELF）/ 30 源文件 / 23 可运行输出 / 23 实验；manifest `phase: "M5"`，约 2.0 MB，SHA-256 `806cd77bc900324e88851d6954844ca77859c4ec518332e7e73ae41d50a949e1`，连续两次重建一致；`verify.mjs` **778 项检查**通过；`strip --strip-all`、`objcopy --only-keep-debug`、`objcopy --add-gnu-debuglink` 重建字节一致。
  - **第 8 章运行时模型与时间线**（`src/features/chapter08/runtimeModel.ts`，纯函数）：从真实 ELF 解析 `_start` 字节并核对 `lea rdi → main 0x11d7`、`call [GOT 0x3fd8] __libc_start_main`、`hlt @ 0x10c5`；读取 `.init_array` / `.fini_array` 并通过 `R_X86_64_RELATIVE` addend 映射到符号（`runtime`: `frame_dummy 0x1180`、`before_main 0x1189`、`__do_global_dtors_aux 0x1140`、`after_main 0x11a3`；`runtime_order` 各 4 项）；从 main 字节扫描 `atexit` 调用点与处理器（`on_exit_handler @ 0x11bd`；`on_exit_first/second @ 0x1205/0x121f`）以及 `printf@plt` 调用点（`0x120f`、`0x1254`）；解析 `PT_TLS`（vaddr `0x3d94`、filesz 4、memsz 8、align 4）、`.tdata`（`34 12 00 00`）、`.tbss`（4 B）、STT_TLS 符号（`tls_counter` offset 0 → `fs-8`、`tls_zero` offset 4 → `fs-4`），并扫描 `.text` 核对 `fs:` 指令字节（如 `0x11ee: 64 8b 14 25 fc ff ff ff`、`0x1227: 64 c7 04 25 fc ff ff ff 07 00 00 00`）。`buildRuntimeTimeline` 生成 `runtime` 18 步（entry → start-args → start-call → libc-start → tls-init → call-init → init-0 → init-1 → main-atexit → main-output-0 → main-output-1 → main-return → exit → atexit-0 → fini-1 → fini-0 → call-fini → exit-kernel）与 `runtime_order` 21 步；每步带 `layer`（`真实 ELF 数据` / `参考实现（glibc 简化）` / `真实 ELF + 参考实现`）、调用栈、寄存器、真实代码字节、内存/TLS 状态与累计 stdout；真实输出按 `newOutput` 逐步发出，末步 stdout 与 manifest `run.stdout` 逐行一致；`extractGdTlsFacts` 解析 `libtls.so.1` 的 `DTPMOD64/DTPOFF64`、`__tls_get_addr` JUMP_SLOT `0x3fb8` → `.plt.sec` 桩 `0x1050`、`tls_read` 的 `call @ 0x1131`（`66 66 48 e8 1a ff ff ff`）与索引参数 `lea → 0x3fc0`，以及 `runtime_tls` 的 `TPOFF64` / JUMP_SLOT 槽与运行输出。
  - **第 8 章 UI**（`RuntimeRelay.tsx` / `TlsLab.tsx` / `VdsoCard.tsx` / `Chapter08Page.tsx`）：时间线支持样本切换（`runtime` ↔ `runtime_order`）、阶段色带与步骤点跳转、上一步/下一步/播放/重置、键盘 `←/→/Home/End`，reduced-motion 下禁用自动播放；`TlsLab` 展示真实 TLS 模板与 `fs:` 指令，双线程卡片各持一份 `.tdata/.tbss` 副本（`%fs` 基址为示意），线程 A 写入 `tls_counter 0x1234 → 0x1235`、`tls_zero 0 → 7` 而线程 B 不变，并可重置；IE vs GD 卡片展示 `libtls.so.1` / `runtime_tls` 的真实 GOT 重定位、调用点字节与输出；`VdsoCard` 切换 vDSO 快路径（`AT_SYSINFO_EHDR`、无 syscall）与 syscall 慢路径（`SYS_clock_gettime` 228、特权级切换，标参考实现）；`RuntimeQuiz` 小测解释 `before_main` 为何能调用 `puts`。
  - **第 9 章安全/调试模型**（`src/features/chapter09/secModel.ts`，纯函数）：`analyzeHardening` 对 9 个真实产物（`greet_lazy`、`greet`、`greet_norelro`、`greet_nopie`、`greet_hardened`、`libgreet.so.1`、`ifunc_demo`、`tiny_merge`、`tiny_flat`）执行 8 项检查：PIE（`e_type` 原始字节 + `PT_INTERP` 程序头原字节 + `DT_FLAGS_1` `DF_1_PIE`）、NX（`PT_GNU_STACK` 原字节；`tiny_flat` 未声明）、RELRO（`PT_GNU_RELRO` + `DT_FLAGS`/`DT_FLAGS_1`/`DT_BIND_NOW` 原字节：`greet` full、`greet_lazy` partial、`greet_norelro` 无）、W^X（`tiny_merge` 的 `PT_LOAD[0]` `p_flags=0x7` 真实 RWX）、栈保护（`greet_hardened` 的 `__stack_chk_fail@GLIBC_2.4` + `R_X86_64_JUMP_SLOT` `0x3fc0`）、FORTIFY（`__printf_chk@GLIBC_2.3.4` + `0x3fd0`）、CET（`.note.gnu.property` 原始字节含 `IBT, SHSTK`）、Build ID（note 原文；`tiny_*` 无）；每项给出字段值、原始字节（e_type / `Elf64_Phdr` 56 B / `Elf64_Dyn` 16 B / `Elf64_Sym` 24 B / `Elf64_Rela` 24 B / note 节）、readelf 原文摘录与启发式说明。`buildStripLab` 对比四个 `runtime` 变体的 `.symtab`（44 / 不存在 / 39 / 44）、`.dynsym`（9 / 9 / 9 / 9，其中 `runtime.debug` 为 NOBITS 无内容）、`.debug_*`（6 / 0 / 0 / 6），逐字节解析 `.gnu_debuglink`（`runtime.debug` + 2 字节补齐 + 小端 CRC32 `e929af53`）并用标准 IEEE CRC32 对 `runtime.debug` 实算验证；`buildFamilyCards` 分类 ET_REL / ET_EXEC / ET_DYN PIE / ET_DYN 共享库 / ET_DYN 调试信息并提取 `e_type/e_machine/e_entry/e_phoff/e_shoff/phnum/shnum/PT_INTERP/SONAME/NEEDED/前 16 字节`。
  - **第 9 章 UI**（`HardeningDashboard.tsx` / `StripLab.tsx` / `ElfFamilyGallery.tsx` / `SafetyCards.tsx` / `Chapter09Page.tsx`）：9 × 8 加固矩阵与卡片列表可点选，默认 `greet_lazy` + partial RELRO；点任意徽章/矩阵单元切换产物与检查项，证据面板列出证据项、原始字节、readelf 摘录与“启发式、不是完整安全评估”提示；strip 实验室默认 `runtime`，可切换 `runtime_stripped` / `runtime_debuglink` / `runtime.debug`，展示 `.symtab` / `.dynsym` / `.debug_*` 表、`.debug_*` 清单、保留的 `.dynsym` 符号、strip 后不变的运行输出、真实构建命令与 `.gnu_debuglink` 校验（文件名、补齐、存储 CRC32、实算 CRC32、匹配标记、原始字节）；家族图鉴对比 9 个真实 ELF 与 `libcalc.a`（`ar t` / `nm -s` 真实输出，明确不是 ELF），详情含字段网格、前 16 字节与 `readelf -h` 摘录；ET_CORE / `.ko` / eBPF 为“扩展阅读 · 无真实样本”卡片；`SafetyCards` 说明 `readelf/objdump/nm` 静态读取、`ldd` 在 glibc 上的执行风险（建议 `readelf -d`）与不可信样本工作流。
  - **路由与集成**：`ch/08`、`ch/09` 路由级懒加载（`App.tsx`），`readyChapterIds` 扩为 `00–09`；侧栏 `M5 · 运行时与安全`、页脚 `方案 v1.0 · M5 运行时与安全`；序章 journey 增加“安全、调试与 ELF 家族”第 9 站并标可交互、视角矩阵运行时/调试/安全行与按钮、首页统计（9 个可交互章节 00–09、46 个真实 ELF）与第 10 章规划页提示同步；第 7 章 → 第 8 章导航改为可交互。构建产物：首屏 `index` 495.41 KB raw / **160.23 KB gzip**（≤200 KB 预算）、`Chapter08Page` 63.94 KB raw / 22.31 KB gzip、`Chapter09Page` 51.57 KB raw / 17.96 KB gzip、`Chapter07Page` 30.67 KB gzip、`Chapter06Page` 35.53 KB gzip、3D chunk 138.95 KB gzip、CSS 9.33 KB gzip。
  - 测试与质量：`runtimeModel.test.ts` 8 个用例（`_start`/GOT/数组 addend/atexit 与 printf 调用点/PT_TLS 与 `fs:` 字节、`runtime` 18 步与真实 stdout 逐行一致、`runtime_order` 21 步顺序、GD `DTPMOD64/DTPOFF64` 与调用点字节）；`secModel.test.ts` 8 个用例（9 个产物的徽章状态与证据链、strip 差异、`.gnu_debuglink` 解析与 CRC32 匹配、家族分类）；`Chapter08Page.test.tsx` 5 个用例（默认时间线 + 键盘、`runtime_order` 顺序、双线程 TLS 与 GD 证据、vDSO 与测验、reduced-motion）；`Chapter09Page.test.tsx` 4 个用例（默认 partial RELRO 与证据链、产物切换与 canary/FORTIFY/RWX/无栈声明/共享库、strip 四变体与 debuglink、家族图鉴/归档/扩展阅读/安全提醒）；`samples.golden.test.ts` 扩展为 46 个 ELF / 48 个测试；`App.test.tsx` 规划章节改为 `/ch/10`、首页真实 ELF 数改为 46；`chapters.test.ts` 更新到 M5；`vite.config.ts` 将 `testTimeout` / `hookTimeout` 调为 15 s 以稳定高并发 DOM 集成测试。`lint` / `typecheck` 通过；25 个测试文件共 **180 个测试**通过；`npm run build` 通过（无 chunk 警告）。Headless Firefox 在 1440px 与 500px 下检查第 8/9 章：`documentElement.scrollWidth === clientWidth`（无页面级横向溢出），时间线/TLS/仪表盘/strip/debuglink/家族图鉴截图已抽查；窄屏表格在框内横向滚动。
  - 边界：`__libc_start_main`、`exit`、`__run_exit_handlers`、`_dl_fini`、`call_init` 等 glibc 内部函数名与调用顺序是 `参考实现（glibc 简化）`（版本变化不保证一致）；双线程 TLS 副本与 `%fs` 基址是 `教学模拟`（真实样本只运行主线程）；vDSO 路径是参考实现示意，不写死地址或指令字节；加固徽章是启发式，不判断运行时内核/CPU 是否启用 CET，也不构成完整安全评估；GDB 查找 `.gnu_debuglink` 的目录顺序是参考实现；`.ko`/ET_CORE/eBPF 没有真实样本，只做扩展阅读；`runtime.debug` 的 readelf stderr 警告不进入 manifest。
- **M4 动态链接与 SONAME 链（第 7 章）**：
  - `src/features/chapter07/dynModel.ts`（纯函数，与 React 解耦）：从真实 ELF 字节与 `parseElf()` 结果解析 `.plt`（PLT0 `push [GOT+8]; jmp [GOT+16]` 与 push-index 桩）、`.plt.sec`（CET 风格 `endbr64; jmp [rip+rel32]`）、`.got`/`.got.plt` 文件初值、`.rela.plt` JUMP_SLOT、`.rela.dyn` 非 PLT 重定位、`.dynamic` 标签（`DT_NEEDED`/`DT_SONAME`/`DT_RPATH`/`DT_RUNPATH`/`DT_FLAGS`/`DT_FLAGS_1`/`DT_BIND_NOW`/`DT_PLTGOT`/`DT_JMPREL`）、`PT_GNU_RELRO` 页范围与权限、GNU 版本表（`.gnu.version`/VERNEED/VERDEF）与 dynsym 导出。`buildPltModel` 逐项校验每个 GOT 初值等于对应 `.plt` 推索引桩地址、每个 `.rela.plt[i].r_offset = PLTGOT + 24 + 8i`、`.plt.sec` 跳转目标等于 GOT 槽、`GOT[0] == .dynamic`；`findPltCallSites` 在 `.text` 中扫描真实 `e8 rel32` 调用（greet@plt 0x11be / greet_version@plt 0x11c3 / printf@plt 0x11d9）并核对文件字节。`buildPltTimeline` 生成 lazy 首次调用（`relro-protect` → `call` → `plt-sec` → `got-jump` → `plt-push` → `plt0` → `resolve` → `write-got` → `enter-lib` → `return` → 教学假设 `second-direct`，共 11 步）、lazy 第二次调用（6 步，`initialGotOverrides` 让 GOT 起始即已解析）、NOW（`now-load` 一次写入全部 3 个 JUMP_SLOT + `relro-protect` → 直达，共 7 步）与 no-RELRO（10 步，无 mprotect 步骤）四类时间线；`gotStateAtStep` 回放每步 GOT 状态。
  - **电话交换台 UI**（`PltWorkbench.tsx`）：可选 `greet_lazy`（lazy + partial RELRO）、`greet`（NOW + full RELRO）、`greet_norelro`（lazy + no RELRO）、`greet_nopie`（NOW + full RELRO + no-PIE）与符号 `greet` / `printf` / `greet_version`、第一次/第二次调用；SVG 交换台高亮节点（调用点 → `.plt.sec` → GOT → 目标库；下方 `.plt` 推索引 → PLT0 → `_dl_runtime_resolve` → RELRO）与激活边（`flow-line` 虚线流动）；每步显示层标签（`真实 ELF 字节` / `参考实现` / `教学模拟`）、真实字节（`.plt.sec`、`.plt` 推索引、PLT0、GOT 槽 8 字节）、`.rela.plt` 表、`.rela.dyn` 表、GOT 表（保留槽 0–2 与三个 JUMP_SLOT：地址、文件初值、当前步骤值、页权限）、GOT 页权限与 RELRO 表（`PT_GNU_RELRO` 原始范围、mprotect 后 `r--p` 页与仍 `rw-p` 的页）。支持上一步/下一步/播放/重置/步骤点与键盘 `←/→/Home/End`；reduced-motion 下禁用自动播放。真实数值：`greet_lazy` PLT0 `0x1020` → GOT[1] `0x3ff0`、GOT[2] `0x3ff8`，GOT[0] `0x3fe8 → 0x3dc0`（`_DYNAMIC`）；greet 槽 `0x4000` 初值 `0x1030`、`greet_version` 槽 `0x4010` 初值 `0x1050`、`printf` 槽 `0x4008` 初值 `0x1040`；`greet`（NOW）槽 `0x3fc0/0x3fc8/0x3fd0` 初值 `0x1030/0x1040/0x1050` 全部落在 RELRO 页 `0x3000`，greet_lazy 的 JUMP_SLOT 在下一页 `0x4000` 保持 `rw-p`；`libgreet.so.1` 的真实导出 `greet` st_value `0x1119`、`greet_version` `0x114e`（`libc` 目标只做符号化表示，不编造地址）。
  - **SONAME 档案链**（`SonamePanel.tsx`）：构建期三步（`gcc -shared -Wl,-soname,libgreet.so.1` → 临时 `ln -sf libgreet.so.1 libgreet.so` → `gcc … -L… -lgreet` 把 SONAME 写入 `DT_NEEDED`；真实 build 命令包含 `ln` 与 `rm`）与运行期链（消费者 → 首个 DT_NEEDED 库 → libc）；四情景：正常（RUNPATH）、RPATH（`--disable-new-dtags`，`DT_BIND_NOW` + `FLAGS_1 NOW`）、无 SONAME（`greet_nosoname` 的 `DT_NEEDED=libgreet_nosoname.so`）、坏 RUNPATH（`$ORIGIN/nowhere`，真实 exit 127 报错与 `LD_LIBRARY_PATH=.` 修复）；解释 `-lgreet` / `-l:libgreet.so.1` / `-l:libgreet_nosoname.so` 差异并展示真实 `readelf -d` 原文。
  - **库搜索路径实验**（`SearchLab.tsx`）：3 个二进制 × LD_LIBRARY_PATH × LD_PRELOAD 开关共 20 条搜索矩阵 + `greet_nosoname` + 2 条 dlopen 实验全部来自 manifest `experiments`；每次切换回放真实退出码、stdout、stderr 与判定说明；双列搜索顺序阶梯（RPATH 列：`LD_PRELOAD → DT_RPATH → LD_LIBRARY_PATH → ld.so.cache → 默认目录`；RUNPATH 列：`LD_PRELOAD → LD_LIBRARY_PATH → DT_RUNPATH → ld.so.cache → 默认目录`），当前二进制列标“当前选择 · 真实记录”，另一列在同环境下回放对照二进制（`greet_lazy` ↔ `greet_rpath`）的真实记录；`ld.so.cache` / 默认目录标 `参考实现` 并注明 setuid/AT_SECURE 特例。实测：`LD_LIBRARY_PATH=alt_good` 下 `greet_lazy`（RUNPATH）加载 alt_good（777），`greet_rpath`（RPATH）仍加载 `$ORIGIN`（12）；`alt_badver` 命中但版本检查失败（exit 1）；`alt_unversioned` 警告后运行；`LD_PRELOAD=./libgreet_preload.so` 抢占（99，版本节点同为 GREET_1.0），但不能让缺失的 DT_NEEDED 文件被找到（仍 exit 127）。
  - **符号版本实验**（`VersionLab.tsx`）：展示 `greet.map`（GREET_1.0）与 `greet_v2.map`（GREET_2.0）真实源码、`greet_lazy` 的 `.gnu.version` 逐 dynsym 表（`vna_other` raw 0x0003 等）与 DT_VERNEED 需求（libgreet.so.1 → GREET_1.0；libc.so.6 → GLIBC_2.2.5 / GLIBC_2.34）；四候选库：原版/alt_good 匹配（真实 stdout 12 / 777）、alt_badver 缺失（真实 `version \`GREET_1.0' not found` stderr，exit 1）、alt_unversioned 无 `.gnu.version_d`（真实 `no version information available` 警告后 stdout 12）；强调版本脚本不是链接控制脚本。
  - **扩展卡片**（`ExtensionCards.tsx`）：`greet_dlopen`（`DT_NEEDED` 只有 libc.so.6；真实 `dlopen("./libgreet.so.1", RTLD_NOW|RTLD_LOCAL)` + `dlsym` 成功输出与 dlopen 不存在路径的 `dlerror()` 失败记录）；`LD_DEBUG=bindings ./greet_lazy ELF` 真实输出节选（去掉 PID、`<repo>` 规范化，展示 libgreet 因 BIND_NOW 在装载时绑定 printf/__cxa_finalize，而 greet_lazy 运行时惰性绑定 greet/greet_version/printf）；`ifunc_demo` 真实 `STT_GNU_IFUNC` 符号与 `R_X86_64_IRELATIVE` 重定位（GOT 0x3fd0，addend 0x1178 = `resolve_version`，解析器返回 `version_impl` 0x1169，真实运行输出 `ifunc_version=42`）。
  - 路由与集成：`ch/07` 路由级懒加载（`App.tsx`），`readyChapterIds` 扩为 `00–07`，侧栏 `M4 · 动态链接与 SONAME`、页脚 v0.9；序章 journey 的“动态链接”站点、视角矩阵 ld.so 列与按钮、首页统计（8 个可交互章节、39 个真实 ELF）与第 8 章规划页提示全部同步；第 6 章 ↔ 第 7 章通过引导卡片与导航互链，明确第 6 章折叠 ld.so、第 7 章展开的边界。构建产物：首屏 `index` 493.44 KB raw / **159.79 KB gzip**（≤200 KB 预算）、`Chapter07Page` 97.58 KB raw / 30.68 KB gzip、`Chapter06Page` 35.53 KB gzip、3D chunk 138.95 KB gzip、CSS 9.15 KB gzip。
  - 测试与质量：`dynModel.test.ts` 17 个用例（PLT/GOT 字节级校验、四消费者一致性、lazy/NOW/no-RELRO 布局、RELRO 页权限、lazy 首次/第二次与 NOW/no-RELRO/printf 时间线、动态标签与 SONAME 链、VERNEED/VERDEF 匹配、IFUNC 重定位、23 条实验关键结果）；`Chapter07Page.test.tsx` 7 个用例（默认 lazy 时间线 + 键盘 + RELRO、NOW/no-RELRO/第二次/printf/greet_version 切换、SONAME 四情景、搜索矩阵全部关键路径、版本四候选、扩展卡片、reduced-motion）；`samples.golden.test.ts` 扩展为 39 个 ELF / 41 个测试；`App.test.tsx` 规划章节改为 `/ch/08`、首页真实 ELF 数改为 39；`chapters.test.ts` 更新到 M4。`lint` / `typecheck` 通过；21 个测试文件共 **148 个测试**通过；`npm run build` 通过（无 chunk 警告）。Headless Firefox 1440px 与 500px 检查：交换台/时间线/权限/搜索/版本/扩展卡片截图无页面级横向溢出，窄表格在框内横向滚动。
  - 边界：`_dl_runtime_resolve` 内部步骤、GOT 运行时值、mprotect 时机、ld.so.cache/默认目录步骤为 `参考实现`；第二次调用（样本只调用一次）为 `教学模拟`；PLT/GOT/重定位/版本表/动态标签/RELRO 程序头与真实退出码、stdout、stderr 均来自真实产物或容器内真实运行。未模拟 ld.so 的哈希查找细节、AUDIT/PRELOAD 的符号版本降级全规则、`dlopen` 卸载时机或 TLS/IFUNC 完整 ABI。

**M6 已完成（v1.0 正式版，2026-12-25）**：

1. **“Hello 的一生”总时间线**：15 站可播放长流程（源码 → 真实 pipeline `.i/.s` 样本 → `hello.o` → `link_flat.ld`/`tiny_flat` → `hello_pie` 4 个 PT_LOAD → ELF 头/节/段 → execve 装载 → ld.so / PLT / GOT → `_start` → `.init_array/.fini_array` → `main` 真实输出 → `exit/_fini/_exit` → 加固证据链 → 调试 / strip → 回望）；文件 / 地址空间 / 调用栈三联面板联动，6 个视角透镜，键盘 `←/→/Home/End`、播放/暂停、reduced-motion 降级，每站可跳回对应章节；真实字段、参考实现与教学模拟逐项标注（固定 PIE 演示基址 `0x555555554000` 为教学模拟）。
2. **自由探索与挑战模式**：浏览器本地解析上传的 ELF（仅 `File.arrayBuffer()`，不发网络请求；≤64 MB；>1 MB 用 Web Worker，失败回退主线程；ELF32 / 大端 / 非 x86-64 / 非 ELF / 空 / 截断 / 超限返回清晰中文提示，错误可恢复）；复用 `parseElf()`、`summarizeDynamic`、版本表与 `analyzeHardening` 提供五个视角透镜（头部 / 节·符号·重定位 / 段 / 动态段·版本 / 安全·Notes）；13 道选择题 + 2 个操作任务，答错可回到对应章节或跳到总时间线步骤，操作任务由真实操作自动完成，`localStorage` 持久化与重置；6 组命令速查（含 `ldd` 执行风险提醒）与 8 条规范/手册链接。
3. **发布收尾**：`lint`/`typecheck`/`test`（30 文件 / 207 测试）/`build` 通过；`verify.mjs` 778 项通过，manifest 保持 `806cd77b…`；Headless Firefox 1440px/500px 无页面级横向溢出，真实 1.01 MiB 本地 ELF 经 Web Worker 解析（开发服务 83 ms / 生产预览 106 ms），上传阶段无网络请求；DOM 审计无未命名控件、无重复 id、单 h1、标题层级连贯；reduced-motion 禁用自动播放；`dist/` 纯静态部署说明写入 README（`base: './'`、HashRouter 无需重写、Worker 同源相对路径）。发布环境无 Chrome / Lighthouse，未生成 Lighthouse 分数（已记录替代检查）。

仍保留的默认取舍：`.ko`/eBPF/ET_CORE 与 IFUNC/TLS 深层 ABI 细节停留在扩展阅读或参考实现，不阻塞主线；v1.x 如需扩展只在有真实样本时加入；发布目标为中文单语纯静态站点，移动端提供 2D 降级。
---

## 10. 参考来源

- System V Application Binary Interface — ELF gABI（latest draft, 2013-06-10）：<https://www.sco.com/developers/gabi/latest/contents.html>
- System V ABI — AMD64 Architecture Processor Supplement（x86-64 psABI 1.0 / master）：<https://gitlab.com/x86-psABIs/x86-64-ABI>
- Linux man-pages：`elf(5)` <https://man7.org/linux/man-pages/man5/elf.5.html>、`execve(2)` <https://man7.org/linux/man-pages/man2/execve.2.html>、`ld.so(8)` <https://man7.org/linux/man-pages/man8/ld.so.8.html>、`ldconfig(8)` <https://man7.org/linux/man-pages/man8/ldconfig.8.html>、`dlopen(3)` <https://man7.org/linux/man-pages/man3/dlopen.3.html>
- Linux 内核文档：<https://docs.kernel.org/>
- GNU binutils 文档（GNU ld、readelf、objdump 等）：<https://sourceware.org/binutils/docs/>
- GNU ld 链接控制脚本（Scripts）：<https://sourceware.org/binutils/docs/ld/Scripts.html>
- GNU ld 符号版本脚本（VERSION）：<https://sourceware.org/binutils/docs/ld/VERSION.html>
- glibc 动态链接器与 ABI 相关文档：<https://sourceware.org/glibc/wiki/ABIList>、<https://sourceware.org/glibc/manual/latest/html_node/Dynamic-Linker.html>
- Colima（macOS 上的容器运行时虚拟机）：<https://github.com/abiosoft/colima>、<https://colima.run/docs/>
- Lima（Colima 底层 Linux 虚拟机管理）：<https://lima-vm.io/>
- checksec（仅作为加固检查项的对照参考）：<https://github.com/slimm609/checksec.sh>
- 俞甲子、石凡、潘爱民：《程序员的自我修养——链接、装载与库》（学习路径与主题灵感来源）
