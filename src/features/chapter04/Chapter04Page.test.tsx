import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../app/App';
import { resetSamplesCache } from '../../data/samples';
import { createSampleFetch } from '../../test/sampleFetch';

function renderAt(path: string) {
  return render(
    <MemoryRouter
      initialEntries={[path]}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <App />
    </MemoryRouter>,
  );
}

function el<T extends Element>(selector: string): T {
  const found = document.querySelector(selector);
  if (!found) throw new Error(`missing element: ${selector}`);
  return found as T;
}

async function waitForLab() {
  await screen.findByTestId('archive-result', {}, { timeout: 5000 });
  expect(screen.getByTestId('symbol-resolution-table')).toBeInTheDocument();
  expect(screen.getByTestId('layout-compare')).toBeInTheDocument();
  expect(screen.getByTestId('patch-detail')).toBeInTheDocument();
}

beforeEach(() => {
  window.localStorage.clear();
  resetSamplesCache();
  vi.stubGlobal('fetch', createSampleFetch());
});

afterEach(() => {
  vi.unstubAllGlobals();
  resetSamplesCache();
});

describe('Chapter 04 · static link workbench', () => {
  it('simulates archive extraction and cross-checks it against real map, symbols and ld errors', async () => {
    renderAt('/ch/04');
    await waitForLab();

    expect(screen.getByText('真实产物 · calc 家族')).toBeInTheDocument();
    expect(screen.getByText('教学模拟 · 链接步骤与补丁')).toBeInTheDocument();

    // Default: correct order → mul.o extracted, log.o skipped, matches real calc.map.
    const archiveResult = screen.getByTestId('archive-result');
    expect(archiveResult).toHaveAttribute('data-success', 'true');
    expect(archiveResult).toHaveTextContent('抽取成员：mul.o');
    expect(screen.getByText(/\+ 抽取/)).toHaveTextContent('抽取 mul.o：满足 main.o 对 calc_mul 的引用');
    expect(screen.getByText(/− 跳过/)).toHaveTextContent('跳过 log.o');
    const realCheck = screen.getByTestId('archive-real-check');
    expect(realCheck).toHaveTextContent('✓ 模拟抽取与真实 calc.map 完全一致');
    expect(realCheck).toHaveTextContent('libcalc.a(mul.o) ← main.o (calc_mul)');
    expect(realCheck).toHaveTextContent('calc_mul = 0x0040107a');
    expect(realCheck).toHaveTextContent('运行退出码 126');

    // Wrong order: archive is scanned before anything references calc_mul → real ld error.
    fireEvent.click(screen.getByTestId('order-bad_order'));
    const failed = screen.getByTestId('archive-result');
    expect(failed).toHaveAttribute('data-success', 'false');
    expect(failed).toHaveTextContent('链接失败');
    expect(failed).toHaveTextContent('calc_mul');
    const stderr = screen.getByTestId('calc-link-stderr');
    expect(stderr).toHaveTextContent("undefined reference to `calc_mul'");
    expect(screen.getByTestId('archive-real-check')).toHaveTextContent(
      '✓ 与真实 ld 错误一致：undefined reference to `calc_mul`',
    );

    // --whole-archive: both members extracted, verified against real calc_whole symbols.
    fireEvent.click(screen.getByTestId('order-whole'));
    const whole = screen.getByTestId('archive-result');
    expect(whole).toHaveAttribute('data-success', 'true');
    expect(whole).toHaveTextContent('抽取成员：mul.o、log.o');
    expect(screen.getAllByText(/--whole-archive 强制抽取/).length).toBeGreaterThanOrEqual(2);
    const wholeCheck = screen.getByTestId('archive-real-check');
    expect(wholeCheck).toHaveTextContent('✓ 与真实 calc_whole 一致');
    expect(wholeCheck).toHaveTextContent('calc_checksum');
    expect(wholeCheck).toHaveTextContent('calc_log_tag');
  });

  it('resolves strong/weak definitions and cross-checks with real calc_weak / calc_strong / ld error', async () => {
    renderAt('/ch/04');
    await waitForLab();

    // Weak-only: weak.o wins, real calc_weak keeps WEAK binding and exits with 11.
    expect(screen.getByTestId('symbol-real-result')).toHaveTextContent('WEAK');
    expect(screen.getByTestId('symbol-real-result')).toHaveTextContent('退出码为 11');
    expect(screen.getByTestId('symbol-real-check')).toHaveTextContent(
      '✓ 教学决议与真实 calc_weak 一致',
    );
    const pickRow = (): HTMLElement => el('[data-symbol-row="calc_pick"]');
    expect(pickRow()).toHaveTextContent('weak.o · WEAK');
    expect(pickRow()).toHaveTextContent('弱定义被选中（无强定义）');

    // Strong overrides weak: strong.o wins, real calc_strong is GLOBAL and exits with 22.
    fireEvent.click(screen.getByTestId('sym-override'));
    expect(screen.getByTestId('symbol-real-result')).toHaveTextContent('GLOBAL');
    expect(screen.getByTestId('symbol-real-result')).toHaveTextContent('退出码为 22');
    expect(screen.getByTestId('symbol-real-check')).toHaveTextContent(
      '✓ 教学决议与真实 calc_strong 一致',
    );
    expect(pickRow()).toHaveTextContent('weak.o · WEAK');
    expect(pickRow()).toHaveTextContent('strong.o · GLOBAL');
    expect(pickRow()).toHaveTextContent('强定义获胜');
    expect(pickRow()).toHaveTextContent('calc/strong.o');

    // Two strong definitions: conflict + real ld diagnostic.
    fireEvent.click(screen.getByTestId('sym-duplicate'));
    expect(pickRow()).toHaveTextContent('多个强定义冲突');
    expect(pickRow()).toHaveTextContent('first: strong.o / second: strong2.o');
    const realResult = screen.getByTestId('symbol-real-result');
    expect(realResult).toHaveTextContent("multiple definition of `calc_pick'");
    expect(realResult).toHaveTextContent('退出码 1');
    expect(screen.getByTestId('symbol-real-check')).toHaveTextContent(
      '✓ 与真实 ld 错误一致：multiple definition of `calc_pick`',
    );
  });

  it('compares the teaching layout with real calc and validates relocation patches against real bytes', async () => {
    renderAt('/ch/04');
    await waitForLab();

    // Layout compare: text symbols match exactly; .data-based symbols differ by +0x10.
    const mainRow = el('[data-layout-symbol="main"]');
    expect(mainRow).toHaveTextContent('0x0040100f');
    expect(mainRow).toHaveTextContent('main.o · .text');
    expect(mainRow.textContent?.match(/0x0/g)?.length).toBeGreaterThanOrEqual(1);
    const namesRow = el('[data-layout-symbol="names"]');
    expect(namesRow).toHaveTextContent('0x00403000');
    expect(namesRow).toHaveTextContent('0x00403010');
    expect(namesRow).toHaveTextContent('+0x10');
    expect(screen.getByTestId('layout-compare')).toHaveTextContent('main.o · .text');

    // Patch summary: all 8 real bytes verified; 6 / 8 also equal the teaching layout.
    const summary = screen.getByTestId('patch-summary');
    expect(summary).toHaveTextContent('8 / 8');
    expect(summary).toHaveTextContent('6 / 8');
    expect(summary).toHaveTextContent('+0x10');

    // Default patch: start.o call main (PLT32). Apply writes 0a 00 00 00, matching real calc.
    const detail = screen.getByTestId('patch-detail');
    expect(detail).toHaveTextContent('R_X86_64_PLT32 · main − 0x4');
    expect(detail).toHaveTextContent('S + A − P');
    expect(screen.getByTestId('patch-placeholder')).toHaveTextContent('00 00 00 00');
    expect(screen.getByTestId('patch-computed')).toHaveTextContent('??');
    expect(screen.getByTestId('patch-real')).toHaveTextContent('0a 00 00 00');
    expect(screen.getByTestId('patch-real')).toHaveTextContent('教学布局字节与真实字节完全一致');

    fireEvent.click(screen.getByTestId('apply-patch'));
    expect(screen.getByTestId('patch-computed')).toHaveTextContent('0a 00 00 00');
    expect(screen.getByTestId('patch-computed')).not.toHaveTextContent('??');

    // Select the calc_accumulator PC32 patch: teaching P/S shifts bytes by 0x10 vs real.
    const accumulatorRow = Array.from(
      document.querySelectorAll<HTMLButtonElement>('[data-patch-row]'),
    ).find((row) => row.textContent?.includes('calc_accumulator'));
    if (!accumulatorRow) throw new Error('missing calc_accumulator patch row');
    fireEvent.click(accumulatorRow);
    expect(screen.getByTestId('patch-detail')).toHaveTextContent('R_X86_64_PC32 · calc_accumulator − 0x4');
    expect(screen.getByTestId('patch-detail')).toHaveTextContent('0x00401044');
    expect(screen.getByTestId('patch-detail')).toHaveTextContent('0x00403018');
    expect(screen.getByTestId('patch-detail')).toHaveTextContent('0x1fd0');
    expect(screen.getByTestId('patch-real-bytes')).toHaveTextContent('e0 1f 00 00');
    expect(screen.getByTestId('patch-real')).toHaveTextContent('相差 +0x10');
    fireEvent.click(screen.getByTestId('apply-patch'));
    expect(screen.getByTestId('patch-computed')).toHaveTextContent('d0 1f 00 00');

    // Apply all / reset.
    fireEvent.click(screen.getByTestId('apply-all-patches'));
    expect(screen.getAllByText('已写入')).toHaveLength(8);
    fireEvent.click(screen.getByTestId('reset-patches'));
    expect(screen.queryAllByText('已写入')).toHaveLength(0);

    // The selected patch real panel shows the real calc file bytes at the real P (0x00401044).
    const realPanel = screen.getByTestId('patch-real');
    expect(within(realPanel).getByText(/真实 P 0x00401044 · S 0x00403028/)).toBeInTheDocument();
  });

  it('frames the chapter with overview, walkthrough, boundary and wrap-up into chapter 5', async () => {
    renderAt('/ch/04');
    await waitForLab();

    // 01 Overview: bridge from chapter 3 + real calc pipeline + output ELF placements.
    const overview = screen.getByTestId('link-overview');
    expect(overview).toHaveTextContent('01 · Overview');
    const bridge = within(overview).getByTestId('overview-bridge');
    expect(bridge).toHaveTextContent('承接第 3 章');
    expect(bridge).toHaveTextContent('不是重新链接第 3 章的');
    expect(bridge).toHaveTextContent('pipeline.o');
    expect(within(overview).getByTestId('overview-ch03-link')).toHaveAttribute('href', '/ch/03');
    expect(within(overview).getByTestId('overview-ch02-link')).toHaveAttribute(
      'href',
      '/ch/02?artifact=calc%2Fmain.o',
    );

    const stages = within(overview).getByTestId('link-stages');
    expect(stages).toHaveTextContent('读取输入与归档');
    expect(stages).toHaveTextContent('符号决议');
    expect(stages).toHaveTextContent('合并输入节与布局');
    expect(stages).toHaveTextContent('应用重定位');
    expect(stages).toHaveTextContent('8 / 8');

    const calcFacts = within(overview).getByTestId('overview-calc-facts');
    expect(calcFacts).toHaveTextContent('12136 B');
    expect(calcFacts).toHaveTextContent('ET_EXEC');
    expect(calcFacts).toHaveTextContent('0x00401000');
    expect(calcFacts).toHaveTextContent('4 个 PT_LOAD');
    expect(calcFacts).toHaveTextContent('运行退出码 126');
    expect(calcFacts).toHaveTextContent('filesz 0x18');
    expect(calcFacts).toHaveTextContent('memsz 0x20');
    expect(within(overview).getByTestId('overview-read')).toHaveTextContent('.rela.*');
    expect(within(overview).getByTestId('overview-write')).toHaveTextContent('e_entry');

    expect(within(overview).getByTestId('overview-output-text')).toHaveTextContent(
      '0x00401000 · 0xaf（175 B）',
    );
    expect(within(overview).getByTestId('overview-output-text')).toHaveTextContent(
      '_start @ 0x00401000（15 B）',
    );
    expect(within(overview).getByTestId('overview-output-text')).toHaveTextContent(
      'calc_mul @ 0x0040107a（53 B）',
    );
    expect(within(overview).getByTestId('overview-output-rodata')).toHaveTextContent(
      '0x00402000 · 0xd（13 B）',
    );
    expect(within(overview).getByTestId('overview-output-rodata')).toHaveTextContent(
      '"zero" / "one" / "two"',
    );
    expect(within(overview).getByTestId('overview-output-data')).toHaveTextContent(
      '0x00403010 · 0x18（24 B）',
    );
    expect(within(overview).getByTestId('overview-output-data')).toHaveTextContent('+0x10');
    expect(within(overview).getByTestId('overview-output-bss')).toHaveTextContent(
      '0x00403028 · 0x8（NOBITS）',
    );
    expect(within(overview).getByTestId('overview-output-bss')).toHaveTextContent(
      'calc_accumulator @ 0x00403028',
    );
    expect(within(overview).getByTestId('overview-output-symtab')).toHaveTextContent('0x138（312 B）');
    expect(within(overview).getByTestId('overview-output-rela')).toHaveTextContent('8 条可写重定位');
    expect(within(overview).getByTestId('overview-output-rela')).toHaveTextContent('8 / 8');
    expect(within(overview).getByTestId('overview-output-rela')).toHaveTextContent('6 / 8');

    // 02 Walkthrough: six real steps, syncing archive mode and the selected patch.
    const walkthrough = screen.getByTestId('link-walkthrough');
    expect(walkthrough).toHaveTextContent('02 · 逐行走查');
    expect(screen.getByTestId('link-walkthrough-step')).toHaveTextContent('第 1 / 6 步');
    expect(screen.getByTestId('walkthrough-input-start')).toHaveTextContent('定义 _start · 引用 main');
    const stepGroup = within(walkthrough).getByRole('group', { name: '静态链接走查步骤' });
    const clickStep = (pattern: RegExp) => {
      fireEvent.click(within(stepGroup).getByRole('button', { name: pattern }));
    };

    // Put the archive lab into the wrong order, then step 2 must reset it to the correct order.
    fireEvent.click(screen.getByTestId('order-bad_order'));
    expect(screen.getByTestId('order-bad_order')).toHaveAttribute('aria-pressed', 'true');
    clickStep(/^2\. 归档$/);
    expect(screen.getByTestId('link-walkthrough-step')).toHaveTextContent('第 2 / 6 步');
    expect(screen.getByTestId('order-ok')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('archive-result')).toHaveAttribute('data-success', 'true');
    expect(screen.getByTestId('walkthrough-archive-ok')).toHaveTextContent('抽取 mul.o · 跳过 log.o');
    expect(screen.getByTestId('walkthrough-archive-bad')).toHaveTextContent('退出码 1');
    expect(screen.getByTestId('walkthrough-archive-whole')).toHaveTextContent('12824 B');

    clickStep(/^3\. 符号$/);
    expect(screen.getByTestId('link-walkthrough-step')).toHaveTextContent('第 3 / 6 步');
    expect(screen.getByTestId('walkthrough-symbol-weak')).toHaveTextContent('WEAK');
    expect(screen.getByTestId('walkthrough-symbol-strong')).toHaveTextContent('GLOBAL');
    expect(screen.getByTestId('walkthrough-symbol-duplicate')).toHaveTextContent('退出码 1');
    expect(screen.getByTestId('walkthrough-symbol-output')).toHaveTextContent('_start');

    clickStep(/^4\. 合并$/);
    expect(screen.getByTestId('link-walkthrough-step')).toHaveTextContent('第 4 / 6 步');
    expect(screen.getByTestId('walkthrough-layout-text')).toHaveTextContent('0x00401000 · 0xaf');
    expect(screen.getByTestId('walkthrough-layout-rodata')).toHaveTextContent('0x00402000 · 0xd');
    expect(screen.getByTestId('walkthrough-layout-data')).toHaveTextContent('真实 0x00403010 · 0x18');
    expect(screen.getByTestId('walkthrough-layout-data')).toHaveTextContent('+0x10');
    expect(screen.getByTestId('walkthrough-layout-bss')).toHaveTextContent('真实 0x00403028 · 0x8');

    clickStep(/^5\. 补丁$/);
    expect(screen.getByTestId('link-walkthrough-step')).toHaveTextContent('第 5 / 6 步');
    expect(screen.getByTestId('walkthrough-patch-start')).toHaveTextContent('0a 00 00 00');
    expect(screen.getByTestId('walkthrough-patch-accumulator')).toHaveTextContent(
      '教学 d0 1f 00 00 / 真实 e0 1f 00 00',
    );
    expect(screen.getByTestId('walkthrough-patch-check')).toHaveTextContent('8 / 8 真实字节一致');
    expect(screen.getByTestId('patch-detail')).toHaveTextContent(
      'R_X86_64_PC32 · calc_accumulator − 0x4',
    );
    expect(el('[data-patch-row][aria-pressed="true"]')).toHaveTextContent('calc_accumulator');

    clickStep(/^6\. 输出$/);
    expect(screen.getByTestId('link-walkthrough-step')).toHaveTextContent('第 6 / 6 步');
    expect(screen.getByTestId('walkthrough-output-file')).toHaveTextContent(
      'calc · 12136 B · ET_EXEC',
    );
    expect(screen.getByTestId('walkthrough-output-sections')).toHaveTextContent(
      '.text 0x00401000/0xaf',
    );
    expect(screen.getByTestId('walkthrough-output-segments')).toHaveTextContent('4 个');
    expect(screen.getByTestId('walkthrough-output-segments')).toHaveTextContent('filesz 0x18');
    expect(screen.getByTestId('walkthrough-output-segments')).toHaveTextContent('memsz 0x20');
    expect(screen.getByTestId('walkthrough-output-run')).toHaveTextContent('退出码 126');

    // 07 Boundary: real vs teaching, self-check commands, scenarios and build commands.
    const boundary = screen.getByTestId('link-boundary');
    expect(boundary).toHaveTextContent('07 · 数据与边界');
    expect(within(boundary).getByTestId('boundary-truth')).toHaveTextContent('不是第 3 章的');
    expect(within(boundary).getByTestId('boundary-truth')).toHaveTextContent('固定模拟基址');
    expect(within(boundary).getByTestId('boundary-truth')).toHaveTextContent('8 / 8');
    expect(within(boundary).getByTestId('boundary-truth')).toHaveTextContent('6 / 8');
    expect(within(boundary).getByTestId('boundary-truth')).toHaveTextContent('+0x10');
    expect(within(boundary).getByTestId('boundary-ch02-link')).toHaveAttribute(
      'href',
      '/ch/02?artifact=calc%2Fmain.o',
    );
    expect(within(boundary).getByTestId('boundary-runs')).toHaveTextContent('calc → 126');
    expect(within(boundary).getByTestId('boundary-runs')).toHaveTextContent('calc_weak → 11');
    expect(within(boundary).getByTestId('boundary-runs')).toHaveTextContent('calc_strong → 22');
    expect(within(boundary).getByTestId('boundary-scenarios')).toHaveTextContent('bad_order');
    expect(within(boundary).getByTestId('boundary-scenarios')).toHaveTextContent('duplicate_strong');
    expect(within(boundary).getByTestId('boundary-scenarios')).toHaveTextContent(
      'multiple definition of',
    );
    expect(within(boundary).getByTestId('boundary-verify')).toHaveTextContent(
      'readelf -sW calc/calc',
    );
    expect(within(boundary).getByTestId('boundary-verify')).toHaveTextContent('ar t calc/libcalc.a');
    expect(within(boundary).getByTestId('boundary-verify')).toHaveTextContent('calc/calc.map');
    const commands = within(boundary).getByTestId('build-commands');
    expect(commands.querySelectorAll('li')).toHaveLength(14);
    expect(commands).toHaveTextContent('gcc -nostdlib -static -no-pie');
    expect(commands).toHaveTextContent('ar rcsD');
    expect(commands).toHaveTextContent('--whole-archive');

    // 08 Wrap-up: real numbers, placement recap and next-chapter CTA.
    const summary = screen.getByTestId('chapter-summary');
    expect(summary).toHaveTextContent('08 · Wrap-up');
    expect(summary).toHaveTextContent('start.o PLT32 main − 4 → 0a 00 00 00');
    expect(summary).toHaveTextContent('真实字节校验 8 / 8');
    expect(summary).toHaveTextContent('教学布局 6 / 8');
    expect(summary).toHaveTextContent('calc 12136 B · ET_EXEC');
    expect(within(summary).getByTestId('summary-placement')).toHaveTextContent(
      '0x00401000 · 0xaf（175 B）',
    );
    expect(summary).toHaveTextContent('退出码 126');
    const cta = screen.getByTestId('summary-to-ch05');
    expect(cta).toHaveAttribute('href', '/ch/05');
    expect(cta).toHaveTextContent('下一章：链接控制脚本 · 谁决定地址与布局');
  });

  it('shows calc source tabs mapped to final ELF sections, segments and symbols', async () => {
    renderAt('/ch/04');
    await waitForLab();

    const map = screen.getByTestId('calc-source-map');
    expect(map).toHaveTextContent('src/calc/main.c');
    expect(map).toHaveTextContent('int main(void)');
    const names = within(map).getByTestId('calc-source-map-item-names');
    expect(names).toHaveTextContent('.data 0x403010 · 0x18（24 B）');
    expect(names).toHaveTextContent('names @ 0x403010 · 24 B');
    expect(names).toHaveTextContent('PT_LOAD[3] RW- · 文件偏移 0x2010');
    expect(within(map).getByTestId('calc-source-map-detail')).toHaveTextContent('.rodata 0x402000 · 0xd（13 B）');
    const accumulator = within(map).getByTestId('calc-source-map-item-accumulator');
    expect(accumulator).toHaveTextContent('.bss 0x403028 · 0x8（8 B，NOBITS）');
    expect(accumulator).toHaveTextContent('calc_accumulator @ 0x403028 · 4 B');
    expect(accumulator).toHaveTextContent('PT_LOAD[3] RW- · 文件偏移 0x2028');
    const main = within(map).getByTestId('calc-source-map-item-main');
    expect(main).toHaveTextContent('.text 0x401000 · 0xaf（175 B）');
    expect(main).toHaveTextContent('main @ 0x40100f · 83 B');
    expect(main).toHaveTextContent('PT_LOAD[1] R-E · 文件偏移 0x1000');

    fireEvent.click(within(map).getByTestId('calc-source-map-file-start'));
    expect(within(map).getByTestId('calc-source-map-item-start-entry')).toHaveTextContent(
      '_start @ 0x401000 · 15 B',
    );
    expect(within(map).getByTestId('calc-source-map-detail')).toHaveTextContent('e_entry 0x401000');

    fireEvent.click(within(map).getByTestId('calc-source-map-file-add'));
    expect(within(map).getByTestId('calc-source-map-item-add')).toHaveTextContent(
      'calc_add @ 0x401062 · 24 B',
    );
    fireEvent.click(within(map).getByTestId('calc-source-map-file-mul'));
    expect(within(map).getByTestId('calc-source-map-item-mul')).toHaveTextContent(
      'calc_mul @ 0x40107a · 53 B',
    );
    fireEvent.click(within(map).getByTestId('calc-source-map-file-log'));
    expect(map).toHaveTextContent('calc_checksum');
    expect(within(map).getByTestId('calc-source-map-item-log')).toHaveTextContent(
      '不进入最终 calc 的节或符号表',
    );
    expect(within(map).getByTestId('calc-source-map-detail')).toHaveTextContent(
      '归档成员被跳过',
    );
  });
});
