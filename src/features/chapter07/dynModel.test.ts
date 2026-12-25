// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseElf, type ParsedElf } from '../../core/elf';
import type { SamplesManifest } from '../../data/samples';
import { bytesHex, hexPad } from '../../lib/format';
import {
  buildPltModel,
  buildPltTimeline,
  computePagePerms,
  dynVersionRows,
  evaluateVersionMatch,
  exportedVersionNodes,
  extractDynExports,
  findPltCallSites,
  gotStateAtStep,
  pagePermFor,
  requiredVersionsFor,
  summarizeDynamic,
  versionDefs,
  versionNeeds,
  type DynElfInput,
  type PltModel,
} from './dynModel';

const manifest = JSON.parse(
  readFileSync(path.resolve(process.cwd(), 'public/samples/manifest.json'), 'utf8'),
) as SamplesManifest;
const greetSample = manifest.samples.find((sample) => sample.id === 'greet')!;

function loadInput(id: string): DynElfInput & { bytes: Uint8Array } {
  const artifact = greetSample.artifacts.find((candidate) => candidate.id === id);
  if (!artifact) throw new Error(`artifact not found: ${id}`);
  const bytes = new Uint8Array(readFileSync(path.resolve(process.cwd(), 'public/samples', artifact.path)));
  const parsed = parseElf(bytes);
  if (!parsed.ok) throw new Error(parsed.error.message);
  return { id, path: artifact.path, elf: parsed.value, bytes };
}

const IDS = [
  'libgreet.so.1',
  'greet',
  'greet_lazy',
  'greet_norelro',
  'greet_nopie',
  'greet_rpath',
  'greet_badrunpath',
  'greet_nosoname',
  'libgreet_nosoname.so',
  'libgreet_preload.so',
  'alt_good/libgreet.so.1',
  'alt_badver/libgreet.so.1',
  'alt_unversioned/libgreet.so.1',
  'greet_dlopen',
  'ifunc_demo',
] as const;

const inputs = new Map<string, DynElfInput>(IDS.map((id) => [id, loadInput(id)]));
const libExports = extractDynExports(inputs.get('libgreet.so.1')!.elf);

function modelOf(id: string): PltModel {
  const input = inputs.get(id)!;
  return buildPltModel(input.elf, input.bytes, { libExports, libModule: 'libgreet.so.1' });
}

function elfOf(id: string): ParsedElf {
  return inputs.get(id)!.elf;
}

describe('PLT/GOT model · real greet binaries', () => {
  it('decodes greet_lazy .plt / .plt.sec / .got.plt / .rela.plt byte-for-byte', () => {
    const input = inputs.get('greet_lazy')!;
    const model = modelOf('greet_lazy');
    expect(model.decodeWarnings).toEqual([]);
    expect(model.bindNow).toBe(false);
    expect(model.bindNowReasons).toEqual([]);
    expect(model.pltGot).toBe(0x3fe8);
    expect(model.plt0).toMatchObject({
      address: 0x1020,
      pushTarget: 0x3ff0,
      jumpTarget: 0x3ff8,
    });
    expect(model.plt0?.bytes).toHaveLength(16);
    expect(bytesHex(model.plt0!.bytes)).toBe(
      'ff 35 ca 2f 00 00 ff 25 cc 2f 00 00 0f 1f 40 00',
    );

    expect(model.entries.map((entry) => entry.symbolName)).toEqual([
      'greet',
      'printf',
      'greet_version',
    ]);
    expect(model.entries.map((entry) => entry.symbolDisplayName)).toEqual([
      'greet@GREET_1.0',
      'printf@GLIBC_2.2.5',
      'greet_version@GREET_1.0',
    ]);
    expect(model.entries.map((entry) => entry.relOffset)).toEqual([0x4000, 0x4008, 0x4010]);
    expect(model.entries.map((entry) => entry.pltSecStub)).toEqual([0x1070, 0x1080, 0x1090]);
    expect(model.entries.map((entry) => entry.pltPushStub)).toEqual([0x1030, 0x1040, 0x1050]);
    expect(model.entries.map((entry) => entry.initialGotValue)).toEqual([0x1030n, 0x1040n, 0x1050n]);
    expect(model.entries.every((entry) => entry.initialGotMatchesPltPush)).toBe(true);
    expect(model.entries.every((entry) => entry.relocationTypeName === 'R_X86_64_JUMP_SLOT')).toBe(true);
    expect(model.entries.every((entry) => entry.permsBefore === 'rw-p' && entry.permsAfter === 'rw-p')).toBe(true);
    expect(model.entries.every((entry) => entry.page === 0x4000 && !entry.inRelro)).toBe(true);

    // greet & greet_version resolve inside the sample library; printf resolves in libc.
    expect(model.entries[0].resolvedTarget).toMatchObject({
      module: 'libgreet.so.1',
      symbol: 'greet',
      version: 'GREET_1.0',
      valueOffset: libExports.greet.valueOffset,
      kind: 'sample-library',
    });
    expect(model.entries[2].resolvedTarget).toMatchObject({
      module: 'libgreet.so.1',
      symbol: 'greet_version',
      valueOffset: libExports.greet_version.valueOffset,
    });
    expect(model.entries[1].resolvedTarget).toMatchObject({
      module: 'libc.so.6',
      symbol: 'printf',
      version: 'GLIBC_2.2.5',
      kind: 'libc',
    });

    expect(model.reservedGot.map((slot) => slot.address)).toEqual([0x3fe8, 0x3ff0, 0x3ff8]);
    expect(model.reservedGot.map((slot) => slot.fileValue)).toEqual([0x3dc0n, 0n, 0n]);
    expect(model.reservedGot[0].source).toBe('真实 ELF 文件');
    expect(model.reservedGot[1].source).toContain('参考实现');

    // Every decoded instruction slice equals the bytes at its file offset.
    for (const entry of model.entries) {
      const fileOffset = Number(input.elf.sections.find((s) => s.name === '.plt.sec')!.offset) + (entry.pltSecStub! - 0x1070);
      expect(bytesHex(input.bytes.subarray(fileOffset, fileOffset + 16))).toBe(bytesHex(entry.pltSecBytes!));
      const pushOffset = Number(input.elf.sections.find((s) => s.name === '.plt')!.offset) + (entry.pltPushStub! - 0x1020);
      expect(bytesHex(input.bytes.subarray(pushOffset, pushOffset + 16))).toBe(bytesHex(entry.pltPushBytes!));
    }
  });

  it('finds real call sites in .text and verifies their call bytes', () => {
    const input = inputs.get('greet_lazy')!;
    const model = modelOf('greet_lazy');
    const sites = findPltCallSites(input.elf, input.bytes, model.entries);
    expect(sites.map((site) => ({ symbol: site.targetSymbol, address: site.address, target: site.target, bytes: site.bytesHex }))).toEqual([
      { symbol: 'greet', address: 0x11be, target: 0x1070, bytes: 'e8 ad fe ff ff' },
      { symbol: 'greet_version', address: 0x11c3, target: 0x1090, bytes: 'e8 c8 fe ff ff' },
      { symbol: 'printf', address: 0x11d9, target: 0x1080, bytes: 'e8 a2 fe ff ff' },
    ]);
    for (const site of sites) {
      expect(bytesHex(input.bytes.subarray(site.fileOffset, site.fileOffset + 5))).toBe(site.bytesHex);
    }
  });

  it.each(['greet', 'greet_lazy', 'greet_norelro', 'greet_nopie'] as const)(
    '%s: every .rela.plt entry agrees with the file GOT bytes, .plt stub and dynsym',
    (id) => {
      const input = inputs.get(id)!;
      const model = modelOf(id);
      expect(model.decodeWarnings).toEqual([]);
      expect(model.entries).toHaveLength(3);
      expect(model.entries.map((entry) => entry.symbolName)).toEqual(['greet', 'printf', 'greet_version']);
      for (const entry of model.entries) {
        expect(entry.initialGotMatchesPltPush).toBe(true);
        expect(entry.pltSecStub).toBeDefined();
        expect(entry.pltPushStub).toBeDefined();
        expect(entry.gotSlotFileOffset).toBeDefined();
        const fileValue = new DataView(
          input.bytes.buffer,
          input.bytes.byteOffset + entry.gotSlotFileOffset!,
          8,
        ).getBigUint64(0, true);
        expect(fileValue).toBe(entry.initialGotValue);
        expect(entry.relOffset).toBe(model.pltGot! + 24 + entry.index * 8);
      }
      expect(model.plt0?.pushTarget).toBe(model.pltGot! + 8);
      expect(model.plt0?.jumpTarget).toBe(model.pltGot! + 16);
    },
  );

  it('distinguishes lazy/partial, NOW/full and no-RELRO layouts', () => {
    const now = modelOf('greet');
    const norelro = modelOf('greet_norelro');

    expect(now.bindNow).toBe(true);
    expect(now.bindNowReasons).toEqual(['DT_FLAGS: BIND_NOW', 'DT_FLAGS_1: NOW']);
    expect(now.pltGot).toBe(0x3fa8);
    expect(now.entries.map((entry) => entry.relOffset)).toEqual([0x3fc0, 0x3fc8, 0x3fd0]);
    expect(now.entries.every((entry) => entry.permsAfter === 'r--p' && entry.inRelro)).toBe(true);
    expect(now.entries.every((entry) => entry.page === 0x3000)).toBe(true);
    expect(now.gotSections.map((section) => section.name)).toEqual(['.got']);
    expect(now.reservedGot.map((slot) => slot.address)).toEqual([0x3fa8, 0x3fb0, 0x3fb8]);
    expect(now.reservedGot[0].fileValue).toBe(0x3d98n);

    expect(norelro.bindNow).toBe(false);
    expect(norelro.entries.map((entry) => entry.relOffset)).toEqual([0x3350, 0x3358, 0x3360]);
    expect(norelro.entries.every((entry) => entry.permsAfter === 'rw-p' && !entry.inRelro)).toBe(true);
    expect(norelro.pltGot).toBe(0x3338);
  });

  it('computes real page permissions and RELRO page ranges from program headers', () => {
    const lazy = computePagePerms(elfOf('greet_lazy'));
    expect(lazy.relro).toMatchObject({
      present: true,
      rawStart: 0x3db0,
      rawEnd: 0x4000,
      protectStart: 0x3000,
      protectEnd: 0x4000,
    });
    expect(pagePermFor(lazy, 0x3fc0)).toMatchObject({ before: 'rw-p', after: 'r--p', inRelro: true });
    expect(pagePermFor(lazy, 0x4000)).toMatchObject({ before: 'rw-p', after: 'rw-p', inRelro: false });
    expect(pagePermFor(lazy, 0x3fe8)).toMatchObject({ after: 'r--p' });

    const now = computePagePerms(elfOf('greet'));
    expect(now.relro).toMatchObject({ rawStart: 0x3d88, rawEnd: 0x4000, protectStart: 0x3000, protectEnd: 0x4000 });
    expect(pagePermFor(now, 0x3fc0)).toMatchObject({ before: 'rw-p', after: 'r--p', inRelro: true });
    expect(pagePermFor(now, 0x4000)).toMatchObject({ after: 'rw-p' }); // .data in the next page stays writable

    const none = computePagePerms(elfOf('greet_norelro'));
    expect(none.relro.present).toBe(false);
    expect(none.pages.filter((page) => page.before === 'rw-p').every((page) => page.after === 'rw-p')).toBe(true);

    // libgreet.so.1 is BIND_NOW too: its GOT lives entirely in the RELRO page.
    const lib = computePagePerms(elfOf('libgreet.so.1'));
    expect(lib.relro).toMatchObject({ present: true, rawStart: 0x3da0, rawEnd: 0x4000, protectStart: 0x3000, protectEnd: 0x4000 });
    expect(pagePermFor(lib, 0x3fd8)).toMatchObject({ after: 'r--p' });
  });
});

describe('PLT/GOT call-flow timeline', () => {
  const lazy = inputs.get('greet_lazy')!;
  const lazyModel = modelOf('greet_lazy');
  const lazySites = findPltCallSites(lazy.elf, lazy.bytes, lazyModel.entries);

  it('lazy first call: GOT stub → .plt index push → PLT0 → resolve → GOT write-back → greet', () => {
    const timeline = buildPltTimeline(lazy.elf, lazyModel, {
      symbol: 'greet',
      call: 'first',
      callSites: lazySites,
      binaryLabel: 'greet_lazy',
    });
    expect(timeline.entryIndex).toBe(0);
    expect(timeline.callSite?.address).toBe(0x11be);
    expect(timeline.steps.map((step) => step.id)).toEqual([
      'relro-protect',
      'call',
      'plt-sec',
      'got-jump',
      'plt-push',
      'plt0',
      'resolve',
      'write-got',
      'enter-lib',
      'return',
      'second-direct',
    ]);
    expect(timeline.steps[0].layer).toBe('参考实现');
    for (const id of ['call', 'plt-sec', 'got-jump', 'plt-push', 'plt0']) {
      expect(timeline.steps.find((step) => step.id === id)?.layer).toBe('真实 ELF 字节');
    }
    const resolve = timeline.steps.find((step) => step.id === 'resolve')!;
    expect(resolve.caption).toContain('.rela.plt[0]');
    expect(resolve.log?.join('\n')).toContain('0x1119');
    const push = timeline.steps.find((step) => step.id === 'plt-push')!;
    expect(push.caption).toContain('68 00 00 00 00');
    expect(push.caption).toContain('push 0');
    const second = timeline.steps.find((step) => step.id === 'second-direct')!;
    expect(second.layer).toBe('教学模拟');

    // GOT slot stays at the real file stub before write-back, then holds the resolved target.
    const beforeWrite = gotStateAtStep(timeline, 6);
    expect(beforeWrite[3]).toBe('0x00001030');
    expect(beforeWrite[4]).toBe('0x00001040');
    expect(beforeWrite[5]).toBe('0x00001050');
    const afterWrite = gotStateAtStep(timeline, 7);
    expect(afterWrite[3]).toBe(lazyModel.entries[0].resolvedTarget.display);
    expect(afterWrite[3]).toContain('libgreet.so.1!greet');
    expect(afterWrite[3]).toContain(hexPad(libExports.greet.valueOffset));
    expect(afterWrite[4]).toBe('0x00001040'); // printf slot untouched so far
    // File initial values remain the real .plt stubs in the timeline seed.
    expect(timeline.initialGot[0]).toBe('0x00003dc0');
    expect(timeline.initialGot[1]).toBe('0x00000000');
    expect(timeline.initialGot[2]).toBe('0x00000000');
  });

  it('lazy second call: GOT already filled, no .plt push or resolver', () => {
    const timeline = buildPltTimeline(lazy.elf, lazyModel, {
      symbol: 'greet',
      call: 'second',
      callSites: lazySites,
      binaryLabel: 'greet_lazy',
    });
    expect(timeline.steps.map((step) => step.id)).toEqual([
      'relro-protect',
      'call',
      'plt-sec',
      'got-direct',
      'enter-lib',
      'return',
    ]);
    expect(timeline.initialGotOverrides[3]).toContain('libgreet.so.1!greet');
    const state = gotStateAtStep(timeline, 0);
    expect(state[3]).toContain('base + 0x1119');
    const direct = timeline.steps.find((step) => step.id === 'got-direct')!;
    expect(direct.caption).toContain('保留上一次解析结果');
  });

  it('NOW mode: resolves all JUMP_SLOTs before main, then calls go straight through GOT', () => {
    const now = inputs.get('greet')!;
    const model = modelOf('greet');
    const sites = findPltCallSites(now.elf, now.bytes, model.entries);
    const timeline = buildPltTimeline(now.elf, model, {
      symbol: 'greet',
      call: 'first',
      callSites: sites,
      binaryLabel: 'greet',
    });
    expect(timeline.steps.map((step) => step.id)).toEqual([
      'now-load',
      'relro-protect',
      'call',
      'plt-sec',
      'got-direct',
      'enter-lib',
      'return',
    ]);
    expect(timeline.steps[0].gotWrites).toHaveLength(3);
    expect(timeline.steps[0].gotWrites?.map((write) => write.slotIndex)).toEqual([3, 4, 5]);
    expect(timeline.steps[1].caption).toContain('full RELRO');
    expect(timeline.steps[1].caption).toContain('r--p');
    const afterLoad = gotStateAtStep(timeline, 1);
    expect(afterLoad[3]).toContain('libgreet.so.1!greet');
    expect(afterLoad[5]).toContain('libgreet.so.1!greet_version');
    expect(afterLoad[4]).toContain('libc.so.6!printf');
    expect(timeline.steps.some((step) => step.id === 'resolve' || step.id === 'plt-push')).toBe(false);
  });

  it('no-RELRO lazy mode keeps the lazy path but drops the RELRO protection step', () => {
    const norelro = inputs.get('greet_norelro')!;
    const model = modelOf('greet_norelro');
    const sites = findPltCallSites(norelro.elf, norelro.bytes, model.entries);
    const timeline = buildPltTimeline(norelro.elf, model, {
      symbol: 'greet',
      call: 'first',
      callSites: sites,
      binaryLabel: 'greet_norelro',
    });
    expect(timeline.steps.map((step) => step.id)).toEqual([
      'call',
      'plt-sec',
      'got-jump',
      'plt-push',
      'plt0',
      'resolve',
      'write-got',
      'enter-lib',
      'return',
      'second-direct',
    ]);
  });

  it('printf flow uses real call site 0x11d9 and a symbolic libc target', () => {
    const timeline = buildPltTimeline(lazy.elf, lazyModel, {
      symbol: 'printf',
      call: 'first',
      callSites: lazySites,
      binaryLabel: 'greet_lazy',
    });
    expect(timeline.entryIndex).toBe(1);
    expect(timeline.callSite?.address).toBe(0x11d9);
    expect(timeline.steps.find((step) => step.id === 'resolve')?.caption).toContain('printf@GLIBC_2.2.5');
    const after = gotStateAtStep(timeline, 7);
    expect(after[4]).toContain('libc.so.6!printf');
    expect(after[4]).toContain('GLIBC_2.2.5');
    expect(after[3]).toBe('0x00001030');
  });
});

describe('SONAME, version scripts and dynamic-loader experiments', () => {
  it('summarizes real DT_NEEDED / DT_SONAME / RUNPATH / RPATH / FLAGS tags', () => {
    const lib = summarizeDynamic(elfOf('libgreet.so.1'));
    expect(lib).toMatchObject({ soname: 'libgreet.so.1', needed: ['libc.so.6'], bindNow: true });
    expect(lib.flags).toEqual(['BIND_NOW']);
    expect(lib.flags1).toEqual(['NOW']);

    const lazy = summarizeDynamic(elfOf('greet_lazy'));
    expect(lazy).toMatchObject({ needed: ['libgreet.so.1', 'libc.so.6'], runpath: '$ORIGIN', bindNow: false });
    expect(lazy.soname).toBeUndefined();
    expect(lazy.rpath).toBeUndefined();

    const rpath = summarizeDynamic(elfOf('greet_rpath'));
    expect(rpath).toMatchObject({ rpath: '$ORIGIN', bindNow: true });
    expect(rpath.runpath).toBeUndefined();
    expect(rpath.bindNowReasons).toEqual(['DT_BIND_NOW', 'DT_FLAGS_1: NOW']);

    expect(summarizeDynamic(elfOf('greet_badrunpath')).runpath).toBe('$ORIGIN/nowhere');

    const nosonameLib = summarizeDynamic(elfOf('libgreet_nosoname.so'));
    expect(nosonameLib.soname).toBeUndefined();
    expect(nosonameLib.needed).toEqual(['libc.so.6']);
    const nosonameExe = summarizeDynamic(elfOf('greet_nosoname'));
    expect(nosonameExe.needed).toEqual(['libgreet_nosoname.so', 'libc.so.6']);
    expect(nosonameExe.runpath).toBe('$ORIGIN');

    expect(summarizeDynamic(elfOf('libgreet_preload.so')).soname).toBe('libgreet_preload.so');
    expect(summarizeDynamic(elfOf('greet_dlopen')).needed).toEqual(['libc.so.6']);
  });

  it('extracts real dynsym exports, verdef / verneed and matches GREET_1.0 correctly', () => {
    expect(libExports.greet).toMatchObject({ valueOffset: 0x1119, version: 'GREET_1.0', type: 2 });
    expect(libExports.greet_version).toMatchObject({ valueOffset: 0x114e, version: 'GREET_1.0', type: 2 });
    expect(libExports.libgreet_tag).toBeUndefined();

    const lazy = elfOf('greet_lazy');
    expect(requiredVersionsFor(lazy, 'libgreet.so.1')).toEqual(['GREET_1.0']);
    expect(versionNeeds(lazy).map((need) => need.file)).toEqual(['libgreet.so.1', 'libc.so.6']);
    expect(versionNeeds(lazy)[1].versions).toEqual(['GLIBC_2.2.5', 'GLIBC_2.34']);

    expect(exportedVersionNodes(elfOf('libgreet.so.1'))).toEqual(['GREET_1.0']);
    expect(exportedVersionNodes(elfOf('alt_good/libgreet.so.1'))).toEqual(['GREET_1.0']);
    expect(exportedVersionNodes(elfOf('alt_badver/libgreet.so.1'))).toEqual(['GREET_2.0']);
    expect(exportedVersionNodes(elfOf('alt_unversioned/libgreet.so.1'))).toEqual([]);
    expect(versionDefs(elfOf('alt_unversioned/libgreet.so.1'))).toEqual([]);
    expect(versionDefs(elfOf('libgreet.so.1'))[0]).toMatchObject({ isBase: true, names: ['libgreet.so.1'] });

    const rows = dynVersionRows(lazy);
    expect(rows.find((row) => row.name === 'greet')).toMatchObject({
      versionName: 'GREET_1.0',
      kindLabel: 'verneed',
      defined: false,
    });
    expect(rows.find((row) => row.name === 'printf')).toMatchObject({
      versionName: 'GLIBC_2.2.5',
      kindLabel: 'verneed',
    });
    expect(rows.every((row) => !row.defined)).toBe(true); // executable .dynsym only lists imports
    const libRows = dynVersionRows(elfOf('libgreet.so.1'));
    expect(libRows.find((row) => row.name === 'greet')).toMatchObject({
      versionName: 'GREET_1.0',
      kindLabel: 'verdef',
      defined: true,
      valueOffset: 0x1119,
    });

    const required = requiredVersionsFor(lazy, 'libgreet.so.1');
    expect(evaluateVersionMatch(required, elfOf('libgreet.so.1')).status).toBe('match');
    expect(evaluateVersionMatch(required, elfOf('alt_good/libgreet.so.1')).status).toBe('match');
    expect(evaluateVersionMatch(required, elfOf('alt_badver/libgreet.so.1'))).toMatchObject({
      status: 'missing',
      candidateVersions: ['GREET_2.0'],
      missing: ['GREET_1.0'],
    });
    expect(evaluateVersionMatch(required, elfOf('alt_unversioned/libgreet.so.1')).status).toBe('unversioned');
  });

  it('finds the real R_X86_64_IRELATIVE relocation and STT_GNU_IFUNC symbol in ifunc_demo', () => {
    const ifunc = inputs.get('ifunc_demo')!;
    const relocs = ifunc.elf.relocations.flatMap((section) => section.entries);
    const irelative = relocs.find((entry) => entry.typeName === 'R_X86_64_IRELATIVE');
    expect(irelative).toBeDefined();
    expect(Number(irelative!.offset)).toBe(0x3fd0);
    expect(Number(irelative!.addend)).toBe(Number(ifunc.elf.symbolTables.flatMap((t) => t.entries).find((s) => s.name === 'resolve_version')!.value));
    // current_version is a local static IFUNC → in .symtab (not .dynsym), type STT_GNU_IFUNC (10).
    const allSymbols = ifunc.elf.symbolTables.flatMap((table) => table.entries);
    const ifuncSymbol = allSymbols.find((symbol) => symbol.name === 'current_version');
    expect(ifuncSymbol?.type).toBe(10);
    expect(Number(ifuncSymbol?.value)).toBe(Number(irelative!.addend));
  });

  it('records the real loader outcomes for the search-path / preload / version matrix', () => {
    const experiments = new Map((greetSample.experiments ?? []).map((item) => [item.id, item]));
    expect(experiments.size).toBe(23);

    const lazyAltGood = experiments.get('search_greet_lazy_alt_good_nopreload')!;
    expect(lazyAltGood.exitCode).toBe(0);
    expect(lazyAltGood.stdout).toBe('Hello, ELF! (from alt_good/libgreet.so.1)\ngreet_version=777\n');

    // RPATH wins over LD_LIBRARY_PATH, RUNPATH loses to it.
    const rpathAltGood = experiments.get('search_greet_rpath_alt_good_nopreload')!;
    expect(rpathAltGood.exitCode).toBe(0);
    expect(rpathAltGood.stdout).toBe('Hello, ELF! (from libgreet.so.1)\ngreet_version=12\n');
    expect(experiments.get('search_greet_rpath_alt_badver_nopreload')?.exitCode).toBe(0);

    const badVer = experiments.get('search_greet_lazy_alt_badver_nopreload')!;
    expect(badVer.exitCode).toBe(1);
    expect(badVer.stderr).toContain("version `GREET_1.0' not found");
    expect(badVer.stderr).toContain('alt_badver/libgreet.so.1');
    expect(badVer.stdout).toBe('');

    const unversioned = experiments.get('search_greet_lazy_alt_unversioned_nopreload')!;
    expect(unversioned.exitCode).toBe(0);
    expect(unversioned.stderr).toContain('no version information available');
    expect(unversioned.stdout).toContain('greet_version=12');

    for (const id of ['search_greet_lazy_alt_good_preload', 'search_greet_rpath_alt_good_preload', 'search_greet_badrunpath_dot_preload']) {
      const preloaded = experiments.get(id)!;
      expect(preloaded.exitCode).toBe(0);
      expect(preloaded.stdout).toContain('preempted by libgreet_preload.so');
      expect(preloaded.stdout).toContain('greet_version=99');
    }

    const badRunpath = experiments.get('search_greet_badrunpath_default_nopreload')!;
    expect(badRunpath.exitCode).toBe(127);
    expect(badRunpath.stderr).toContain('error while loading shared libraries: libgreet.so.1: cannot open shared object file');
    expect(experiments.get('search_greet_badrunpath_dot_nopreload')?.exitCode).toBe(0);
    expect(experiments.get('search_greet_badrunpath_default_preload')?.exitCode).toBe(127);

    const nosoname = experiments.get('nosoname_run')!;
    expect(nosoname.stdout).toBe('Hello, ELF! (from libgreet_nosoname.so)\ngreet_version=12\n');
    const dlopenOk = experiments.get('dlopen_ok')!;
    expect(dlopenOk.stdout).toBe('Hello, dlopen! (from libgreet.so.1)\ngreet_version=12 (via dlsym)\n');
    const dlopenMissing = experiments.get('dlopen_missing')!;
    expect(dlopenMissing.exitCode).toBe(1);
    expect(dlopenMissing.stderr).toBe(
      'dlopen failed: ./nowhere/libgreet.so.1: cannot open shared object file: No such file or directory\n',
    );
  });
});
