export type HeaderTone = 'ident' | 'amber' | 'green' | 'violet' | 'pink' | 'pad';

export const ELF64_HEADER_SIZE = 64;

export const HEADER_TONE_CLASSES: Record<
  HeaderTone,
  {
    chip: string;
    border: string;
    text: string;
    swatch: string;
  }
> = {
  ident: {
    chip: 'border-code/35 bg-code/10 text-code',
    border: 'border-code/50',
    text: 'text-code',
    swatch: 'bg-code',
  },
  amber: {
    chip: 'border-data/35 bg-data/10 text-data',
    border: 'border-data/50',
    text: 'text-data',
    swatch: 'bg-data',
  },
  green: {
    chip: 'border-rodata/35 bg-rodata/10 text-rodata',
    border: 'border-rodata/50',
    text: 'text-rodata',
    swatch: 'bg-rodata',
  },
  violet: {
    chip: 'border-bss/35 bg-bss/10 text-bss',
    border: 'border-bss/50',
    text: 'text-bss',
    swatch: 'bg-bss',
  },
  pink: {
    chip: 'border-dyn/35 bg-dyn/10 text-dyn',
    border: 'border-dyn/50',
    text: 'text-dyn',
    swatch: 'bg-dyn',
  },
  pad: {
    chip: 'border-line bg-ink/60 text-muted',
    border: 'border-line-strong',
    text: 'text-muted',
    swatch: 'bg-line-strong',
  },
};

export type HeaderField = {
  id: string;
  /** C field name shown in the layout map, e.g. "e_entry". */
  name: string;
  /** Short Chinese label. */
  label: string;
  offset: number;
  size: number;
  group: 'ident' | 'header';
  tone: HeaderTone;
  endian: 'bytes' | 'u16' | 'u32' | 'u64';
  /** C type notation shown in the decode panel. */
  typeLabel: string;
  /** Short value hint shown inside the layout block. */
  compact: string;
  /** Spec-level value / meaning shown in the decode panel. */
  value: string;
  /** Decoding notes / value explanation. */
  description: string;
  /** What the field is for. */
  purpose: string;
  /** Who reads it and when. */
  when: string;
};

/** Generic System V gABI 4.1 ELF64 header layout; no concrete file values. */
export const ELF64_HEADER_FIELDS: HeaderField[] = [
  {
    id: 'magic',
    name: 'e_ident[EI_MAG0..3]',
    label: '魔数',
    offset: 0,
    size: 4,
    group: 'ident',
    tone: 'ident',
    endian: 'bytes',
    typeLabel: 'unsigned char[4]',
    compact: '7f 45 4c 46',
    value: '7f 45 4c 46 = \\x7fELF',
    description: 'e_ident 的前 4 个字节固定为 0x7f 0x45 0x4c 0x46；不匹配就不是 ELF 文件。',
    purpose: '标识这是 ELF 文件；解析器和内核先用它确认文件格式，不匹配就拒绝加载。',
    when: '打开或装载文件的第一步：内核 execve、链接器、readelf 与调试器都会先检查这 4 个字节。',
  },
  {
    id: 'class',
    name: 'e_ident[EI_CLASS]',
    label: 'ELF 类别',
    offset: 4,
    size: 1,
    group: 'ident',
    tone: 'ident',
    endian: 'bytes',
    typeLabel: 'unsigned char',
    compact: '1 | 2',
    value: '1 = ELFCLASS32 · 2 = ELFCLASS64',
    description: '说明文件是 32 位还是 64 位；它决定后续所有表项与地址字段的宽度。',
    purpose: '说明是 32 位还是 64 位 ELF，决定后续所有表项与地址字段的宽度。',
    when: '解析 ELF 头的一开始读取；内核装载、链接器读输入文件、调试器解析符号时都依赖它。',
  },
  {
    id: 'data',
    name: 'e_ident[EI_DATA]',
    label: '字节序',
    offset: 5,
    size: 1,
    group: 'ident',
    tone: 'ident',
    endian: 'bytes',
    typeLabel: 'unsigned char',
    compact: 'LSB / MSB',
    value: '1 = ELFDATA2LSB（小端） · 2 = ELFDATA2MSB（大端）',
    description: '1 表示小端（低字节在前），2 表示大端（高字节在前）；所有多字节字段都按它组合。',
    purpose: '说明字段的字节序（小端或大端），告诉读取者如何组合多字节整数。',
    when: '解析任何多字节字段之前必须先读它；内核装载、链接器与动态链接器都会按它来解码数值。',
  },
  {
    id: 'ident-version',
    name: 'e_ident[EI_VERSION]',
    label: 'ident 版本',
    offset: 6,
    size: 1,
    group: 'ident',
    tone: 'ident',
    endian: 'bytes',
    typeLabel: 'unsigned char',
    compact: '= 1',
    value: '1 = EV_CURRENT（当前只定义 1）',
    description: 'e_ident 自身的版本号；System V gABI 当前只定义 1 = EV_CURRENT。',
    purpose: '标识 ELF 头格式本身的版本；当前标准只定义 1（EV_CURRENT）。',
    when: '解析器读取 e_ident 时校验；版本不合法会直接报错，不再继续解析后续字段。',
  },
  {
    id: 'osabi',
    name: 'e_ident[EI_OSABI]',
    label: 'OS / ABI',
    offset: 7,
    size: 1,
    group: 'ident',
    tone: 'ident',
    endian: 'bytes',
    typeLabel: 'unsigned char',
    compact: '0 / 3 / …',
    value: '0 = System V · 3 = GNU/Linux · …',
    description: '标识目标操作系统 / ABI；常见取值为 0（System V）与 3（GNU/Linux），也可由平台扩展。',
    purpose: '标识目标操作系统 / ABI（如 System V、GNU/Linux），影响扩展与平台约定的解释。',
    when: '内核装载、动态链接器选择平台约定、工具链检查目标兼容性时读取。',
  },
  {
    id: 'abiversion',
    name: 'e_ident[EI_ABIVERSION]',
    label: 'ABI 版本',
    offset: 8,
    size: 1,
    group: 'ident',
    tone: 'ident',
    endian: 'bytes',
    typeLabel: 'unsigned char',
    compact: '默认 0',
    value: 'ABI 次版本号（默认 0）',
    description: '同一 OSABI 下的次版本约定；标准未指定时通常为 0，具体 ABI 可以定义自己的含义。',
    purpose: '标识特定 ABI 的次版本，用于区分同一 OSABI 下的不同版本约定。',
    when: '与 EI_OSABI 一起由装载器和工具链检查；未使用扩展的 ABI 通常为 0。',
  },
  {
    id: 'ident-pad',
    name: 'e_ident[EI_PAD]',
    label: '填充字节',
    offset: 9,
    size: 7,
    group: 'ident',
    tone: 'pad',
    endian: 'bytes',
    typeLabel: 'unsigned char[7]',
    compact: '保留 0',
    value: '7 字节保留区（标准要求为 0）',
    description: '把 e_ident 补齐到 16 字节；读取者应忽略这 7 个字节，生成工具须保持填充为 0。',
    purpose: '保留填充区，把 e_ident 补齐到 16 字节；标准要求为 0，读取者应忽略内容。',
    when: '解析器跳过这 7 个字节，直接进入偏移 16 的 e_type；生成工具必须保证填充。',
  },
  {
    id: 'type',
    name: 'e_type',
    label: '文件类型',
    offset: 16,
    size: 2,
    group: 'header',
    tone: 'amber',
    endian: 'u16',
    typeLabel: 'Elf64_Half（u16）',
    compact: 'ET_*',
    value: 'ET_REL=1 · ET_EXEC=2 · ET_DYN=3 · ET_CORE=4',
    description: '决定文件用途：可重定位目标、固定地址可执行、PIE / 共享库或 core dump。',
    purpose: '决定文件类型：可重定位目标（ET_REL）、固定地址可执行（ET_EXEC）、PIE / 共享库（ET_DYN）或 core dump。',
    when: '链接器判断输入能否链接、内核决定如何装载、动态链接器区分可执行与共享库、readelf / 调试器展示类型时读取。',
  },
  {
    id: 'machine',
    name: 'e_machine',
    label: '目标架构',
    offset: 18,
    size: 2,
    group: 'header',
    tone: 'amber',
    endian: 'u16',
    typeLabel: 'Elf64_Half（u16）',
    compact: 'EM_*',
    value: 'EM_X86_64=62 · EM_386=3 · …',
    description: '目标指令集架构编号（例如 62 = EM_X86_64），决定机器码与重定位规则。',
    purpose: '说明目标指令集架构，决定机器码与重定位规则。',
    when: '内核装载前检查架构是否匹配；链接器合并目标文件、objdump / 调试器反汇编、动态链接器解析重定位时读取。',
  },
  {
    id: 'version',
    name: 'e_version',
    label: 'ELF 版本',
    offset: 20,
    size: 4,
    group: 'header',
    tone: 'amber',
    endian: 'u32',
    typeLabel: 'Elf64_Word（u32）',
    compact: '= 1',
    value: '1 = EV_CURRENT',
    description: 'ELF 文件格式自身的版本；当前固定为 1（EV_CURRENT），与 e_ident[EI_VERSION] 分工不同。',
    purpose: 'ELF 文件格式版本；当前固定为 1（EV_CURRENT）。',
    when: '解析器打开文件时校验；与 e_ident[EI_VERSION] 分工：前者是文件版本，后者是 e_ident 头版本。',
  },
  {
    id: 'entry',
    name: 'e_entry',
    label: '入口虚拟地址',
    offset: 24,
    size: 8,
    group: 'header',
    tone: 'green',
    endian: 'u64',
    typeLabel: 'Elf64_Addr（u64）',
    compact: '虚拟地址',
    value: '虚拟地址（ELF32 为 4 字节 u32）',
    description: '进程开始执行时的虚拟地址（不是文件偏移）；ET_REL 尚未分配地址，通常为 0，由链接器在输出时填入。',
    purpose: '进程开始执行时的入口虚拟地址；内核装载完 ELF 后把控制权交给它。.o 尚未分配地址，通常为 0。',
    when: '内核 execve 建立映射后跳转到此地址；调试器在这里下断点，readelf -h 与链接器也用它确认入口。',
  },
  {
    id: 'phoff',
    name: 'e_phoff',
    label: '程序头表偏移',
    offset: 32,
    size: 8,
    group: 'header',
    tone: 'violet',
    endian: 'u64',
    typeLabel: 'Elf64_Off（u64）',
    compact: '文件偏移',
    value: '程序头表的文件偏移；0 表示没有程序头表',
    description: '告诉装载器去哪里找程序头表（PT_LOAD、PT_INTERP 等段描述）；0 表示没有程序头表。',
    purpose: '程序头表在文件中的起始偏移，告诉装载器去哪里找 PT_LOAD、PT_INTERP 等段描述。',
    when: '内核 execve 与动态链接器装载程序时读取；.o 没有程序头表，值为 0。',
  },
  {
    id: 'shoff',
    name: 'e_shoff',
    label: '节头表偏移',
    offset: 40,
    size: 8,
    group: 'header',
    tone: 'violet',
    endian: 'u64',
    typeLabel: 'Elf64_Off（u64）',
    compact: '文件偏移',
    value: '节头表的文件偏移；0 表示没有节头表',
    description: '指向所有 section header 组成的数组；链接器与调试工具从这里开始读节信息。',
    purpose: '节头表在文件中的起始偏移，指向所有 section header 组成的数组。',
    when: '链接器、objdump、readelf 与调试器读取节信息时使用；内核装载进程时通常不读节头表。',
  },
  {
    id: 'flags',
    name: 'e_flags',
    label: '处理器标志',
    offset: 48,
    size: 4,
    group: 'header',
    tone: 'amber',
    endian: 'u32',
    typeLabel: 'Elf64_Word（u32）',
    compact: '架构相关',
    value: '处理器相关标志；x86-64 psABI 未定义（通常为 0）',
    description: '与具体架构相关的标志位；x86-64 psABI 未定义标志，其他架构可能用它表示 ABI 或浮点约定。',
    purpose: '处理器相关的标志位；x86-64 psABI 未定义标志，通常为 0。',
    when: '工具链与装载器按目标架构解释；在其他架构（如 ARM、MIPS）上可能表示 ABI 或浮点约定。',
  },
  {
    id: 'ehsize',
    name: 'e_ehsize',
    label: 'ELF 头大小',
    offset: 52,
    size: 2,
    group: 'header',
    tone: 'pink',
    endian: 'u16',
    typeLabel: 'Elf64_Half（u16）',
    compact: '64 B',
    value: 'ELF64 为 64 字节 · ELF32 为 52 字节',
    description: 'ELF 头本身的字节数，用于校验头部长度并确定头部之后的起点。',
    purpose: 'ELF 头本身的大小（ELF64 为 64 字节），用于校验头部长度并确定头部之后的起点。',
    when: '解析器读取头部时校验；工具在头部之后定位程序头表或节头表偏移时参考它。',
  },
  {
    id: 'phentsize',
    name: 'e_phentsize',
    label: '程序头表项大小',
    offset: 54,
    size: 2,
    group: 'header',
    tone: 'pink',
    endian: 'u16',
    typeLabel: 'Elf64_Half（u16）',
    compact: '56 B',
    value: 'ELF64 为 56 字节 · ELF32 为 32 字节',
    description: '程序头表中单个表项的字节数；按索引定位第 i 项时用它计算步长。',
    purpose: '程序头表中单个表项的字节数（ELF64 为 56），用于按索引定位某个程序头。',
    when: '内核与动态链接器遍历程序头表时用它计算第 i 项的偏移；e_phnum × e_phentsize 是整张表大小。',
  },
  {
    id: 'phnum',
    name: 'e_phnum',
    label: '程序头表项数量',
    offset: 56,
    size: 2,
    group: 'header',
    tone: 'pink',
    endian: 'u16',
    typeLabel: 'Elf64_Half（u16）',
    compact: '项数',
    value: '表项数；0 表示没有程序头表，0xffff 为扩展编号',
    description: '程序头表有多少项；0 表示没有程序头表（常见于 .o），0xffff 表示真实数量存放在 section[0].sh_info。',
    purpose: '程序头表的表项数量，决定装载器需要扫描多少个段描述。',
    when: '内核 execve 与动态链接器装载时循环读取；为 0 表示没有程序头表（如 .o 文件）。',
  },
  {
    id: 'shentsize',
    name: 'e_shentsize',
    label: '节头表项大小',
    offset: 58,
    size: 2,
    group: 'header',
    tone: 'pink',
    endian: 'u16',
    typeLabel: 'Elf64_Half（u16）',
    compact: '64 B',
    value: 'ELF64 为 64 字节 · ELF32 为 40 字节',
    description: '节头表中单个表项的字节数，用于按索引定位某个节头。',
    purpose: '节头表中单个表项的字节数（ELF64 为 64），用于按索引定位某个节头。',
    when: '链接器、readelf、objdump 与调试器遍历节头表时使用；与 e_shnum 共同确定整张表大小。',
  },
  {
    id: 'shnum',
    name: 'e_shnum',
    label: '节头表项数量',
    offset: 60,
    size: 2,
    group: 'header',
    tone: 'pink',
    endian: 'u16',
    typeLabel: 'Elf64_Half（u16）',
    compact: '项数',
    value: '表项数；为 0 时真实数量可能存放在 section[0].sh_size',
    description: '节头表有多少项；若值为 0 且 e_shoff 非 0，真实数量存放在 section[0].sh_size。',
    purpose: '节头表的表项数量；为 0 时真实数量可能存放在 section[0].sh_size（扩展编号）。',
    when: '链接器、调试器与 readelf 遍历所有节时读取；内核装载通常不依赖它。',
  },
  {
    id: 'shstrndx',
    name: 'e_shstrndx',
    label: '节名表索引',
    offset: 62,
    size: 2,
    group: 'header',
    tone: 'pink',
    endian: 'u16',
    typeLabel: 'Elf64_Half（u16）',
    compact: '节索引',
    value: '节名字符串表（通常 .shstrtab）所在节的索引',
    description: '存放节名的字符串表节索引；0xffff 表示真实索引存放在 section[0].sh_link。',
    purpose: '节名字符串表（通常是 .shstrtab）所在的节索引，用来把 sh_name 偏移翻译成节名。',
    when: 'readelf、链接器、调试器显示或查找节名时读取；0xffff 表示真实索引在 section[0].sh_link。',
  },
];

export function findFieldAtOffset(
  fields: HeaderField[],
  offset: number,
): HeaderField | undefined {
  return fields.find((field) => offset >= field.offset && offset < field.offset + field.size);
}

/** Decode a raw little/big-endian integer from bytes; used by the endian demo and tests. */
export function decodeFieldInteger(
  raw: Uint8Array,
  littleEndian: boolean,
  signed = false,
): bigint {
  let value = 0n;
  // Little-endian stores the least-significant byte first, so fold from the end.
  const order = littleEndian ? Array.from(raw.keys()).reverse() : Array.from(raw.keys());
  for (const index of order) {
    value = (value << 8n) | BigInt(raw[index]);
  }
  if (signed) {
    const bits = BigInt(raw.length * 8);
    const signBit = 1n << (bits - 1n);
    if (value & signBit) return value - (1n << bits);
  }
  return value;
}
