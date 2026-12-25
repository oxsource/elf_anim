export type SamplePackageFamily = {
  id: string;
  dir: string;
  chapters: string;
  focus: string;
  sourceCount: number;
};

export const SAMPLE_PACKAGE = {
  fileName: 'elf-anim-samples.zip',
  href: './downloads/elf-anim-samples.zip',
  root: 'elf-anim-samples/',
  size: 352_034,
  sha256: '982098df92e8892f8103faa1e4ed3f70a88be10d91e7a5c345f319a6e85932c4',
  entries: 84,
  families: 6,
  sourceCount: 30,
  artifactCount: 52,
  elfCount: 46,
  tree: [
    'elf-anim-samples/',
    '├─ README.md                       固定目录说明、构建与章节对应',
    '├─ manifest.json                   sources[].path / artifacts[].path 的解析基准',
    '├─ src/hello/hello.c               第 1、2、10 章 · Hello 的一生',
    '├─ src/pipeline/pipeline.c         第 3 章 · 编译流水线（独立样本）',
    '├─ src/calc/                       9 个文件 · 第 4 章静态链接',
    '├─ src/tiny/                       5 个文件 · 第 5、6 章链接脚本',
    '├─ src/greet/                      10 个文件 · 第 7 章动态链接 / 版本',
    '├─ src/runtime/                    4 个文件 · 第 8、9 章运行时 / 安全',
    '├─ hello/ · pipeline/ · calc/      真实构建产物',
    '└─ tiny/ · greet/ · runtime/       真实构建产物',
  ],
  familiesList: [
    {
      id: 'hello',
      dir: 'src/hello/',
      chapters: '第 1、2、10 章',
      focus: 'hello.c → hello.o / hello_pie / hello_nopie',
      sourceCount: 1,
    },
    {
      id: 'pipeline',
      dir: 'src/pipeline/',
      chapters: '第 3 章',
      focus: 'pipeline.c → pipeline.i / pipeline_O0.s / pipeline_O0.o / -O2',
      sourceCount: 1,
    },
    {
      id: 'calc',
      dir: 'src/calc/',
      chapters: '第 4 章',
      focus: 'add.c / log.c / main.c / mul.c / start.S 等 → .o / libcalc.a',
      sourceCount: 9,
    },
    {
      id: 'tiny',
      dir: 'src/tiny/',
      chapters: '第 5、6 章',
      focus: 'tiny.S + link_flat.ld / link_lma.ld / link_merge.ld / link_overflow.ld',
      sourceCount: 5,
    },
    {
      id: 'greet',
      dir: 'src/greet/',
      chapters: '第 7 章',
      focus: 'libgreet.c / greet.c / greet.map / greet_v2.map 等',
      sourceCount: 10,
    },
    {
      id: 'runtime',
      dir: 'src/runtime/',
      chapters: '第 8、9 章',
      focus: 'runtime.c / runtime_order.c / runtime_tls.c / libtls.c',
      sourceCount: 4,
    },
  ] satisfies SamplePackageFamily[],
} as const;

export type SpecDownload = {
  id: string;
  title: string;
  fileName: string;
  href: string;
  size: number;
  sha256: string;
  org: string;
  version: string;
  sourceUrl: string;
  sourceLabel: string;
  detail: string;
};

export const SPEC_DOWNLOADS: SpecDownload[] = [
  {
    id: 'gabi41',
    title: 'System V ABI · gABI 4.1',
    fileName: 'system-v-abi-gabi4.1.pdf',
    href: './downloads/specs/system-v-abi-gabi4.1.pdf',
    size: 845_798,
    sha256: '1118c6b7466fe2c781d569d2c3f6d409c44cba5a46cfee4d20673a671ac9727f',
    org: 'Linux Foundation',
    version: '4.1 · 2013-06-10',
    sourceUrl: 'https://refspecs.linuxfoundation.org/elf/gabi41.pdf',
    sourceLabel: '官方 PDF 原文',
    detail: 'ELF 头、节、符号、重定位、程序头与动态段的通用基线；第 1–2 章与解析器的第一依据。',
  },
  {
    id: 'x86-64-psabi',
    title: 'System V ABI · AMD64 psABI（x86-64）',
    fileName: 'x86-64-psabi.pdf',
    href: './downloads/specs/x86-64-psabi.pdf',
    size: 510_003,
    sha256: '19f346cc723dbeb6ad80494614291f4e85aba3caca48dcfd537d33f82af6d6ac',
    org: 'x86-psABIs / GitLab',
    version: 'master 构建快照 · 2026-12-25',
    sourceUrl: 'https://gitlab.com/x86-psABIs/x86-64-ABI',
    sourceLabel: '官方仓库 / 最新版',
    detail: 'x86-64 调用约定、重定位类型、PLT/GOT、TLS 与 CET 属性；master 持续修订，最新版以官方仓库为准。',
  },
  {
    id: 'elf-1.2',
    title: 'TIS ELF 1.2 规范',
    fileName: 'elf-1.2.pdf',
    href: './downloads/specs/elf-1.2.pdf',
    size: 345_215,
    sha256: '422b6c64e91410fa83008aa2565532c9b523dfa33da8f56b4e2556a576b3ef18',
    org: 'Tool Interface Standard',
    version: '1.2 · 1995',
    sourceUrl: 'https://refspecs.linuxfoundation.org/elf/elf.pdf',
    sourceLabel: '官方 PDF 原文',
    detail: '历史基础文档，适合了解 ELF 的起源；与 gABI 4.1 有差异，学习时优先使用 gABI 4.1 与 x86-64 psABI。',
  },
];

export function formatDownloadSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}
