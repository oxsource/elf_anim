import { fireEvent, render, screen } from '@testing-library/react';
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

function text(testId: string): string {
  return screen.getByTestId(testId).textContent ?? '';
}

async function waitForChapter() {
  await screen.findByTestId('hardening-dashboard', {}, { timeout: 8000 });
  await screen.findByTestId('hardening-evidence');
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

describe('Chapter 09 · hardening dashboard, strip lab and ELF family gallery', () => {
  it('defaults to greet_lazy partial RELRO and lets every badge open its evidence chain', async () => {
    renderAt('/ch/09');
    await waitForChapter();

    expect(screen.getByTestId('hardening-artifact-greet_lazy')).toHaveAttribute('aria-pressed', 'true');
    expect(text('hardening-summary')).toContain('greet_lazy · 通过 4 / 注意 3 / 信息 1');
    expect(screen.getByTestId('hardening-evidence-status')).toHaveAttribute('data-status', 'warn');
    expect(text('hardening-evidence-summary')).toContain('partial RELRO');
    expect(text('hardening-evidence-detail')).toContain('0x3db0');
    expect(text('hardening-evidence-detail')).toContain('DT_BIND_NOW');
    expect(text('hardening-evidence')).toContain('PT_GNU_RELRO');
    expect(text('hardening-evidence')).toContain('Elf64_Phdr（56 B）原始字节');
    expect(text('hardening-readelf')).toContain('GNU_RELRO');
    expect(text('hardening-readelf')).not.toContain('BIND_NOW');
    expect(text('hardening-disclaimer')).toContain('启发式检查');
    expect(text('hardening-disclaimer')).toContain('不是完整安全评估');
    expect(text('hardening-matrix')).toContain('Canary');
    expect(text('hardening-matrix')).toContain('FORTIFY');
    expect(text('hardening-matrix')).toContain('CET');

    // Matrix cell jumps to greet + full RELRO/BIND_NOW.
    fireEvent.click(screen.getByTestId('hardening-cell-greet-relro'));
    expect(screen.getByTestId('hardening-artifact-greet')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('hardening-evidence-status')).toHaveAttribute('data-status', 'pass');
    expect(text('hardening-evidence-summary')).toContain('full RELRO + BIND_NOW');
    expect(text('hardening-evidence-detail')).toContain('DT_FLAGS: BIND_NOW');
    expect(text('hardening-evidence-detail')).toContain('0x3d88');
    expect(text('hardening-readelf')).toContain('BIND_NOW');
    expect(text('hardening-evidence')).toContain('DF_1_NOW');

    // PIE check: real e_type bytes and readelf header line.
    fireEvent.click(screen.getByTestId('hardening-check-pie'));
    expect(screen.getByTestId('hardening-evidence-status')).toHaveAttribute('data-status', 'pass');
    expect(text('hardening-evidence-summary')).toContain('PIE');
    expect(text('hardening-evidence')).toContain('03 00');
    expect(text('hardening-evidence')).toContain('DF_1_PIE');
    expect(text('hardening-readelf')).toContain('DYN (Position-Independent Executable file)');
  });

  it('explains no-RELRO, no-PIE, canary/FORTIFY, RWX and missing PT_GNU_STACK with real bytes', async () => {
    renderAt('/ch/09');
    await waitForChapter();

    // no RELRO
    fireEvent.click(screen.getByTestId('hardening-artifact-greet_norelro'));
    expect(text('hardening-evidence-status')).toContain('注意');
    expect(text('hardening-evidence-summary')).toContain('无 RELRO');
    expect(text('hardening-evidence')).toContain('“未检测到”本身就是结论');

    // no-PIE
    fireEvent.click(screen.getByTestId('hardening-artifact-greet_nopie'));
    fireEvent.click(screen.getByTestId('hardening-check-pie'));
    expect(screen.getByTestId('hardening-evidence-status')).toHaveAttribute('data-status', 'warn');
    expect(text('hardening-evidence-summary')).toContain('no-PIE');
    expect(text('hardening-evidence-detail')).toContain('0x401090');
    expect(text('hardening-evidence')).toContain('02 00');
    expect(text('hardening-readelf')).toContain('EXEC (Executable file)');

    // greet_hardened: real canary + FORTIFY symbols and GOT relocation evidence.
    fireEvent.click(screen.getByTestId('hardening-artifact-greet_hardened'));
    fireEvent.click(screen.getByTestId('hardening-check-canary'));
    expect(screen.getByTestId('hardening-evidence-status')).toHaveAttribute('data-status', 'pass');
    expect(text('hardening-evidence-summary')).toContain('__stack_chk_fail');
    expect(text('hardening-evidence')).toContain('__stack_chk_fail@GLIBC_2.4');
    expect(text('hardening-evidence')).toContain('R_X86_64_JUMP_SLOT');
    expect(text('hardening-evidence')).toContain('0x3fc0');
    expect(text('hardening-readelf')).toContain('__stack_chk_fail@GLIBC_2.4');
    expect(text('hardening-summary')).toContain('greet_hardened · 通过 7 / 注意 0 / 信息 1');

    fireEvent.click(screen.getByTestId('hardening-check-fortify'));
    expect(screen.getByTestId('hardening-evidence-status')).toHaveAttribute('data-status', 'pass');
    expect(text('hardening-evidence-summary')).toContain('__printf_chk');
    expect(text('hardening-evidence')).toContain('__printf_chk@GLIBC_2.3.4');
    expect(text('hardening-evidence')).toContain('0x3fd0');
    expect(text('hardening-readelf')).toContain('__printf_chk');

    fireEvent.click(screen.getByTestId('hardening-check-cet'));
    expect(screen.getByTestId('hardening-evidence-status')).toHaveAttribute('data-status', 'pass');
    expect(text('hardening-evidence-summary')).toContain('IBT');
    expect(text('hardening-evidence-summary')).toContain('SHSTK');
    expect(text('hardening-evidence')).toContain('02 00 00 c0');

    // tiny_merge: RWX PT_LOAD.
    fireEvent.click(screen.getByTestId('hardening-artifact-tiny_merge'));
    fireEvent.click(screen.getByTestId('hardening-check-wx'));
    expect(screen.getByTestId('hardening-evidence-status')).toHaveAttribute('data-status', 'warn');
    expect(text('hardening-evidence-summary')).toContain('RWX PT_LOAD');
    expect(text('hardening-evidence-detail')).toContain('PT_LOAD[0]');
    expect(text('hardening-evidence')).toContain('07 00 00 00');

    // tiny_flat: missing PT_GNU_STACK.
    fireEvent.click(screen.getByTestId('hardening-artifact-tiny_flat'));
    fireEvent.click(screen.getByTestId('hardening-check-nx'));
    expect(screen.getByTestId('hardening-evidence-status')).toHaveAttribute('data-status', 'warn');
    expect(text('hardening-evidence-summary')).toContain('未声明 PT_GNU_STACK');

    // Shared library: PIE badge is info, not pass.
    fireEvent.click(screen.getByTestId('hardening-artifact-libgreet.so.1'));
    fireEvent.click(screen.getByTestId('hardening-check-pie'));
    expect(screen.getByTestId('hardening-evidence-status')).toHaveAttribute('data-status', 'info');
    expect(text('hardening-evidence-summary')).toContain('共享库');
    expect(text('hardening-evidence')).toContain('共享库');
  });

  it('runs the strip lab: symtab/debug sections disappear or move out, dynsym stays, debuglink CRC matches', async () => {
    renderAt('/ch/09');
    await waitForChapter();

    // Default: unstripped runtime.
    expect(screen.getByTestId('strip-variant-runtime')).toHaveAttribute('aria-pressed', 'true');
    expect(text('strip-row-runtime')).toContain('44 项');
    expect(text('strip-row-runtime')).toContain('9 项');
    expect(text('strip-row-runtime')).toContain('6 个');
    expect(text('strip-symtab')).toContain('44 项');
    expect(text('strip-debug-count')).toContain('6 个');
    expect(text('strip-sections')).toContain('.debug_info');
    expect(text('strip-sections')).toContain('.debug_line');
    expect(text('strip-dynsym')).toContain('puts@GLIBC_2.2.5');
    expect(text('strip-dynsym')).toContain('__libc_start_main@GLIBC_2.34');
    expect(text('strip-run')).toContain('[ctor] before main');
    expect(text('strip-commands')).toContain('strip --strip-all runtime/runtime_stripped');
    expect(text('strip-commands')).toContain('objcopy --only-keep-debug runtime/runtime runtime/runtime.debug');
    expect(text('strip-commands')).toContain('--add-gnu-debuglink=runtime/runtime.debug');
    expect(screen.queryByTestId('strip-debuglink')).toBeNull();

    // strip --strip-all: no symtab, no debug, dynsym still there, still runs.
    fireEvent.click(screen.getByTestId('strip-variant-runtime_stripped'));
    expect(screen.getByTestId('strip-variant-runtime_stripped')).toHaveAttribute('aria-pressed', 'true');
    expect(text('strip-symtab')).toContain('不存在');
    expect(text('strip-symtab')).toContain('已剥离');
    expect(text('strip-dynsym-count')).toContain('9 项');
    expect(text('strip-debug-count')).toContain('0 个');
    expect(text('strip-sections')).toContain('没有 .debug_*');
    expect(text('strip-dynsym')).toContain('printf@GLIBC_2.2.5');
    expect(text('strip-run')).toContain('[dtor] after main');
    expect(text('strip-row-runtime_stripped')).toContain('不存在');
    expect(text('strip-row-runtime_stripped')).toContain('0 个');
    expect(screen.queryByTestId('strip-debuglink')).toBeNull();

    // .gnu_debuglink: debug sections moved out, symtab (39) + link remain, CRC matches runtime.debug.
    fireEvent.click(screen.getByTestId('strip-variant-runtime_debuglink'));
    expect(text('strip-symtab')).toContain('39 项');
    expect(text('strip-dynsym-count')).toContain('9 项');
    expect(text('strip-debug-count')).toContain('0 个');
    expect(text('strip-sections')).toContain('没有 .debug_*');
    expect(screen.getByTestId('strip-debuglink')).toHaveAttribute('data-crc', 'match');
    expect(text('strip-debuglink')).toContain('runtime.debug');
    expect(text('strip-debuglink')).toContain('2 字节补齐');
    expect(text('strip-debuglink')).toContain('CRC32 匹配 ✓');
    expect(text('strip-debuglink-raw')).toMatch(/^72 75 6e 74 69 6d 65 2e 64 65 62 75 67 00 00 00 /);
    expect(text('strip-row-runtime_debuglink')).toContain('有（20 B）');
    expect(text('strip-run')).toContain('[atexit] handler');

    // runtime.debug: only debug info + symtab, allocated sections became NOBITS.
    fireEvent.click(screen.getByTestId('strip-variant-runtime.debug'));
    expect(text('strip-symtab')).toContain('44 项');
    expect(text('strip-dynsym-count')).toContain('NOBITS');
    expect(text('strip-debug-count')).toContain('6 个');
    expect(text('strip-sections')).toContain('.debug_abbrev');
    expect(text('strip-dynsym')).toContain('NOBITS');
    expect(screen.queryByTestId('strip-debuglink')).toBeNull();
    expect(screen.queryByTestId('strip-run')).toBeNull();
    expect(text('strip-row-runtime.debug')).toContain('NOBITS');
  });

  it('browses the ELF family gallery, archive card and extension reading without fake samples', async () => {
    renderAt('/ch/09');
    await waitForChapter();

    const gallery = screen.getByTestId('family-gallery');
    expect(gallery.textContent).toContain('9 个 ELF + 1 个 ar 归档');
    expect(text('family-card-hello.o')).toContain('ET_REL');
    expect(text('family-card-tiny_flat')).toContain('ET_EXEC');
    expect(text('family-card-greet_nopie')).toContain('ET_EXEC');
    expect(text('family-card-greet')).toContain('ET_DYN · PIE 可执行');
    expect(text('family-card-runtime')).toContain('ET_DYN · PIE 可执行');
    expect(text('family-card-libgreet.so.1')).toContain('ET_DYN · 共享库');
    expect(text('family-card-runtime.debug')).toContain('ET_DYN · 调试信息文件');
    expect(text('family-card-libcalc.a')).toContain('ar 静态归档（不是 ELF）');
    expect(text('family-card-libcalc.a')).toContain('mul.o');

    // Default detail: greet (PIE consumer).
    expect(text('family-detail-title')).toBe('greet/greet');
    expect(text('family-detail-type')).toContain('ET_DYN');
    expect(text('family-detail-bytes')).toContain('7f 45 4c 46 02 01 01 00');
    expect(text('family-detail-readelf')).toContain('DYN (Position-Independent Executable file)');
    expect(text('family-detail')).toContain('/lib64/ld-linux-x86-64.so.2');
    expect(text('family-detail')).toContain('libgreet.so.1');

    // ET_REL: entry 0, no program headers.
    fireEvent.click(screen.getByTestId('family-card-hello.o'));
    expect(text('family-detail-title')).toBe('hello/hello.o');
    expect(text('family-detail-type')).toContain('ET_REL');
    expect(text('family-detail')).toContain('无（e_phnum = 0）');
    expect(text('family-detail')).toContain('0x0000000000000000');

    // Static ET_EXEC.
    fireEvent.click(screen.getByTestId('family-card-tiny_flat'));
    expect(text('family-detail-title')).toBe('tiny/tiny_flat');
    expect(text('family-detail-type')).toContain('ET_EXEC');
    expect(text('family-detail-readelf')).toContain('EXEC (Executable file)');

    // Shared library and debug file.
    fireEvent.click(screen.getByTestId('family-card-libgreet.so.1'));
    expect(text('family-detail')).toContain('libgreet.so.1');
    fireEvent.click(screen.getByTestId('family-card-runtime.debug'));
    expect(text('family-detail')).toContain('调试信息文件');

    // Archive card is not an ELF.
    fireEvent.click(screen.getByTestId('family-card-libcalc.a'));
    expect(text('family-detail-title')).toBe('calc/libcalc.a');
    expect(text('family-archive-members')).toContain('mul.o');
    expect(text('family-archive-members')).toContain('log.o');
    expect(text('family-archive-symbols')).toContain('calc_mul');

    // Extension reading cards: no fake ELF files.
    expect(text('family-ext-core')).toContain('ET_CORE');
    expect(text('family-ext-core')).toContain('无真实样本');
    expect(text('family-ext-ko')).toContain('.modinfo');
    expect(text('family-ext-ebpf')).toContain('EM_BPF');

    // Tool safety cards.
    expect(text('safety-readelf')).toContain('静态读取');
    expect(text('safety-ldd')).toContain('LD_TRACE_LOADED_OBJECTS');
    expect(text('safety-ldd')).toContain('readelf -d');
    expect(text('safety-untrusted')).toContain('不执行任何机器码');
    expect(text('chapter09-page')).not.toMatch(/\bM[0-6]\b/);
  });

  it('shows numbering, overview and wrap-up built from real artifacts', async () => {
    renderAt('/ch/09');
    await waitForChapter();

    expect(screen.getByRole('heading', { name: '先看全貌' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '加固仪表盘' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'strip 实验室' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'ELF 家族图鉴' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '工具安全提醒' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '小结' })).toBeInTheDocument();
    expect(screen.getByText('01 · Overview')).toBeInTheDocument();
    expect(screen.getByText('02 · Hardening dashboard')).toBeInTheDocument();
    expect(screen.getByText('03 · Strip lab')).toBeInTheDocument();
    expect(screen.getByText('04 · ELF family')).toBeInTheDocument();
    expect(screen.getByText('05 · Tool safety')).toBeInTheDocument();
    expect(screen.getByText('06 · Wrap-up')).toBeInTheDocument();

    const overview = text('hardening-overview');
    expect(overview).toContain('16 个 ELF');
    expect(overview).toContain('9 个加固样本 · 8 项检查');
    expect(overview).toContain('partial RELRO');
    expect(text('overview-bridge')).toContain('承接第 8 章');
    expect(screen.getByTestId('overview-ch08-link')).toHaveAttribute('href', '/ch/08');
    expect(screen.getByTestId('overview-ch07-link')).toHaveAttribute('href', '/ch/07');
    expect(text('overview-global-flow')).toContain('从 ELF 字段到家族图鉴');
    expect(text('flow-fields')).toContain('PT_GNU_RELRO');
    expect(text('flow-badges')).toContain('通过 4 / 注意 3 / 信息 1');
    expect(text('flow-strip')).toContain('runtime.debug');
    expect(text('flow-strip')).toContain('e9 29 af 53');
    expect(text('overview-facts')).toContain('加固矩阵 9 × 8');
    expect(text('overview-samples')).toContain('启发式');
    expect(text('overview-samples')).toContain('ET_CORE');

    const summary = text('chapter-summary');
    expect(summary).toContain('9 个真实产物 × 8 项检查');
    expect(summary).toContain('partial RELRO');
    expect(summary).toContain('e9 29 af 53');
    expect(summary).toContain('libcalc.a');
    expect(screen.getByTestId('summary-verify')).toHaveTextContent('readelf -lW greet/greet_lazy');
    expect(screen.getByTestId('build-commands')).toHaveTextContent('6 条');
    expect(screen.getByTestId('build-commands')).toHaveTextContent('strip --strip-all');
    const cta = screen.getByTestId('summary-to-ch10');
    expect(cta).toHaveAttribute('href', '/ch/10');
    expect(cta).toHaveTextContent('下一章：综合实验室');
  });
});
