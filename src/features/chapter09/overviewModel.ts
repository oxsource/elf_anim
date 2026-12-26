import { hexPad } from '../../lib/format';
import type { HardeningReport, StripVariant } from './secModel';
import type { SecArtifactKey, SecData } from './useSecData';

/**
 * Pure derivations for the CH09 overview and wrap-up sections. Everything here is
 * computed from parsed real artifacts (hardening reports, strip lab variants,
 * family cards); no literal addresses or end counts are written into components.
 */

const fmt = (value: number | bigint) => hexPad(value);

export type HardeningSummary = {
  total: number;
  checks: number;
  pass: number;
  warn: number;
  info: number;
  relro: string;
  typeName: string;
  typeValue: string;
  entry: string;
  counts: HardeningReport['counts'];
  label: string;
};

export type StripSummary = {
  variantCount: number;
  debuglinkVariant?: StripVariant;
  debuglink?: StripVariant['debuglink'];
  crcBytesHex: string;
  symtabLabel: string;
  debugLabel: string;
};

export type FamilySummary = {
  elfCount: number;
  cardCount: number;
  archiveCount: number;
  archiveMembers: string[];
  archivePath: string;
  categoryCounts: Record<string, number>;
};

export type OverviewSummary = {
  artifactCount: number;
  sampleCount: number;
  hardening: HardeningSummary;
  strip: StripSummary;
  family: FamilySummary;
};

function checkValue(report: HardeningReport | undefined, id: string): string {
  return report?.checks.find((check) => check.id === id)?.summary ?? '—';
}

export function summarizeHardening(reports: HardeningReport[]): HardeningSummary {
  const first = reports[0];
  const counts = first?.counts ?? { pass: 0, warn: 0, info: 0 };
  return {
    total: reports.length,
    checks: first?.checks.length ?? 0,
    pass: counts.pass,
    warn: counts.warn,
    info: counts.info,
    relro: checkValue(first, 'relro'),
    typeName: checkValue(first, 'pie'),
    typeValue: first?.checks.find((check) => check.id === 'pie')?.evidence[0]?.bytes ?? '',
    entry: checkValue(first, 'nx'),
    counts,
    label: first?.label ?? '—',
  };
}

export function summarizeStrip(data: SecData): StripSummary {
  const variants = data.stripLab.variants;
  const debuglinkVariant = variants.find((variant) => variant.debuglink !== undefined);
  const symtab = variants.map((variant) => (variant.symtabEntries === null ? '无' : `${variant.symtabEntries}`));
  const debug = variants.map((variant) => `${variant.debugSections.length}`);
  return {
    variantCount: variants.length,
    debuglinkVariant,
    debuglink: debuglinkVariant?.debuglink,
    crcBytesHex: debuglinkVariant?.debuglink?.storedCrcBytesHex ?? '—',
    symtabLabel: symtab.join(' / '),
    debugLabel: debug.join(' / '),
  };
}

export function summarizeFamily(data: SecData): FamilySummary {
  const cards = data.familyCards;
  const categoryCounts: Record<string, number> = {};
  for (const card of cards) {
    categoryCounts[card.category] = (categoryCounts[card.category] ?? 0) + 1;
  }
  const members = data.archive.members
    .trim()
    .split('\n')
    .filter(Boolean);
  return {
    elfCount: cards.length,
    cardCount: cards.length,
    archiveCount: 1,
    archiveMembers: members,
    archivePath: data.archive.path,
    categoryCounts,
  };
}

export function buildOverviewSummary(data: SecData): OverviewSummary {
  const artifactCount = Object.keys(data.artifacts).length;
  const sampleCount = data.manifest.samples.length;
  return {
    artifactCount,
    sampleCount,
    hardening: summarizeHardening(data.reports),
    strip: summarizeStrip(data),
    family: summarizeFamily(data),
  };
}

export function preferredFamilyCard(data: SecData) {
  return data.familyCards.find((card) => card.id === 'runtime') ?? data.familyCards[0];
}

export function runtimeCardSummary(data: SecData): {
  path: string;
  typeName: string;
  entry: string;
  size: number;
  interp?: string;
  needed: string[];
} {
  const card = data.familyCards.find((candidate) => candidate.id === 'runtime') ?? data.familyCards[0];
  const artifact = data.artifacts[card?.id as SecArtifactKey];
  return {
    path: card?.path ?? 'runtime',
    typeName: card?.categoryLabel ?? '—',
    entry: card?.entry ?? fmt(0),
    size: artifact?.size ?? 0,
    interp: card?.interp,
    needed: card?.needed ?? [],
  };
}

export function formatEntry(entry: number): string {
  return fmt(entry);
}
