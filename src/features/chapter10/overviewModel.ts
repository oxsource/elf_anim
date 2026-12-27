import { getChapter } from '../../app/chapters';
import { describeElfType, describeMachine } from '../../core/elf';
import { hexPad } from '../../lib/format';
import { CAPSTONE_LENSES, type CapstoneEvent, type CapstoneTimeline } from './capstoneModel';
import { CHALLENGE_QUESTIONS, CHALLENGE_TASKS, CHALLENGE_TOTAL } from './challengeModel';
import { CHEAT_GROUPS, SPEC_LINKS } from './cheatData';
import { MAX_UPLOAD_BYTES, WORKER_THRESHOLD_BYTES } from './uploadModel';
import type { CapstoneData } from './useCapstoneData';

/**
 * Pure derivations for the CH10 overview and wrap-up. Every number, path and
 * station fact here is computed from the real manifest, the 15-station
 * timeline, challenge definitions and cheat sheet data; components only
 * render the result (no literal addresses or counts in JSX).
 */

export type StationSummary = {
  index: number;
  id: string;
  phase: CapstoneEvent['phase'];
  phaseLabel: string;
  layer: CapstoneEvent['layer'];
  title: string;
  chapterLabel: string;
  chapterHref?: string;
};

export type LayerCount = {
  layer: CapstoneEvent['layer'];
  label: string;
  count: number;
  ids: string[];
};

export type TimelineSummary = {
  stationCount: number;
  lensCount: number;
  intro: StationSummary;
  finish: StationSummary;
  layerLabel: string;
  layers: LayerCount[];
  phaseChain: string;
  linkedChapterCount: number;
  linkedChapters: string[];
  chapterLinks: number;
  missingChapterLinks: string[];
  load: StationSummary;
  dynamic: StationSummary;
  main: StationSummary;
  security: StationSummary;
  debug: StationSummary;
  review: StationSummary;
  stdoutFirst: string;
  stdoutLines: number;
  newOutputIds: string[];
};

export type SampleFamilySummary = {
  familyCount: number;
  artifactCount: number;
  elfCount: number;
  runnableCount: number;
  scenarioCount: number;
  experimentCount: number;
  archiveCount: number;
  helloCommandCount: number;
  helloO: { path: string; size: number };
  helloPie: {
    path: string;
    label: string;
    size: number;
    typeName: string;
    machineName: string;
    entry: string;
    stdout: string;
    exitCode: number;
  };
  tinyFlat: { path: string; size: number };
};

export type ChallengeSummary = {
  questionCount: number;
  taskCount: number;
  total: number;
  timelineTaskLabel: string;
  explorerTaskLabel: string;
};

export type ExplorerSummary = {
  lensCount: number;
  lensIds: string[];
  cheatGroupCount: number;
  cheatCommandCount: number;
  specLinkCount: number;
  cautionGroupIds: string[];
  cautionCommandCount: number;
  maxUploadLabel: string;
  workerThresholdLabel: string;
};

export type TimelineRangeSummary = {
  firstIndex: number;
  lastIndex: number;
  label: string;
};

export type CapstoneOverviewSummary = {
  timeline: TimelineSummary;
  samples: SampleFamilySummary;
  challenge: ChallengeSummary;
  explorer: ExplorerSummary;
  linkedChapterRange: TimelineRangeSummary;
  firstMixedStation: number;
};

const LAYER_TEXT: Record<CapstoneEvent['layer'], string> = {
  real: '真实 ELF 数据',
  mixed: '真实 + 参考 / 模拟',
  reference: '参考实现',
  sim: '教学模拟',
};

function toStation(event: CapstoneEvent): StationSummary {
  return {
    index: event.index + 1,
    id: event.id,
    phase: event.phase,
    phaseLabel: event.phaseLabel,
    layer: event.layer,
    title: event.title,
    chapterLabel: event.chapterLabel,
    chapterHref: event.chapterHref,
  };
}

function stationOf(events: CapstoneEvent[], id: string): CapstoneEvent {
  const found = events.find((event) => event.id === id);
  if (!found) throw new Error(`capstone timeline is missing station: ${id}`);
  return found;
}

export function summarizeLayers(events: CapstoneEvent[]): LayerCount[] {
  const order: CapstoneEvent['layer'][] = ['real', 'mixed', 'reference', 'sim'];
  return order
    .map((layer) => {
      const ids = events.filter((event) => event.layer === layer).map((event) => event.id);
      return { layer, label: LAYER_TEXT[layer], count: ids.length, ids };
    })
    .filter((entry) => entry.count > 0);
}

function phaseChainOf(events: CapstoneEvent[]): string {
  const labels: string[] = [];
  for (const event of events) {
    if (labels.at(-1) !== event.phaseLabel) labels.push(event.phaseLabel);
  }
  return labels.join(' → ');
}

export function summarizeTimeline(timeline: CapstoneTimeline): TimelineSummary {
  const events = timeline.events;
  if (events.length === 0) throw new Error('capstone timeline has no stations');
  const layers = summarizeLayers(events);
  const chapterIds = Array.from(
    new Set(
      events
        .map((event) => event.chapterHref?.match(/^\/ch\/(\d{2})/)?.[1])
        .filter((value): value is string => value !== undefined),
    ),
  ).sort();
  const chapters = chapterIds.map((id) => ({ id, chapter: getChapter(id) }));
  const linkedChapters = chapters
    .filter((entry) => entry.chapter !== undefined)
    .map((entry) => `第 ${Number(entry.id)} 章 · ${entry.chapter!.title}`);
  const missingChapterLinks = chapters
    .filter((entry) => entry.chapter === undefined)
    .map((entry) => entry.id);
  return {
    stationCount: events.length,
    lensCount: CAPSTONE_LENSES.length,
    intro: toStation(events[0]),
    finish: toStation(events[events.length - 1]),
    layerLabel: layers.map((entry) => `${entry.count} ${entry.label}`).join(' / '),
    layers,
    phaseChain: phaseChainOf(events),
    linkedChapterCount: linkedChapters.length,
    linkedChapters,
    chapterLinks: events.filter((event) => event.chapterHref !== undefined).length,
    missingChapterLinks,
    load: toStation(stationOf(events, 'load')),
    dynamic: toStation(stationOf(events, 'dynamic')),
    main: toStation(stationOf(events, 'main')),
    security: toStation(stationOf(events, 'security')),
    debug: toStation(stationOf(events, 'debug')),
    review: toStation(stationOf(events, 'review')),
    stdoutFirst: timeline.stdoutLines[0] ?? '',
    stdoutLines: timeline.stdoutLines.length,
    newOutputIds: events.filter((event) => (event.newOutput?.length ?? 0) > 0).map((event) => event.id),
  };
}

export function summarizeSamples(data: CapstoneData): SampleFamilySummary {
  const samples = data.manifest.samples;
  let artifactCount = 0;
  let elfCount = 0;
  let runnableCount = 0;
  let scenarioCount = 0;
  let experimentCount = 0;
  let archiveCount = 0;
  for (const sample of samples) {
    artifactCount += sample.artifacts.length;
    scenarioCount += sample.scenarios?.length ?? 0;
    experimentCount += sample.experiments?.length ?? 0;
    for (const artifact of sample.artifacts) {
      if (artifact.facts !== undefined) elfCount += 1;
      if (artifact.run !== undefined) runnableCount += 1;
      if (artifact.archive !== undefined) archiveCount += 1;
    }
  }
  const hello = samples.find((sample) => sample.id === 'hello');
  const helloPieArtifact =
    hello?.artifacts.find((artifact) => artifact.id === 'hello_pie') ?? undefined;
  const helloPieRun = helloPieArtifact?.run;
  // Real ELF header facts (e_type / e_machine / e_entry) come from the hello sample's recorded facts.
  const header = helloPieArtifact?.facts as
    | { header?: { entry?: number; type?: number; machine?: number } }
    | undefined;
  return {
    familyCount: samples.length,
    artifactCount,
    elfCount,
    runnableCount,
    scenarioCount,
    experimentCount,
    archiveCount,
    helloCommandCount: hello?.build.commands.length ?? 0,
    helloO: { path: data.artifacts.helloO.path, size: data.artifacts.helloO.size },
    helloPie: {
      path: data.artifacts.helloPie.path,
      label: data.artifacts.helloPie.path.split('/').pop() ?? '',
      size: data.artifacts.helloPie.size,
      typeName: describeElfType(header?.header?.type ?? 0),
      machineName: describeMachine(header?.header?.machine ?? 0),
      entry: hexPad(header?.header?.entry ?? 0),
      stdout: helloPieRun?.stdout.trim() ?? '',
      exitCode: helloPieRun?.exitCode ?? 0,
    },
    tinyFlat: { path: data.artifacts.tinyFlat.path, size: data.artifacts.tinyFlat.size },
  };
}

export function summarizeChallenge(): ChallengeSummary {
  const timelineTask = CHALLENGE_TASKS.find((task) => task.action === 'timeline');
  const explorerTask = CHALLENGE_TASKS.find((task) => task.action === 'explorer');
  return {
    questionCount: CHALLENGE_QUESTIONS.length,
    taskCount: CHALLENGE_TASKS.length,
    total: CHALLENGE_TOTAL,
    timelineTaskLabel: timelineTask?.title ?? '—',
    explorerTaskLabel: explorerTask?.title ?? '—',
  };
}

export function summarizeExplorer(): ExplorerSummary {
  const allCommands = CHEAT_GROUPS.flatMap((group) => group.commands);
  return {
    lensCount: CAPSTONE_LENSES.length,
    lensIds: CAPSTONE_LENSES.map((lens) => lens.id),
    cheatGroupCount: CHEAT_GROUPS.length,
    cheatCommandCount: allCommands.length,
    specLinkCount: SPEC_LINKS.length,
    cautionGroupIds: CHEAT_GROUPS.filter((group) =>
      group.commands.some((command) => command.caution !== undefined),
    ).map((group) => group.id),
    cautionCommandCount: allCommands.filter((command) => command.caution !== undefined).length,
    maxUploadLabel: formatUploadLimit(MAX_UPLOAD_BYTES),
    workerThresholdLabel: formatUploadLimit(WORKER_THRESHOLD_BYTES),
  };
}

function formatUploadLimit(bytes: number): string {
  return `${Math.round(bytes / (1024 * 1024))} MB`;
}

export function summarizeChapterRange(chapterIds: number[]): TimelineRangeSummary {
  if (chapterIds.length === 0) {
    return { firstIndex: 0, lastIndex: 0, label: '—' };
  }
  const sorted = [...chapterIds].sort((left, right) => left - right);
  const firstIndex = sorted[0];
  const lastIndex = sorted[sorted.length - 1];
  return {
    firstIndex,
    lastIndex,
    label: firstIndex === lastIndex ? `第 ${firstIndex} 章` : `第 ${firstIndex}–${lastIndex} 章`,
  };
}

export function buildCapstoneOverviewSummary(data: CapstoneData): CapstoneOverviewSummary {
  const timeline = summarizeTimeline(data.timeline);
  const linkedIds = data.timeline.events.flatMap((event) => {
    const match = event.chapterHref?.match(/^\/ch\/(\d{2})/);
    return match ? [Number(match[1])] : [];
  });
  const firstMixedEvent = data.timeline.events.find((event) => event.layer !== 'real');
  return {
    timeline,
    samples: summarizeSamples(data),
    challenge: summarizeChallenge(),
    explorer: summarizeExplorer(),
    linkedChapterRange: summarizeChapterRange(linkedIds),
    firstMixedStation: firstMixedEvent ? firstMixedEvent.index + 1 : 0,
  };
}
