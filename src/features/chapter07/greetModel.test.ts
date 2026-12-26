// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseElf } from '../../core/elf';
import type { SamplesManifest } from '../../data/samples';
import { buildGreetFlowSteps, buildGreetPltFlow, type GreetElfArtifact } from './greetModel';

const manifest = JSON.parse(
  readFileSync(path.resolve(process.cwd(), 'public/samples/manifest.json'), 'utf8'),
) as SamplesManifest;
const greetSample = manifest.samples.find((sample) => sample.id === 'greet')!;

function loadArtifact(id: string): GreetElfArtifact {
  const artifact = greetSample.artifacts.find((candidate) => candidate.id === id);
  if (!artifact) throw new Error(`artifact not found: ${id}`);
  const bytes = new Uint8Array(
    readFileSync(path.resolve(process.cwd(), 'public/samples', artifact.path)),
  );
  const parsed = parseElf(bytes);
  if (!parsed.ok) throw new Error(parsed.error.message);
  return {
    id,
    path: artifact.path,
    elf: parsed.value,
    bytes,
    artifact,
    ...(artifact.readelf ? { readelf: artifact.readelf } : {}),
  };
}

const consumer = loadArtifact('greet_lazy');
const library = loadArtifact('libgreet.so.1');
const flow = buildGreetPltFlow(consumer, library);

describe('CH07 single-sample greet_lazy + libgreet.so.1 model', () => {
  it('derives the lazy first-call facts from real ELF bytes', () => {
    expect(flow.model.decodeWarnings).toEqual([]);
    expect(flow.model.bindNow).toBe(false);
    expect(flow.model.pltGot).toBe(0x3fe8);
    expect(flow.model.plt0).toMatchObject({
      address: 0x1020,
      pushTarget: 0x3ff0,
      jumpTarget: 0x3ff8,
    });
    expect(flow.entry).toMatchObject({
      index: 0,
      symbolDisplayName: 'greet@GREET_1.0',
      relocationTypeName: 'R_X86_64_JUMP_SLOT',
      relOffset: 0x4000,
      pltSecStub: 0x1070,
      pltPushStub: 0x1030,
      gotSlotIndex: 3,
      permsBefore: 'rw-p',
      permsAfter: 'rw-p',
      inRelro: false,
    });
    expect(flow.entry.initialGotValue).toBe(0x1030n);
    expect(flow.entry.initialGotMatchesPltPush).toBe(true);
    expect(flow.entry.resolvedTarget).toMatchObject({
      module: 'libgreet.so.1',
      symbol: 'greet',
      version: 'GREET_1.0',
      valueOffset: 0x1119,
      kind: 'sample-library',
    });
    expect(flow.callSite).toMatchObject({
      address: 0x11be,
      bytesHex: 'e8 ad fe ff ff',
      target: 0x1070,
      targetSymbol: 'greet',
    });
    expect(flow.interp).toBe('/lib64/ld-linux-x86-64.so.2');
    expect(flow.mainVa).toBe(0x1189);
    expect(flow.mainSize).toBe(92);
    expect(flow.perms.relro).toMatchObject({
      present: true,
      rawStart: 0x3db0,
      memsz: 0x250,
      protectStart: 0x3000,
      protectEnd: 0x4000,
    });
    expect(flow.libraryDynamic).toMatchObject({
      soname: 'libgreet.so.1',
      bindNow: true,
    });
    expect(flow.libraryEntry).toMatchObject({
      symbolName: 'printf',
      relOffset: 0x3fd8,
      permsAfter: 'r--p',
      inRelro: true,
    });
    expect(flow.libraryCallSite).toMatchObject({
      address: 0x1146,
      target: 0x1050,
    });
  });

  it('renders the whole lazy call as nine connected steps without step controls', () => {
    const steps = buildGreetFlowSteps(flow);
    expect(steps).toHaveLength(9);
    expect(steps.map((step) => step.id)).toEqual([
      'call-greet',
      'plt-sec',
      'got-initial',
      'plt-push',
      'plt0',
      'resolve',
      'write-got',
      'enter-lib',
      'return-main',
    ]);
    const call = steps.find((step) => step.id === 'call-greet')!;
    expect(call.place).toContain('0x11be');
    expect(call.place).toContain('e8 ad fe ff ff');
    expect(call.place).toContain('0x1070');
    const got = steps.find((step) => step.id === 'got-initial')!;
    expect(got.detail).toContain('0x00001030');
    expect(got.detail).toContain('0x1030');
    expect(steps.find((step) => step.id === 'write-got')!.detail).toContain('0x1119');
    expect(steps.find((step) => step.id === 'enter-lib')!.place).toBe('base + 0x1119');
  });
});
