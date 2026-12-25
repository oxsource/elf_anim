import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { parseElf } from '../../core/elf';
import { buildCapstoneTimeline } from './capstoneModel';
import {
  CHALLENGE_QUESTIONS,
  CHALLENGE_STORAGE_KEY,
  CHALLENGE_TASKS,
  CHALLENGE_TOTAL,
  emptyChallengeProgress,
  isQuestionCorrect,
  loadChallengeProgress,
  resetChallengeProgress,
  saveChallengeProgress,
  summarizeChallenge,
} from './challengeModel';
import { CHEAT_GROUPS, SPEC_LINKS } from './cheatData';

const SAMPLES = path.resolve(process.cwd(), 'public/samples');

function loadInput(relative: string) {
  const bytes = new Uint8Array(readFileSync(path.join(SAMPLES, relative)));
  const parsed = parseElf(bytes);
  if (!parsed.ok) throw new Error(parsed.error.message);
  return { id: relative.split('/').at(-1) ?? relative, path: relative, bytes, elf: parsed.value };
}

function timelineEventIds(): Set<string> {
  const text = (relative: string) => readFileSync(path.join(SAMPLES, relative), 'utf8');
  const timeline = buildCapstoneTimeline({
    sourceText: text('src/hello/hello.c'),
    pipelineI: text('pipeline/pipeline.i'),
    pipelineAsm: text('pipeline/pipeline_O0.s'),
    linkScript: text('src/tiny/link_flat.ld'),
    helloPie: loadInput('hello/hello_pie'),
    helloO: loadInput('hello/hello.o'),
    tinyFlat: loadInput('tiny/tiny_flat'),
    helloRun: { stdout: 'Hello from ELF!\n', exitCode: 0 },
  });
  return new Set(timeline.events.map((event) => event.id));
}

beforeEach(() => {
  window.localStorage.clear();
});

describe('chapter 10 challenge model', () => {
  it('defines 13 grounded questions + 2 operation tasks = 15 items with chapter and timeline links', () => {
    expect(CHALLENGE_QUESTIONS).toHaveLength(13);
    expect(CHALLENGE_TASKS).toHaveLength(2);
    expect(CHALLENGE_TOTAL).toBe(15);
    expect(new Set(CHALLENGE_QUESTIONS.map((question) => question.id)).size).toBe(13);

    const eventIds = timelineEventIds();
    for (const question of CHALLENGE_QUESTIONS) {
      expect(question.options).toHaveLength(4);
      expect(question.correctIndex).toBeGreaterThanOrEqual(0);
      expect(question.correctIndex).toBeLessThan(4);
      expect(question.explanation.length).toBeGreaterThan(40);
      expect(question.chapterHref).toMatch(/^\/ch\/(0[1-9])\b/);
      const chapterFromHref = question.chapterHref.slice('/ch/'.length, '/ch/'.length + 2);
      expect(question.chapterId).toBe(chapterFromHref);
      if (question.timelineEventId) {
        expect(eventIds.has(question.timelineEventId)).toBe(true);
      }
    }

    // The example tasks from the plan are covered.
    expect(CHALLENGE_QUESTIONS.some((question) => question.id === 'q-greet-plt-got')).toBe(true);
    expect(CHALLENGE_QUESTIONS.some((question) => question.id === 'q-bss')).toBe(true);
    expect(CHALLENGE_QUESTIONS.some((question) => question.id === 'q-tiny-data-vma')).toBe(true);
    expect(CHALLENGE_QUESTIONS.some((question) => question.id === 'q-soname')).toBe(true);
    expect(CHALLENGE_QUESTIONS.some((question) => question.id === 'q-aslr-entry')).toBe(true);
    expect(CHALLENGE_QUESTIONS.some((question) => question.id === 'q-relative-calc')).toBe(true);
    expect(CHALLENGE_QUESTIONS.some((question) => question.id === 'q-fortify')).toBe(true);
    expect(CHALLENGE_QUESTIONS.some((question) => question.id === 'q-strip')).toBe(true);

    expect(CHALLENGE_TASKS.map((task) => task.id)).toEqual(['timeline-load', 'explorer-security']);
    for (const task of CHALLENGE_TASKS) {
      expect(task.title.length).toBeGreaterThan(0);
      expect(task.description.length).toBeGreaterThan(0);
      expect(task.chapterHref).toMatch(/^\/ch\/0[69]$/);
    }

    // Exact answers used by the UI tests.
    const byId = Object.fromEntries(CHALLENGE_QUESTIONS.map((question) => [question.id, question]));
    expect(byId['q-section-segment'].correctIndex).toBe(1);
    expect(byId['q-greet-plt-got'].correctIndex).toBe(0);
    expect(byId['q-relative-calc'].options[byId['q-relative-calc'].correctIndex]).toBe('0x555555555140');
    expect(byId['q-tiny-data-vma'].options[byId['q-tiny-data-vma'].correctIndex]).toContain('VMA 0x402000，LMA 0x402000');
  });

  it('persists answers/tasks locally, sanitizes invalid storage, and summarizes progress', () => {
    expect(loadChallengeProgress()).toEqual(emptyChallengeProgress());
    expect(summarizeChallenge(emptyChallengeProgress())).toEqual({
      total: 15,
      answered: 0,
      correct: 0,
      tasksDone: 0,
      completed: 0,
      finished: false,
    });

    const first = CHALLENGE_QUESTIONS[0];
    const partial = {
      answers: { [first.id]: first.correctIndex },
      tasks: ['timeline-load' as const],
    };
    saveChallengeProgress({ answers: partial.answers, tasks: [...partial.tasks] });
    expect(JSON.parse(window.localStorage.getItem(CHALLENGE_STORAGE_KEY) ?? '{}')).toEqual({
      answers: { [first.id]: first.correctIndex },
      tasks: ['timeline-load'],
    });
    expect(loadChallengeProgress()).toEqual({ answers: partial.answers, tasks: ['timeline-load'] });
    const summary = summarizeChallenge(loadChallengeProgress());
    expect(summary).toMatchObject({ answered: 1, correct: 1, tasksDone: 1, completed: 2, finished: false });
    expect(isQuestionCorrect(first, first.correctIndex)).toBe(true);
    expect(isQuestionCorrect(first, (first.correctIndex + 1) % 4)).toBe(false);
    expect(isQuestionCorrect(first, undefined)).toBe(false);

    // Corrupt / out-of-range storage is ignored rather than crashing.
    window.localStorage.setItem(
      CHALLENGE_STORAGE_KEY,
      JSON.stringify({ answers: { [first.id]: 99, nope: 0 }, tasks: ['nope', 'explorer-security', 'explorer-security'] }),
    );
    expect(loadChallengeProgress()).toEqual({ answers: {}, tasks: ['explorer-security'] });
    window.localStorage.setItem(CHALLENGE_STORAGE_KEY, '{not json');
    expect(loadChallengeProgress()).toEqual(emptyChallengeProgress());

    // Full completion.
    const fullAnswers = Object.fromEntries(
      CHALLENGE_QUESTIONS.map((question) => [question.id, question.correctIndex]),
    );
    saveChallengeProgress({ answers: fullAnswers, tasks: ['timeline-load', 'explorer-security'] });
    expect(summarizeChallenge(loadChallengeProgress())).toMatchObject({
      answered: 13,
      correct: 13,
      tasksDone: 2,
      completed: 15,
      finished: true,
    });

    // Wrong answers count as answered but not correct.
    const wrong = summarizeChallenge({ answers: { [first.id]: (first.correctIndex + 1) % 4 }, tasks: [] });
    expect(wrong).toMatchObject({ answered: 1, correct: 0, completed: 0, finished: false });

    expect(resetChallengeProgress()).toEqual(emptyChallengeProgress());
    expect(window.localStorage.getItem(CHALLENGE_STORAGE_KEY)).toBeNull();
  });

  it('ships a command cheat sheet and authoritative specification links', () => {
    expect(CHEAT_GROUPS).toHaveLength(6);
    const ids = CHEAT_GROUPS.map((group) => group.id);
    expect(ids).toEqual(['readelf', 'objdump', 'nm', 'ldd', 'strace', 'strip-objcopy']);
    const commands = CHEAT_GROUPS.flatMap((group) => group.commands.map((item) => item.command));
    expect(commands).toContain('readelf -lW public/samples/hello/hello_pie');
    expect(commands).toContain('readelf -sW public/samples/hello/hello_pie');
    expect(commands).toContain('readelf -dW public/samples/greet/greet');
    expect(commands).toContain('readelf -V public/samples/greet/greet');
    expect(commands.some((command) => command.startsWith('ldd public/samples/greet/greet_lazy'))).toBe(true);
    expect(commands.some((command) => command.startsWith('ldconfig -p'))).toBe(true);
    expect(commands.some((command) => command.startsWith('strace -f'))).toBe(true);
    expect(commands.some((command) => command.startsWith('objcopy --add-gnu-debuglink'))).toBe(true);
    const ldd = CHEAT_GROUPS.find((group) => group.id === 'ldd');
    expect(ldd?.commands.find((item) => item.command.startsWith('ldd '))?.caution).toContain('LD_TRACE_LOADED_OBJECTS');

    expect(SPEC_LINKS.length).toBeGreaterThanOrEqual(8);
    for (const spec of SPEC_LINKS) {
      expect(spec.url).toMatch(/^https:\/\//);
      expect(spec.title.length).toBeGreaterThan(0);
      expect(spec.detail.length).toBeGreaterThan(20);
    }
    expect(SPEC_LINKS.map((spec) => spec.url)).toEqual(
      expect.arrayContaining([
        'https://refspecs.linuxfoundation.org/elf/gabi4+/contents.html',
        'https://gitlab.com/x86-psABIs/x86-64-ABI',
        'https://sourceware.org/binutils/docs/ld/Scripts.html',
        'https://man7.org/linux/man-pages/man8/ld.so.8.html',
      ]),
    );
  });
});
