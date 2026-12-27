// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseElf } from '../../core/elf';
import {
  type SampleArtifact,
  type SamplesManifest,
} from '../../data/samples';
import {
  CAPSTONE_LENSES,
  buildCapstoneTimeline,
  type CapstoneElfInput,
} from './capstoneModel';
import { CHALLENGE_QUESTIONS, CHALLENGE_TASKS, CHALLENGE_TOTAL } from './challengeModel';
import { CHEAT_GROUPS, SPEC_LINKS } from './cheatData';
import {
  buildCapstoneOverviewSummary,
  summarizeChallenge,
  summarizeExplorer,
  summarizeLayers,
  summarizeSamples,
  summarizeTimeline,
} from './overviewModel';
import type { CapstoneData } from './useCapstoneData';

const manifest = JSON.parse(
  readFileSync(path.resolve(process.cwd(), 'public/samples/manifest.json'), 'utf8'),
) as SamplesManifest;

function load(relative: string): CapstoneElfInput {
  const bytes = new Uint8Array(readFileSync(path.resolve(process.cwd(), 'public/samples', relative)));
  const parsed = parseElf(bytes);
  if (!parsed.ok) throw new Error(`${relative}: ${parsed.error.message}`);
  return { id: relative.split('/').at(-1) ?? relative, path: relative, bytes, elf: parsed.value };
}

function artifactOf(sampleId: string, artifactId: string): SampleArtifact {
  const sample = manifest.samples.find((candidate) => candidate.id === sampleId);
  const artifact = sample?.artifacts.find((candidate) => candidate.id === artifactId);
  if (!artifact) throw new Error(`missing artifact ${sampleId}/${artifactId}`);
  return artifact;
}

function buildData(): CapstoneData {
  const hello = manifest.samples.find((sample) => sample.id === 'hello');
  const helloPie = load('hello/hello_pie');
  const helloO = load('hello/hello.o');
  const tinyFlat = load('tiny/tiny_flat');
  const helloRun = {
    stdout: hello!.artifacts.find((artifact) => artifact.id === 'hello_pie')?.run?.stdout ?? '',
    exitCode: hello!.artifacts.find((artifact) => artifact.id === 'hello_pie')?.run?.exitCode ?? -1,
  };
  const timeline = buildCapstoneTimeline({
    sourceText: readFileSync(path.resolve(process.cwd(), 'public/samples/src/hello/hello.c'), 'utf8'),
    pipelineI: readFileSync(path.resolve(process.cwd(), 'public/samples/pipeline/pipeline.i'), 'utf8'),
    pipelineAsm: readFileSync(path.resolve(process.cwd(), 'public/samples/pipeline/pipeline_O0.s'), 'utf8'),
    linkScript: readFileSync(path.resolve(process.cwd(), 'public/samples/src/tiny/link_flat.ld'), 'utf8'),
    helloPie: { ...helloPie, run: helloRun },
    helloO,
    tinyFlat,
    helloRun,
  });
  return {
    manifest,
    artifacts: {
      helloPie: artifactOf('hello', 'hello_pie'),
      helloO: artifactOf('hello', 'hello.o'),
      tinyFlat: artifactOf('tiny', 'tiny_flat'),
    },
    timeline,
    elfCount: manifest.samples.reduce(
      (sum, sample) => sum + sample.artifacts.filter((artifact) => artifact.facts !== undefined).length,
      0,
    ),
  };
}

describe('CH10 overview / wrap-up summary model', () => {
  const data = buildData();

  it('summarizes manifest families, ELF count, runnable records and hello_pie header from real facts', () => {
    const summary = summarizeSamples(data);
    expect(summary.familyCount).toBe(6);
    expect(summary.artifactCount).toBe(52);
    expect(summary.elfCount).toBe(46);
    expect(summary.archiveCount).toBe(1);
    expect(summary.helloCommandCount).toBe(3);
    expect(summary.helloO.path).toBe('hello/hello.o');
    expect(summary.helloO.size).toBe(3704);
    expect(summary.helloPie.entry).toBe('0x1060');
    expect(summary.helloPie.typeName).toContain('ET_DYN');
    expect(summary.helloPie.stdout).toBe('Hello from ELF!');
    expect(summary.helloPie.exitCode).toBe(0);
  });

  it('derives station counts, layers, chapter hash and the 15-station story from the real timeline', () => {
    const summary = summarizeTimeline(data.timeline);
    expect(summary.stationCount).toBe(15);
    expect(summary.lensCount).toBe(CAPSTONE_LENSES.length);
    expect(summary.intro.index).toBe(1);
    expect(summary.intro.title).toContain('一行 C');
    expect(summary.finish.index).toBe(15);
    expect(summary.finish.title).toContain('一生回放');
    expect(summary.layers).toEqual(summarizeLayers(data.timeline.events));
    expect(summary.layerLabel).toBe('10 真实 ELF 数据 / 5 真实 + 参考 / 模拟');
    expect(summary.missingChapterLinks).toEqual([]);
    expect(summary.linkedChapterCount).toBe(8);
    expect(summary.linkedChapters).toContain('第 9 章 · 安全、调试与 ELF 家族');
    expect(summary.linkedChapters).toContain('第 3 章 · 从 C 到机器码：编译');
    expect(summary.load.title).toContain('execve');
    expect(summary.dynamic.title).toContain('ld.so');
    expect(summary.main.title).toContain('main');
    expect(summary.security.title).toContain('安全视角');
    expect(summary.debug.title).toContain('调试与剥离');
    expect(summary.review.title).toContain('回放');
    expect(summary.phaseChain).toBe('源码 → 编译 → 链接与布局 → ELF 文件 → 装载 → 动态链接 → 运行 → 退出 → 安全与调试 → 回望');
    expect(summary.stdoutFirst).toBe('Hello from ELF!');
    expect(summary.stdoutLines).toBe(1);
    expect(summary.newOutputIds).toEqual(['main']);
  });

  it('summarizes the challenge and cheat sheet counts from their definitions', () => {
    const challenge = summarizeChallenge();
    expect(challenge.questionCount).toBe(CHALLENGE_QUESTIONS.length);
    expect(challenge.taskCount).toBe(CHALLENGE_TASKS.length);
    expect(challenge.total).toBe(CHALLENGE_TOTAL);
    expect(challenge.timelineTaskLabel).toContain('装载');
    expect(challenge.explorerTaskLabel).toContain('自由探索');

    const explorer = summarizeExplorer();
    expect(explorer.lensCount).toBe(CAPSTONE_LENSES.length);
    expect(explorer.cheatGroupCount).toBe(CHEAT_GROUPS.length);
    expect(explorer.cheatCommandCount).toBe(
      CHEAT_GROUPS.reduce((sum, group) => sum + group.commands.length, 0),
    );
    expect(explorer.specLinkCount).toBe(SPEC_LINKS.length);
    expect(explorer.cautionGroupIds).toContain('ldd');
    expect(explorer.cautionCommandCount).toBeGreaterThanOrEqual(1);
    expect(explorer.lensIds).toEqual(CAPSTONE_LENSES.map((lens) => lens.id));
    expect(explorer.maxUploadLabel).toBe('64 MB');
    expect(explorer.workerThresholdLabel).toBe('1 MB');
  });

  it('aggregates the full overview summary from CapstoneData without touching the network', () => {
    const summary = buildCapstoneOverviewSummary(data);
    expect(summary.timeline.stationCount).toBe(15);
    expect(summary.samples.elfCount).toBe(46);
    expect(summary.challenge.total).toBe(15);
    expect(summary.explorer.specLinkCount).toBe(SPEC_LINKS.length);
    expect(summary.samples.helloPie.label).toBe('hello_pie');
    expect(summary.linkedChapterRange).toEqual({ firstIndex: 2, lastIndex: 9, label: '第 2–9 章' });
    expect(summary.firstMixedStation).toBe(7);
  });
});
