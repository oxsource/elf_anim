import type { ParsedElf } from '../../core/elf';

/* ------------------------------------------------------------------ */
/* Input: the real tiny.o sections                                     */
/* ------------------------------------------------------------------ */

export type TinySectionName = '.text' | '.rodata' | '.data' | '.bss';

export type TinyInputSection = {
  name: TinySectionName;
  size: bigint;
  align: bigint;
  /** ELF PF_ flags derived from sh_flags: R=4, W=2, X=1. */
  pfFlags: number;
  nobits: boolean;
};

const INPUT_ORDER: TinySectionName[] = ['.text', '.rodata', '.data', '.bss'];

export function extractTinyInput(elf: ParsedElf): TinyInputSection[] {
  const result: TinyInputSection[] = [];
  for (const name of INPUT_ORDER) {
    const section = elf.sections.find(
      (candidate) => candidate.index !== 0 && candidate.name === name,
    );
    if (!section) throw new Error(`tiny.o 缺少输入节 ${name}`);
    const flags = Number(section.flags);
    const pfFlags =
      (flags & 0x2 ? 4 : 0) | // SHF_ALLOC -> R
      (flags & 0x1 ? 2 : 0) | // SHF_WRITE -> W
      (flags & 0x4 ? 1 : 0); // SHF_EXECINSTR -> X
    result.push({
      name,
      size: section.size,
      align: section.addralign > 0n ? section.addralign : 1n,
      pfFlags,
      nobits: section.type === 8,
    });
  }
  return result;
}

/* ------------------------------------------------------------------ */
/* Script presets & configuration                                      */
/* ------------------------------------------------------------------ */

export type SandboxPresetId = 'default' | 'flat' | 'lma' | 'merge' | 'overflow' | 'custom';

export type SandboxConfig = {
  /** "default" = GNU ld built-in script; "custom" = our MEMORY/SECTIONS/PHDRS subset. */
  script: 'default' | 'custom';
  explicitPhdrs: boolean;
  separatePages: boolean;
  dataAtRom: boolean;
  romLength: bigint;
};

export const ROM_ORIGIN = 0x400000n;
export const ROM_NORMAL_LENGTH = 0x2000n;
export const ROM_SMALL_LENGTH = 0x20n;
export const RAM_BASE = 0x402000n;
export const RAM_LMA_BASE = 0x410000n;
export const RAM_LENGTH = 0x2000n;
export const PAGE_SIZE = 0x1000n;

export const PROGRAM_TYPE_LOAD = 1;
export const PROGRAM_TYPE_GNU_STACK = 0x6474e551;

export const PRESETS: Record<Exclude<SandboxPresetId, 'custom'>, SandboxConfig> = {
  default: {
    script: 'default',
    explicitPhdrs: true,
    separatePages: true,
    dataAtRom: false,
    romLength: ROM_NORMAL_LENGTH,
  },
  flat: {
    script: 'custom',
    explicitPhdrs: true,
    separatePages: true,
    dataAtRom: false,
    romLength: ROM_NORMAL_LENGTH,
  },
  lma: {
    script: 'custom',
    explicitPhdrs: true,
    separatePages: true,
    dataAtRom: true,
    romLength: ROM_NORMAL_LENGTH,
  },
  merge: {
    script: 'custom',
    explicitPhdrs: false,
    separatePages: false,
    dataAtRom: false,
    romLength: ROM_NORMAL_LENGTH,
  },
  overflow: {
    script: 'custom',
    explicitPhdrs: false,
    separatePages: false,
    dataAtRom: false,
    romLength: ROM_SMALL_LENGTH,
  },
};

/**
 * Keep the custom subset self-consistent:
 *  - packed layout implies no PHDRS and no AT>;
 *  - AT> ROM requires explicit PHDRS;
 *  - ROM length is either the normal 0x2000 or the deliberately small 0x20.
 */
export function normalizeConfig(config: SandboxConfig): SandboxConfig {
  if (config.script === 'default') return PRESETS.default;
  const separatePages = config.separatePages;
  const dataAtRom = separatePages ? config.dataAtRom : false;
  const explicitPhdrs = !separatePages ? false : dataAtRom ? true : config.explicitPhdrs;
  const romLength = config.romLength === ROM_SMALL_LENGTH ? ROM_SMALL_LENGTH : ROM_NORMAL_LENGTH;
  return { script: 'custom', explicitPhdrs, separatePages, dataAtRom, romLength };
}

export function detectPreset(configInput: SandboxConfig): SandboxPresetId {
  const config = normalizeConfig(configInput);
  if (config.script === 'default') return 'default';
  const same = (a: SandboxConfig, b: SandboxConfig) =>
    a.script === b.script &&
    a.explicitPhdrs === b.explicitPhdrs &&
    a.separatePages === b.separatePages &&
    a.dataAtRom === b.dataAtRom &&
    a.romLength === b.romLength;
  for (const id of ['flat', 'lma', 'merge', 'overflow'] as const) {
    if (same(config, PRESETS[id])) return id;
  }
  return 'custom';
}

/* ------------------------------------------------------------------ */
/* Simulation result types                                             */
/* ------------------------------------------------------------------ */

export type SimulatedSection = {
  name: TinySectionName;
  addr: bigint;
  lma: bigint;
  lmaRegion: 'ROM' | 'RAM' | 'DEFAULT';
  /** sh_offset (for NOBITS this is only a placeholder, not file content). */
  offset: bigint;
  size: bigint;
  align: bigint;
  pfFlags: number;
  nobits: boolean;
  region: 'ROM' | 'RAM' | 'DEFAULT';
  inFile: boolean;
};

export type SimulatedSegment = {
  index: number;
  type: typeof PROGRAM_TYPE_LOAD | typeof PROGRAM_TYPE_GNU_STACK;
  typeName: 'LOAD' | 'GNU_STACK';
  pfFlags: number;
  offset: bigint;
  vaddr: bigint;
  paddr: bigint;
  filesz: bigint;
  memsz: bigint;
  align: bigint;
  sections: TinySectionName[];
  /** For GNU_STACK only: note that it is auto-added by ld when no PHDRS block exists. */
  note?: string;
};

export type LaneBlock = {
  kind: 'section' | 'headers' | 'lma';
  name: string;
  addr: bigint;
  size: bigint;
  detail?: string;
};

export type SandboxLane = {
  id: 'ROM' | 'RAM' | 'DEFAULT';
  title: string;
  origin: bigint;
  length: bigint;
  blocks: LaneBlock[];
};

export type RegionOverflowError = {
  kind: 'region-overflow';
  region: 'ROM' | 'RAM';
  section: TinySectionName;
  overflowBytes: bigint;
  offendingSections: TinySectionName[];
};

export type SimulationResult = {
  ok: boolean;
  config: SandboxConfig;
  preset: SandboxPresetId;
  sections: SimulatedSection[];
  segments: SimulatedSegment[];
  lanes: SandboxLane[];
  warnings: string[];
  errors: RegionOverflowError[];
};

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

export function alignUp(value: bigint, align: bigint): bigint {
  if (align <= 1n) return value;
  const remainder = value % align;
  return remainder === 0n ? value : value + (align - remainder);
}

export function pfLabel(flags: number): string {
  const r = flags & 4 ? 'R' : '-';
  const w = flags & 2 ? 'W' : '-';
  const x = flags & 1 ? 'E' : '-';
  return `${r}${w}${x}`;
}

function inputByName(input: TinyInputSection[], name: TinySectionName): TinyInputSection {
  const section = input.find((candidate) => candidate.name === name);
  if (!section) throw new Error(`缺少输入节 ${name}`);
  return section;
}

function findSection(result: SimulationResult, name: TinySectionName): SimulatedSection | undefined {
  return result.sections.find((section) => section.name === name);
}

export function sectionOf(sim: SimulationResult, name: TinySectionName): SimulatedSection {
  const section = findSection(sim, name);
  if (!section) throw new Error(`模拟结果缺少输出节 ${name}`);
  return section;
}

/* ------------------------------------------------------------------ */
/* Default GNU ld layout (tiny_default)                                */
/* ------------------------------------------------------------------ */

function simulateDefault(input: TinyInputSection[]): SimulationResult {
  const text = inputByName(input, '.text');
  const rodata = inputByName(input, '.rodata');
  const data = inputByName(input, '.data');
  const bss = inputByName(input, '.bss');

  // GNU ld default script on x86-64 with -z separate-code:
  //   0x400000 headers, 0x401000 .text, 0x402000 .rodata, data segment 0x403010.
  const headerEnd = 0x40n + 5n * 56n; // ELF header + 4 LOAD + GNU_STACK = 0x158
  const textAddr = 0x401000n;
  const textOffset = PAGE_SIZE;
  const rodataAddr = 0x402000n;
  const rodataOffset = 0x2000n;
  const dataOffset = rodataOffset + rodata.size; // 0x2010
  const dataAddr = textAddr + (dataOffset - textOffset) + PAGE_SIZE; // 0x403010
  const bssAddr = alignUp(dataAddr + data.size, bss.align); // 0x403020

  const sections: SimulatedSection[] = [
    {
      name: '.text',
      addr: textAddr,
      lma: textAddr,
      lmaRegion: 'DEFAULT',
      offset: textOffset,
      size: text.size,
      align: text.align,
      pfFlags: text.pfFlags,
      nobits: false,
      region: 'DEFAULT',
      inFile: true,
    },
    {
      name: '.rodata',
      addr: rodataAddr,
      lma: rodataAddr,
      lmaRegion: 'DEFAULT',
      offset: rodataOffset,
      size: rodata.size,
      align: rodata.align,
      pfFlags: rodata.pfFlags,
      nobits: false,
      region: 'DEFAULT',
      inFile: true,
    },
    {
      name: '.data',
      addr: dataAddr,
      lma: dataAddr,
      lmaRegion: 'DEFAULT',
      offset: dataOffset,
      size: data.size,
      align: data.align,
      pfFlags: data.pfFlags,
      nobits: false,
      region: 'DEFAULT',
      inFile: true,
    },
    {
      name: '.bss',
      addr: bssAddr,
      lma: bssAddr,
      lmaRegion: 'DEFAULT',
      offset: dataOffset + data.size,
      size: bss.size,
      align: bss.align,
      pfFlags: bss.pfFlags,
      nobits: true,
      region: 'DEFAULT',
      inFile: false,
    },
  ];

  const segments: SimulatedSegment[] = [
    {
      index: 0,
      type: PROGRAM_TYPE_LOAD,
      typeName: 'LOAD',
      pfFlags: 4,
      offset: 0n,
      vaddr: 0x400000n,
      paddr: 0x400000n,
      filesz: headerEnd,
      memsz: headerEnd,
      align: PAGE_SIZE,
      sections: [],
    },
    {
      index: 1,
      type: PROGRAM_TYPE_LOAD,
      typeName: 'LOAD',
      pfFlags: text.pfFlags,
      offset: textOffset,
      vaddr: textAddr,
      paddr: textAddr,
      filesz: text.size,
      memsz: text.size,
      align: PAGE_SIZE,
      sections: ['.text'],
    },
    {
      index: 2,
      type: PROGRAM_TYPE_LOAD,
      typeName: 'LOAD',
      pfFlags: rodata.pfFlags,
      offset: rodataOffset,
      vaddr: rodataAddr,
      paddr: rodataAddr,
      filesz: rodata.size,
      memsz: rodata.size,
      align: PAGE_SIZE,
      sections: ['.rodata'],
    },
    {
      index: 3,
      type: PROGRAM_TYPE_LOAD,
      typeName: 'LOAD',
      pfFlags: data.pfFlags,
      offset: dataOffset,
      vaddr: dataAddr,
      paddr: dataAddr,
      filesz: data.size,
      memsz: bssAddr + bss.size - dataAddr,
      align: PAGE_SIZE,
      sections: ['.data', '.bss'],
    },
    {
      index: 4,
      type: PROGRAM_TYPE_GNU_STACK,
      typeName: 'GNU_STACK',
      pfFlags: 6,
      offset: 0n,
      vaddr: 0n,
      paddr: 0n,
      filesz: 0n,
      memsz: 0n,
      align: 0x10n,
      sections: [],
      note: 'ld 自动合成',
    },
  ];

  return {
    ok: true,
    config: PRESETS.default,
    preset: 'default',
    sections,
    segments,
    lanes: [
      {
        id: 'DEFAULT',
        title: 'GNU ld 默认布局 0x400000 起（4 个页 + 数据页内偏移）',
        origin: 0x400000n,
        length: 0x4000n,
        blocks: [
          { kind: 'headers', name: 'ELF 头 + 程序头表', addr: 0x400000n, size: headerEnd },
          ...sections.map((section) => ({
            kind: 'section' as const,
            name: section.name,
            addr: section.addr,
            size: section.size,
          })),
        ],
      },
    ],
    warnings: [],
    errors: [],
  };
}

/* ------------------------------------------------------------------ */
/* Custom MEMORY / SECTIONS / PHDRS subset                             */
/* ------------------------------------------------------------------ */

function overflowFor(
  region: 'ROM' | 'RAM',
  origin: bigint,
  length: bigint,
  sections: SimulatedSection[],
): RegionOverflowError | null {
  const regionEnd = origin + length;
  // A section counts toward a region when its VMA lives there, or (for ROM)
  // when AT> places its load image (LMA) there. VMA sections use addr; LMA-only
  // sections use lma. This matches GNU ld counting both .data's AT> load image
  // and the NOLOAD .bss size against the region.
  const usageOf = (section: SimulatedSection): { addr: bigint; inRegion: boolean } => {
    if (section.region === region) return { addr: section.addr, inRegion: true };
    if (region === 'ROM' && section.lmaRegion === 'ROM') {
      return { addr: section.lma, inRegion: true };
    }
    return { addr: section.addr, inRegion: false };
  };
  const inRegion = sections.filter((section) => usageOf(section).inRegion);
  if (inRegion.length === 0) return null;
  const offending = inRegion.filter((section) => {
    const addr = usageOf(section).addr;
    return addr < origin || addr + section.size > regionEnd;
  });
  if (offending.length === 0) return null;
  const maxEnd = inRegion.reduce((max, section) => {
    const end = usageOf(section).addr + section.size;
    return end > max ? end : max;
  }, origin);
  return {
    kind: 'region-overflow',
    region,
    section: offending[0].name,
    overflowBytes: maxEnd > regionEnd ? maxEnd - regionEnd : 0n,
    offendingSections: offending.map((section) => section.name),
  };
}

function simulateCustom(configInput: SandboxConfig, input: TinyInputSection[]): SimulationResult {
  const config = normalizeConfig(configInput);
  const text = inputByName(input, '.text');
  const rodata = inputByName(input, '.rodata');
  const data = inputByName(input, '.data');
  const bss = inputByName(input, '.bss');

  const sections: SimulatedSection[] = [];
  const warnings: string[] = [];
  const errors: RegionOverflowError[] = [];

  if (!config.separatePages) {
    // Packed: .text, .rodata, .data, .bss follow each other in the same page.
    let cursor = ROM_ORIGIN;
    const placed = input.map((section) => {
      const addr = alignUp(cursor, section.align);
      cursor = addr + section.size;
      return { section, addr };
    });
    const lastProgbitsEnd = placed
      .filter((entry) => !entry.section.nobits)
      .reduce((max, entry) => {
        const end = entry.addr + entry.section.size;
        return end > max ? end : max;
      }, ROM_ORIGIN);

    for (const { section, addr } of placed) {
      const offset = section.nobits
        ? PAGE_SIZE + (lastProgbitsEnd - ROM_ORIGIN)
        : PAGE_SIZE + (addr - ROM_ORIGIN);
      sections.push({
        name: section.name,
        addr,
        lma: addr,
        lmaRegion: 'ROM',
        offset,
        size: section.size,
        align: section.align,
        pfFlags: section.pfFlags,
        nobits: section.nobits,
        region: 'ROM',
        inFile: !section.nobits,
      });
    }

    const overflow = overflowFor('ROM', ROM_ORIGIN, config.romLength, sections);
    if (overflow) errors.push(overflow);

    const packedBlocks: LaneBlock[] = sections.map((section) => ({
      kind: 'section' as const,
      name: section.name,
      addr: section.addr,
      size: section.size,
    }));

    if (errors.length > 0) {
      return {
        ok: false,
        config,
        preset: detectPreset(config),
        sections,
        segments: [],
        lanes: [
          {
            id: 'ROM',
            title: `ROM (rx) · ORIGIN ${hex(ROM_ORIGIN)} · LENGTH ${hex(config.romLength)}`,
            origin: ROM_ORIGIN,
            length: config.romLength,
            blocks: packedBlocks,
          },
        ],
        warnings,
        errors,
      };
    }

    const totalMemsz = cursor - ROM_ORIGIN;
    const filesz = lastProgbitsEnd - ROM_ORIGIN;
    const mergedFlags = sections.reduce((flags, section) => flags | section.pfFlags, 0);
    const segments: SimulatedSegment[] = [
      {
        index: 0,
        type: PROGRAM_TYPE_LOAD,
        typeName: 'LOAD',
        pfFlags: mergedFlags,
        offset: PAGE_SIZE,
        vaddr: ROM_ORIGIN,
        paddr: ROM_ORIGIN,
        filesz,
        memsz: totalMemsz,
        align: PAGE_SIZE,
        sections: sections.map((section) => section.name),
      },
      {
        index: 1,
        type: PROGRAM_TYPE_GNU_STACK,
        typeName: 'GNU_STACK',
        pfFlags: 6,
        offset: 0n,
        vaddr: 0n,
        paddr: 0n,
        filesz: 0n,
        memsz: 0n,
        align: 0x10n,
        sections: [],
        note: 'ld 自动合成',
      },
    ];
    if ((mergedFlags & 7) === 7) {
      warnings.push('LOAD segment with RWX permissions（同一页混合了可写数据与可执行代码）');
    }
    return {
      ok: true,
      config,
      preset: detectPreset(config),
      sections,
      segments,
      lanes: [
        {
          id: 'ROM',
          title: `ROM (rx) · ORIGIN ${hex(ROM_ORIGIN)} · LENGTH ${hex(config.romLength)}（未写 PHDRS，全部节紧凑排列）`,
          origin: ROM_ORIGIN,
          length: config.romLength,
          blocks: packedBlocks,
        },
      ],
      warnings,
      errors,
    };
  }

  // Paged layout: .text @ ROM origin, .rodata ALIGN(0x1000), .data/.bss in RAM.
  const ramOrigin = config.dataAtRom ? RAM_LMA_BASE : RAM_BASE;
  const phnum = config.explicitPhdrs ? (config.dataAtRom ? 4 : 3) : 4; // auto adds GNU_STACK
  const headerEnd = 0x40n + BigInt(phnum) * 56n;
  const firstFileOffset = alignUp(headerEnd, PAGE_SIZE);

  const textAddr = ROM_ORIGIN;
  const textOffset = firstFileOffset;
  const textEnd = textAddr + text.size;

  const rodataAddr = alignUp(textEnd, PAGE_SIZE);
  const rodataOffset = alignUp(textOffset + text.size, PAGE_SIZE) + (rodataAddr % PAGE_SIZE);
  const rodataEnd = rodataAddr + rodata.size;
  const rodataFileEnd = rodataOffset + rodata.size;

  const dataAddr = ramOrigin;
  const dataOffset = alignUp(rodataFileEnd, PAGE_SIZE) + (dataAddr % PAGE_SIZE);
  const dataLma = config.dataAtRom ? rodataEnd : dataAddr;
  const dataEnd = dataAddr + data.size;

  const bssAddr = alignUp(dataEnd, bss.align);
  const bssLma = config.dataAtRom ? dataLma + data.size : bssAddr;
  const bssOffset = config.dataAtRom
    ? alignUp(dataOffset + data.size, bss.align)
    : dataOffset + data.size;

  sections.push(
    {
      name: '.text',
      addr: textAddr,
      lma: textAddr,
      lmaRegion: 'ROM',
      offset: textOffset,
      size: text.size,
      align: text.align,
      pfFlags: text.pfFlags,
      nobits: false,
      region: 'ROM',
      inFile: true,
    },
    {
      name: '.rodata',
      addr: rodataAddr,
      lma: rodataAddr,
      lmaRegion: 'ROM',
      offset: rodataOffset,
      size: rodata.size,
      align: rodata.align,
      pfFlags: rodata.pfFlags,
      nobits: false,
      region: 'ROM',
      inFile: true,
    },
    {
      name: '.data',
      addr: dataAddr,
      lma: dataLma,
      lmaRegion: config.dataAtRom ? 'ROM' : 'RAM',
      offset: dataOffset,
      size: data.size,
      align: data.align,
      pfFlags: data.pfFlags,
      nobits: false,
      region: 'RAM',
      inFile: true,
    },
    {
      name: '.bss',
      addr: bssAddr,
      lma: bssLma,
      lmaRegion: config.dataAtRom ? 'ROM' : 'RAM',
      offset: bssOffset,
      size: bss.size,
      align: bss.align,
      pfFlags: bss.pfFlags,
      nobits: true,
      region: 'RAM',
      inFile: false,
    },
  );

  const romOverflow = overflowFor('ROM', ROM_ORIGIN, config.romLength, sections);
  if (romOverflow) errors.push(romOverflow);
  const ramOverflow = overflowFor('RAM', ramOrigin, RAM_LENGTH, sections);
  if (ramOverflow) errors.push(ramOverflow);

  const romBlocks: LaneBlock[] = sections
    .filter((section) => section.region === 'ROM')
    .map((section) => ({
      kind: 'section' as const,
      name: section.name,
      addr: section.addr,
      size: section.size,
    }));
  if (config.dataAtRom) {
    romBlocks.push({
      kind: 'lma',
      name: '.data 加载镜像',
      addr: dataLma,
      size: data.size,
      detail: 'AT> ROM · LMA，没有对应的 VMA 节',
    });
  }
  romBlocks.sort((a, b) => (a.addr < b.addr ? -1 : a.addr > b.addr ? 1 : 0));

  const ramBlocks: LaneBlock[] = sections
    .filter((section) => section.region === 'RAM')
    .map((section) => ({
      kind: 'section' as const,
      name: section.name,
      addr: section.addr,
      size: section.size,
      ...(config.dataAtRom
        ? section.name === '.data'
          ? { detail: `VMA 在 RAM，LMA 在 ROM ${hex(dataLma)}` }
          : { detail: `NOLOAD · LMA 在 ROM ${hex(bssLma)}` }
        : {}),
    }));

  const lanes: SandboxLane[] = [
    {
      id: 'ROM',
      title: `ROM (rx) · ORIGIN ${hex(ROM_ORIGIN)} · LENGTH ${hex(config.romLength)}`,
      origin: ROM_ORIGIN,
      length: config.romLength,
      blocks: romBlocks,
    },
    {
      id: 'RAM',
      title: `RAM (rw) · ORIGIN ${hex(ramOrigin)} · LENGTH ${hex(RAM_LENGTH)}`,
      origin: ramOrigin,
      length: RAM_LENGTH,
      blocks: ramBlocks,
    },
  ];

  if (errors.length > 0) {
    return {
      ok: false,
      config,
      preset: detectPreset(config),
      sections,
      segments: [],
      lanes,
      warnings,
      errors,
    };
  }

  const segments: SimulatedSegment[] = [];
  const pushLoad = (
    name: string,
    pfFlags: number,
    offset: bigint,
    addr: bigint,
    lma: bigint,
    filesz: bigint,
    memsz: bigint,
    mapped: TinySectionName[],
  ) => {
    segments.push({
      index: segments.length,
      type: PROGRAM_TYPE_LOAD,
      typeName: 'LOAD',
      pfFlags,
      offset,
      vaddr: addr,
      paddr: lma,
      filesz,
      memsz,
      align: PAGE_SIZE,
      sections: mapped,
      ...(name ? { note: `${name} PHDR` } : {}),
    });
  };

  if (config.explicitPhdrs) {
    pushLoad('text', text.pfFlags, textOffset, textAddr, textAddr, text.size, text.size, ['.text']);
    pushLoad('rodata', rodata.pfFlags, rodataOffset, rodataAddr, rodataAddr, rodata.size, rodata.size, ['.rodata']);
    pushLoad(
      'data',
      data.pfFlags,
      dataOffset,
      dataAddr,
      dataLma,
      data.size,
      config.dataAtRom ? data.size : bssAddr + bss.size - dataAddr,
      config.dataAtRom ? ['.data'] : ['.data', '.bss'],
    );
    if (config.dataAtRom) {
      pushLoad('bss', bss.pfFlags, bssAddr % PAGE_SIZE, bssAddr, bssLma, 0n, bss.size, ['.bss']);
    }
  } else {
    // No PHDRS block: ld synthesizes LOAD segments from section flags and appends GNU_STACK.
    pushLoad('', text.pfFlags, textOffset, textAddr, textAddr, text.size, text.size, ['.text']);
    pushLoad('', rodata.pfFlags, rodataOffset, rodataAddr, rodataAddr, rodata.size, rodata.size, ['.rodata']);
    pushLoad(
      '',
      data.pfFlags,
      dataOffset,
      dataAddr,
      dataLma,
      data.size,
      bssAddr + bss.size - dataAddr,
      ['.data', '.bss'],
    );
    segments.push({
      index: segments.length,
      type: PROGRAM_TYPE_GNU_STACK,
      typeName: 'GNU_STACK',
      pfFlags: 6,
      offset: 0n,
      vaddr: 0n,
      paddr: 0n,
      filesz: 0n,
      memsz: 0n,
      align: 0x10n,
      sections: [],
      note: 'ld 自动合成',
    });
  }

  return {
    ok: true,
    config,
    preset: detectPreset(config),
    sections,
    segments,
    lanes,
    warnings,
    errors,
  };
}

export function simulateLayout(config: SandboxConfig, input: TinyInputSection[]): SimulationResult {
  const normalized = normalizeConfig(config);
  if (normalized.script === 'default') return simulateDefault(input);
  return simulateCustom(normalized, input);
}

function hex(value: bigint): string {
  return `0x${value.toString(16)}`;
}

/**
 * Build the teaching script fragment shown in the sandbox for a custom
 * configuration. It mirrors the MEMORY / SECTIONS / PHDRS / AT> subset the
 * model simulates; it is never handed to GNU ld in the browser.
 */
export function buildCustomSnippet(config: SandboxConfig): string {
  const c = normalizeConfig(config);
  const ramOrigin = c.dataAtRom ? RAM_LMA_BASE : RAM_BASE;
  const lines: string[] = [
    '/* 教学模拟脚本片段（根据当前开关生成，未交给 GNU ld 重新链接） */',
    'ENTRY(_start)',
    '',
  ];

  if (!c.separatePages) {
    if (c.romLength === ROM_SMALL_LENGTH) {
      lines.push(
        'MEMORY { ROM (rx) : ORIGIN = 0x400000, LENGTH = 0x20 }',
        '',
        'SECTIONS {',
        '  . = 0x400000;',
        '  .text   : { *(.text .text.*) }       > ROM',
        '  .rodata : { *(.rodata .rodata.*) }   > ROM',
        '  .data   : { *(.data .data.*) }       > ROM',
        '  .bss    : { *(.bss .bss.*) *(COMMON) } > ROM',
        '  /DISCARD/ : { *(.comment) *(.note.GNU-stack) *(.note.gnu.property) *(.eh_frame*) }',
        '}',
      );
    } else {
      lines.push(
        'SECTIONS {',
        '  . = 0x400000;',
        '  .text   : { *(.text .text.*) }',
        '  .rodata : { *(.rodata .rodata.*) }',
        '  .data   : { *(.data .data.*) }',
        '  .bss    : { *(.bss .bss.*) *(COMMON) }',
        '  /DISCARD/ : { *(.comment) *(.note.GNU-stack) *(.note.gnu.property) *(.eh_frame*) }',
        '}',
        '',
        '/* 未写 PHDRS：同一页里的 .text/.rodata/.data/.bss 被 ld 合并为单个 RWE LOAD */',
      );
    }
    return `${lines.join('\n')}\n`;
  }

  lines.push(
    'MEMORY {',
    `  ROM (rx) : ORIGIN = 0x400000, LENGTH = ${hex(c.romLength)}`,
    `  RAM (rw) : ORIGIN = ${hex(ramOrigin)}, LENGTH = ${hex(RAM_LENGTH)}`,
    '}',
    '',
  );

  if (c.explicitPhdrs) {
    lines.push(
      'PHDRS {',
      '  text   PT_LOAD FLAGS(5);',
      '  rodata PT_LOAD FLAGS(4);',
      '  data   PT_LOAD FLAGS(6);',
      ...(c.dataAtRom ? ['  bss    PT_LOAD FLAGS(6);'] : []),
      '}',
      '',
    );
  }

  lines.push(
    'SECTIONS {',
    '  . = 0x400000;',
    `  .text : { *(.text .text.*) } > ROM${c.explicitPhdrs ? ' :text' : ''}`,
    `  .rodata ALIGN(0x1000) : { *(.rodata .rodata.*) } > ROM${c.explicitPhdrs ? ' :rodata' : ''}`,
    `  . = ${hex(ramOrigin)};`,
    `  .data : { *(.data .data.*) } > RAM${c.dataAtRom ? ' AT> ROM' : ''}${c.explicitPhdrs ? ' :data' : ''}`,
    `  .bss (NOLOAD) : { *(.bss .bss.*) *(COMMON) } > RAM${c.explicitPhdrs ? (c.dataAtRom ? ' :bss' : ' :data') : ''}`,
    '  /DISCARD/ : { *(.comment) *(.note.GNU-stack) *(.note.gnu.property) *(.eh_frame*) }',
    '}',
  );
  if (!c.explicitPhdrs) {
    lines.push('', '/* 未写 PHDRS：ld 按节权限自动合成 LOAD 段，并追加 GNU_STACK */');
  }
  return `${lines.join('\n')}\n`;
}

/* ------------------------------------------------------------------ */
/* Comparison with real readelf facts                                  */
/* ------------------------------------------------------------------ */

export type RealProgramHeaderFact = {
  index: number;
  type: number;
  flags: number;
  offset: number;
  vaddr: number;
  paddr: number;
  filesz: number;
  memsz: number;
  align: number;
};

export type RealSectionFact = {
  name: string;
  addr: number;
  offset: number;
  size: number;
};

export type RealTinyFacts = {
  programHeaders: RealProgramHeaderFact[];
  sections: RealSectionFact[];
};

export type ComparisonCheck = {
  group: string;
  label: string;
  simulated: string;
  real: string;
  match: boolean;
};

export type LayoutComparison = {
  ok: boolean;
  checks: ComparisonCheck[];
  matched: number;
  total: number;
};

const COMPARE_SECTION_NAMES: TinySectionName[] = ['.text', '.rodata', '.data', '.bss'];
const HEX = (value: bigint | number) => `0x${BigInt(value).toString(16)}`;

/**
 * Compare a simulation against the manifest's readelf-derived facts.
 * Output sections are compared by addr / size / offset; every program-header
 * field (including p_paddr, which carries the LMA) is compared as well.
 * NOBITS .bss offsets are included because GNU ld's placeholder happens to
 * match for all four tiny outputs, though the field is not file content.
 */
export function compareSimulationWithReal(
  simulation: SimulationResult,
  real: RealTinyFacts,
): LayoutComparison {
  const checks: ComparisonCheck[] = [];
  const add = (group: string, label: string, simulated: string, realValue: string) => {
    checks.push({ group, label, simulated, real: realValue, match: simulated === realValue });
  };

  for (const name of COMPARE_SECTION_NAMES) {
    const simulated = findSection(simulation, name);
    const actual = real.sections.find((section) => section.name === name);
    if (!simulated || !actual) {
      add(`节 ${name}`, '存在', simulated ? '有' : '无', actual ? '有' : '无');
      continue;
    }
    add(`节 ${name}`, 'addr', HEX(simulated.addr), HEX(actual.addr));
    add(`节 ${name}`, 'size', HEX(simulated.size), HEX(actual.size));
    add(`节 ${name}`, 'offset', HEX(simulated.offset), HEX(actual.offset));
  }

  add(
    '程序头',
    '数量',
    String(simulation.segments.length),
    String(real.programHeaders.length),
  );

  const count = Math.max(simulation.segments.length, real.programHeaders.length);
  for (let index = 0; index < count; index += 1) {
    const simulated = simulation.segments[index];
    const actual = real.programHeaders[index];
    const group = `段 #${index}`;
    if (!simulated || !actual) {
      add(group, '存在', simulated ? simulated.typeName : '无', actual ? '有' : '无');
      continue;
    }
    add(group, 'type', HEX(simulated.type), HEX(actual.type));
    add(group, 'flags', HEX(simulated.pfFlags), HEX(actual.flags));
    add(group, 'offset', HEX(simulated.offset), HEX(actual.offset));
    add(group, 'vaddr', HEX(simulated.vaddr), HEX(actual.vaddr));
    add(group, 'paddr', HEX(simulated.paddr), HEX(actual.paddr));
    add(group, 'filesz', HEX(simulated.filesz), HEX(actual.filesz));
    add(group, 'memsz', HEX(simulated.memsz), HEX(actual.memsz));
    add(group, 'align', HEX(simulated.align), HEX(actual.align));
  }

  const matched = checks.filter((check) => check.match).length;
  return { ok: matched === checks.length, checks, matched, total: checks.length };
}

export type RealOverflowDiagnostic = {
  region: string;
  overflowBytes: number;
  section?: string;
};

/** Parse the real GNU ld stderr recorded in the tiny overflow scenario. */
export function parseLdOverflow(stderr: string): RealOverflowDiagnostic | null {
  const overflow = stderr.match(/region [`']([A-Za-z0-9_]+)' overflowed by (\d+) bytes?/);
  if (!overflow) return null;
  const section = stderr.match(/section [`']([^']+)' will not fit in region/);
  return {
    region: overflow[1],
    overflowBytes: Number.parseInt(overflow[2], 10),
    ...(section ? { section: section[1] } : {}),
  };
}

/** Parse the "Section to Segment mapping:" block of readelf -lW. */
export function parseReadelfSegmentMapping(raw: string): string[][] {
  const lines = raw.split('\n');
  const start = lines.findIndex((line) => line.trim().startsWith('Section to Segment mapping:'));
  if (start === -1) return [];
  const mapping: string[][] = [];
  let inBlock = false;
  for (let i = start + 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.trim() === '') continue;
    const match = line.match(/^\s+(\d+)\s+(.*)$/);
    if (!match) {
      if (inBlock) break;
      continue;
    }
    inBlock = true;
    const names = match[2].trim().split(/\s+/).filter(Boolean);
    mapping[Number.parseInt(match[1], 10)] = names;
  }
  return mapping;
}
