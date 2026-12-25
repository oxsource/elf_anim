import { describe, expect, it } from 'vitest';
import {
  chapters,
  getAdjacentChapters,
  getChapter,
  isChapterReady,
  pipelineStages,
  readyChapterIds,
} from './chapters';

describe('chapter catalog', () => {
  it('keeps the planned 11 units in order with unique ids', () => {
    expect(chapters.map((chapter) => chapter.id)).toEqual([
      '00',
      '01',
      '02',
      '03',
      '04',
      '05',
      '06',
      '07',
      '08',
      '09',
      '10',
    ]);
    expect(new Set(chapters.map((chapter) => chapter.id)).size).toBe(chapters.length);
  });

  it('gives every chapter a question, summary, highlights and milestone', () => {
    for (const chapter of chapters) {
      expect(chapter.title.length).toBeGreaterThan(0);
      expect(chapter.question.length).toBeGreaterThan(0);
      expect(chapter.summary.length).toBeGreaterThan(0);
      expect(chapter.highlights.length).toBeGreaterThan(0);
      expect(chapter.milestone).toMatch(/^M[1-6]$/);
    }
  });

  it('looks up chapters and adjacent navigation safely', () => {
    expect(getChapter('05')?.shortTitle).toBe('链接脚本');
    expect(getChapter('99')).toBeUndefined();
    expect(getAdjacentChapters('00').previous).toBeUndefined();
    expect(getAdjacentChapters('00').next?.id).toBe('01');
    expect(getAdjacentChapters('10').next).toBeUndefined();
    expect(getAdjacentChapters('10').previous?.id).toBe('09');
  });

  it('lists the full pipeline from source to exit', () => {
    expect(pipelineStages[0]).toBe('C 源码');
    expect(pipelineStages).toContain('链接脚本布局');
    expect(pipelineStages.at(-1)).toBe('运行 / 退出');
  });

  it('tracks finished interactive chapters through M6 (all 11 units ready)', () => {
    expect([...readyChapterIds]).toEqual([
      '00',
      '01',
      '02',
      '03',
      '04',
      '05',
      '06',
      '07',
      '08',
      '09',
      '10',
    ]);
    expect(isChapterReady('03')).toBe(true);
    expect(isChapterReady('05')).toBe(true);
    expect(isChapterReady('06')).toBe(true);
    expect(isChapterReady('07')).toBe(true);
    expect(isChapterReady('08')).toBe(true);
    expect(isChapterReady('09')).toBe(true);
    expect(isChapterReady('10')).toBe(true);
    expect(isChapterReady('11')).toBe(false);
  });
});
