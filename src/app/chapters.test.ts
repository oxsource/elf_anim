import { describe, expect, it } from 'vitest';
import { chapters, getAdjacentChapters, getChapter, pipelineStages } from './chapters';

describe('chapter catalog', () => {
  it('keeps the 11 units in order with unique ids', () => {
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

  it('gives every chapter a question, summary, highlights and user-facing topic', () => {
    for (const chapter of chapters) {
      expect(chapter.title.length).toBeGreaterThan(0);
      expect(chapter.question.length).toBeGreaterThan(0);
      expect(chapter.summary.length).toBeGreaterThan(0);
      expect(chapter.highlights.length).toBeGreaterThan(0);
      expect(chapter.topic.trim()).toBe(chapter.topic);
      expect(chapter.topic.trim().length).toBeGreaterThan(0);
    }
  });

  it('keeps internal plan codenames and release-progress wording out of topic labels', () => {
    for (const chapter of chapters) {
      expect(chapter.topic).not.toMatch(
        /\bM[0-6]\b|现在可交互|已可交互|可交互|规划中|计划中|里程碑|已上线|全部上线/,
      );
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
});
