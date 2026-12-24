import { useEffect, useState } from 'react';
import { chapters } from './chapters';

const STORAGE_KEY = 'elf-anim:progress:v1';
const CHAPTER_ORDER = chapters.map((chapter) => chapter.id);
const VALID_IDS = new Set(CHAPTER_ORDER);

function sortByCourse(ids: Iterable<string>): string[] {
  const set = new Set(ids);
  return CHAPTER_ORDER.filter((id) => set.has(id));
}

export function loadVisitedChapters(): string[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return sortByCourse(parsed.filter((item): item is string => typeof item === 'string' && VALID_IDS.has(item)));
  } catch {
    return [];
  }
}

function saveVisitedChapters(ids: string[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // localStorage may be unavailable (private mode / quota); progress is best-effort.
  }
}

export function markChapterVisited(chapterId: string): string[] {
  const current = loadVisitedChapters();
  if (current.includes(chapterId)) return current;
  const next = sortByCourse([...current, chapterId]);
  saveVisitedChapters(next);
  return next;
}

export function resetProgress(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

/** Read chapter visit progress and record the active chapter (when provided). */
export function useVisitedChapters(activeChapterId?: string): string[] {
  const [visited, setVisited] = useState<string[]>(() => loadVisitedChapters());

  useEffect(() => {
    if (!activeChapterId || !VALID_IDS.has(activeChapterId)) return;
    const next = markChapterVisited(activeChapterId);
    setVisited((previous) =>
      previous.length === next.length && previous.every((id, index) => id === next[index])
        ? previous
        : next,
    );
  }, [activeChapterId]);

  return visited;
}
