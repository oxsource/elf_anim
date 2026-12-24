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
  await screen.findByTestId('archive-result');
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
});
