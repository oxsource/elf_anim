import { useMemo, useState } from 'react';
import clsx from 'clsx';
import { DemoBadge, RealBadge, SectionHeading } from '../../components/Feedback';
import type { SampleExperiment } from '../../data/samples';
import type { DynData } from './useDynData';

type SearchBinary = 'greet_lazy' | 'greet_rpath' | 'greet_badrunpath';

type LdOption = { value: string; id: string; label: string };

const BINARIES: Array<{ id: SearchBinary; label: string; detail: string }> = [
  { id: 'greet_lazy', label: 'greet_lazy', detail: 'DT_RUNPATH=$ORIGIN' },
  { id: 'greet_rpath', label: 'greet_rpath', detail: 'DT_RPATH=$ORIGIN（--disable-new-dtags）' },
  { id: 'greet_badrunpath', label: 'greet_badrunpath', detail: 'DT_RUNPATH=$ORIGIN/nowhere' },
];

const LD_OPTIONS: Record<SearchBinary, LdOption[]> = {
  greet_lazy: [
    { value: '', id: 'default', label: '未设置' },
    { value: 'alt_good', id: 'alt_good', label: 'alt_good' },
    { value: 'alt_badver', id: 'alt_badver', label: 'alt_badver' },
    { value: 'alt_unversioned', id: 'alt_unversioned', label: 'alt_unversioned' },
  ],
  greet_rpath: [
    { value: '', id: 'default', label: '未设置' },
    { value: 'alt_good', id: 'alt_good', label: 'alt_good' },
    { value: 'alt_badver', id: 'alt_badver', label: 'alt_badver' },
    { value: 'alt_unversioned', id: 'alt_unversioned', label: 'alt_unversioned' },
  ],
  greet_badrunpath: [
    { value: '', id: 'default', label: '未设置' },
    { value: '.', id: 'dot', label: '.（$ORIGIN 目录）' },
  ],
};

const LIBRARY_LABELS: Record<string, string> = {
  '': '$ORIGIN/libgreet.so.1（版本 12）',
  '.': '. /libgreet.so.1（版本 12）',
  alt_good: 'alt_good/libgreet.so.1（版本 777）',
  alt_badver: 'alt_badver/libgreet.so.1（仅 GREET_2.0）',
  alt_unversioned: 'alt_unversioned/libgreet.so.1（无版本信息）',
};

type LadderState = 'hit' | 'failed' | 'miss' | 'skip';

type LadderRow = {
  id: string;
  label: string;
  detail: string;
  state: LadderState;
  note: string;
  reference?: boolean;
};

type Verdict = {
  tone: 'ok' | 'warn' | 'error';
  label: string;
  text: string;
};

function experimentFor(
  experiments: SampleExperiment[],
  binary: SearchBinary,
  ldPath: string,
  preload: boolean,
): SampleExperiment | undefined {
  return experiments.find(
    (item) =>
      item.kind === 'search' &&
      item.params?.binary === binary &&
      item.params?.ldLibraryPath === ldPath &&
      item.params?.preload === (preload ? '1' : '0'),
  );
}

function verdictFor(
  experiment: SampleExperiment,
  binary: SearchBinary,
  ldPath: string,
  preload: boolean,
): Verdict {
  if (experiment.exitCode === 127) {
    return {
      tone: 'error',
      label: '找不到共享库（exit 127）',
      text: `DT_NEEDED 的 libgreet.so.1 在所有搜索位置都未命中：DT_RUNPATH=$ORIGIN/nowhere 指不到库，ld.so.cache 与默认目录也没有。${
        preload ? '即使 LD_PRELOAD 已加载并定义了 greet，ld.so 仍必须先找到被 DT_NEEDED 要求的库文件，所以依旧失败。' : ''
      }`,
    };
  }
  if (experiment.exitCode !== 0) {
    const candidate = LIBRARY_LABELS[ldPath] ?? ldPath;
    return {
      tone: 'error',
      label: '版本检查失败（exit 1，main 之前）',
      text: `LD_LIBRARY_PATH 先命中 ${candidate}；它虽然也有 SONAME=libgreet.so.1，但 VERDEF 只导出 GREET_2.0。greet_lazy 的 VERNEED 要求 GREET_1.0，ld.so 在装载阶段就报 version \`GREET_1.0' not found 并退出，${
        preload ? 'LD_PRELOAD 的抢占库也救不了：版本检查针对每个 DT_NEEDED 依赖库。' : ''
      }`,
    };
  }
  if (preload) {
    return {
      tone: 'ok',
      label: 'LD_PRELOAD 抢占',
      text: 'LD_PRELOAD=./libgreet_preload.so 在依赖库之前进入全局符号作用域；它导出同名且同为 GREET_1.0 版本节点的 greet / greet_version，因此调用被抢占（版本 99）。',
    };
  }
  if (experiment.stdout.includes('alt_good')) {
    return {
      tone: 'warn',
      label: 'LD_LIBRARY_PATH 胜出',
      text: '对 DT_RUNPATH 而言，LD_LIBRARY_PATH 先搜索：alt_good/libgreet.so.1 与 $ORIGIN 下的库同名同 SONAME，所以被选中（版本 777）。这就是 RUNPATH 与 RPATH 的关键差别。',
    };
  }
  if (experiment.stderr.includes('no version information available')) {
    return {
      tone: 'warn',
      label: '无版本信息：警告后继续',
      text: 'LD_LIBRARY_PATH 先命中 alt_unversioned/libgreet.so.1；它没有 .gnu.version_d，ld.so 对 greet_lazy 的 GREET_1.0 需求给出 “no version information available” 警告，但仍把调用绑定到未版本化的 greet / greet_version（版本 12）。',
    };
  }
  if (binary === 'greet_rpath' && ldPath !== '') {
    return {
      tone: 'ok',
      label: 'DT_RPATH 胜出',
      text: `DT_RPATH=$ORIGIN 先于 LD_LIBRARY_PATH 搜索：$ORIGIN/libgreet.so.1 先被选中（版本 12），${LIBRARY_LABELS[ldPath]} 根本轮不到。换成 greet_lazy（RUNPATH）时同一环境变量会选中替代库。`,
    };
  }
  if (binary === 'greet_badrunpath' && ldPath === '.') {
    return {
      tone: 'ok',
      label: 'LD_LIBRARY_PATH=. 修复',
      text: 'RUNPATH=$ORIGIN/nowhere 没命中；LD_LIBRARY_PATH=. 在 RUNPATH 之前搜索当前目录，命中 ./libgreet.so.1（版本 12），程序正常运行。',
    };
  }
  if (binary === 'greet_rpath') {
    return {
      tone: 'ok',
      label: 'DT_RPATH=$ORIGIN 命中',
      text: '没有 LD_PRELOAD，也没有 LD_LIBRARY_PATH：ld.so 按 DT_RPATH=$ORIGIN 找到可执行文件旁的 libgreet.so.1（版本 12）。即使之后加上 LD_LIBRARY_PATH，RPATH 仍会先被搜索。',
    };
  }
  return {
    tone: 'ok',
    label: 'RUNPATH=$ORIGIN 命中',
    text: '没有 LD_PRELOAD，也没有 LD_LIBRARY_PATH：ld.so 按 DT_RUNPATH=$ORIGIN 找到可执行文件旁的 libgreet.so.1（版本 12）。ld.so.cache 与默认目录不需要被搜索到。',
  };
}

function ladderRows(
  experiment: SampleExperiment,
  order: 'rpath' | 'runpath',
  ldPath: string,
  preload: boolean,
  runpathDetail: string,
): LadderRow[] {
  const rows: LadderRow[] = [];
  const succeeded = experiment.exitCode === 0;
  const preloadState: LadderState = !preload ? 'skip' : succeeded ? 'hit' : 'failed';
  rows.push({
    id: 'preload',
    label: 'LD_PRELOAD',
    detail: '总是最先加载（AT_SECURE/setuid 程序除外）',
    state: preloadState,
    note: !preload
      ? '未设置'
      : succeeded
        ? 'libgreet_preload.so 抢占 greet/greet_version → 版本 99'
        : '已加载，但随后因依赖库缺失或版本不符而失败',
  });

  if (order === 'rpath') {
    rows.push({
      id: 'rpath',
      label: 'DT_RPATH',
      detail: '$ORIGIN → public/samples/greet',
      state: succeeded ? 'hit' : 'miss',
      note: succeeded
        ? preload
          ? '依赖库 $ORIGIN/libgreet.so.1 仍被加载并核对版本；但符号已被 LD_PRELOAD 抢占'
          : '命中 $ORIGIN/libgreet.so.1 → 版本 12（即使设置了 LD_LIBRARY_PATH）'
        : '搜索未命中',
    });
  }

  let ldState: LadderState;
  let ldNote: string;
  if (ldPath === '') {
    ldState = 'skip';
    ldNote = '未设置';
  } else if (order === 'rpath') {
    ldState = 'skip';
    ldNote = 'RPATH 已先命中，轮不到它';
  } else if (experiment.exitCode === 127) {
    ldState = 'miss';
    ldNote = '搜索未命中';
  } else if (experiment.exitCode === 1) {
    ldState = 'failed';
    ldNote = '命中 alt_badver/libgreet.so.1，但只导出 GREET_2.0 → 版本检查失败';
  } else {
    ldState = 'hit';
    ldNote =
      ldPath === '.'
        ? '命中 ./libgreet.so.1 → 版本 12'
        : `命中 ${LIBRARY_LABELS[ldPath] ?? ldPath}`;
  }
  rows.push({
    id: 'ld_library_path',
    label: 'LD_LIBRARY_PATH',
    detail: ldPath ? `LD_LIBRARY_PATH=${ldPath}` : '未设置',
    state: ldState,
    note: ldNote,
  });

  if (order === 'runpath') {
    let runState: LadderState;
    let runNote: string;
    if (experiment.exitCode === 127) {
      runState = 'miss';
      runNote = runpathDetail.includes('/nowhere')
        ? '$ORIGIN/nowhere 指向不存在的目录'
        : '搜索未命中';
    } else if (ldPath !== '' && experiment.exitCode !== 1) {
      runState = 'skip';
      runNote = 'LD_LIBRARY_PATH 已先命中';
    } else if (ldPath !== '' && experiment.exitCode === 1) {
      runState = 'skip';
      runNote = 'LD_LIBRARY_PATH 已先命中（随后版本检查失败）';
    } else {
      runState = succeeded ? 'hit' : 'miss';
      runNote = succeeded
        ? preload
          ? '依赖库 $ORIGIN/libgreet.so.1 仍被加载并核对版本；但符号已被 LD_PRELOAD 抢占'
          : '命中 $ORIGIN/libgreet.so.1 → 版本 12'
        : '搜索未命中';
    }
    rows.push({
      id: 'runpath',
      label: 'DT_RUNPATH',
      detail: runpathDetail,
      state: runState,
      note: runNote,
    });
  }

  const reachedDefault = experiment.exitCode === 127;
  rows.push({
    id: 'cache',
    label: 'ld.so.cache',
    detail: 'ldconfig 维护的缓存（参考实现）',
    state: reachedDefault ? 'miss' : 'skip',
    note: reachedDefault ? '缓存里没有 libgreet.so.1' : '前面已命中，不再继续搜索',
    reference: true,
  });
  rows.push({
    id: 'default_dirs',
    label: '默认目录',
    detail: '/lib/x86_64-linux-gnu、/usr/lib/x86_64-linux-gnu 等（参考实现）',
    state: reachedDefault ? 'miss' : 'skip',
    note: reachedDefault ? '系统目录未安装 libgreet.so.1' : '前面已命中，不再继续搜索',
    reference: true,
  });
  return rows;
}

/** Order-only reference ladder when no real experiment matches the selected environment. */
function referenceLadder(order: 'rpath' | 'runpath', ldPath: string, preload: boolean): LadderRow[] {
  const rows: LadderRow[] = [
    {
      id: 'preload',
      label: 'LD_PRELOAD',
      detail: '总是最先加载（AT_SECURE/setuid 程序除外）',
      state: 'skip',
      note: preload ? '未记录对应真实实验' : '未设置',
    },
  ];
  if (order === 'rpath') {
    rows.push({
      id: 'rpath',
      label: 'DT_RPATH',
      detail: '$ORIGIN → public/samples/greet',
      state: 'skip',
      note: '未记录对应真实实验（仅列顺序）',
    });
  }
  rows.push({
    id: 'ld_library_path',
    label: 'LD_LIBRARY_PATH',
    detail: ldPath ? `LD_LIBRARY_PATH=${ldPath}` : '未设置',
    state: 'skip',
    note: '未记录对应真实实验（仅列顺序）',
  });
  if (order === 'runpath') {
    rows.push({
      id: 'runpath',
      label: 'DT_RUNPATH',
      detail: '$ORIGIN → public/samples/greet',
      state: 'skip',
      note: '未记录对应真实实验（仅列顺序）',
    });
  }
  rows.push(
    {
      id: 'cache',
      label: 'ld.so.cache',
      detail: 'ldconfig 维护的缓存（参考实现）',
      state: 'skip',
      note: '未记录对应真实实验（仅列顺序）',
      reference: true,
    },
    {
      id: 'default_dirs',
      label: '默认目录',
      detail: '/lib/x86_64-linux-gnu、/usr/lib/x86_64-linux-gnu 等（参考实现）',
      state: 'skip',
      note: '未记录对应真实实验（仅列顺序）',
      reference: true,
    },
  );
  return rows;
}

const STATE_STYLE: Record<LadderState, string> = {
  hit: 'border-rodata/45 bg-rodata/10 text-rodata',
  failed: 'border-danger/45 bg-danger/10 text-danger',
  miss: 'border-data/40 bg-data/10 text-data',
  skip: 'border-line bg-ink/40 text-muted/70',
};

const STATE_LABEL: Record<LadderState, string> = {
  hit: '命中',
  failed: '命中但失败',
  miss: '未命中',
  skip: '跳过',
};

function LadderColumn({
  columnId,
  title,
  subtitle,
  badge,
  isCurrent,
  rows,
}: {
  columnId: 'rpath' | 'runpath';
  title: string;
  subtitle: string;
  badge: string;
  isCurrent: boolean;
  rows: LadderRow[];
}) {
  return (
    <div
      className={clsx(
        'rounded-2xl border bg-ink/45 p-4',
        isCurrent ? 'border-code/40' : 'border-line/70',
      )}
      data-testid={`search-ladder-${columnId}`}
      data-current={isCurrent ? 'true' : 'false'}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-mono text-[11px] text-paper">{title}</p>
        <span
          className={clsx(
            'rounded-md border px-1.5 py-0.5 font-mono text-[9.5px]',
            isCurrent
              ? 'border-code/40 bg-code/10 text-code'
              : 'border-line bg-surface/60 text-muted',
          )}
        >
          {badge}
        </span>
      </div>
      <p className="mt-1 text-[11px] leading-5 text-muted">{subtitle}</p>
      <ol className="mt-3 space-y-1.5">
        {rows.map((row, index) => (
          <li
            key={row.id}
            data-testid={`search-ladder-${columnId}-${row.id}`}
            data-state={row.state}
            className={clsx('rounded-xl border px-3 py-2', STATE_STYLE[row.state])}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-[11.5px]">
                {index + 1}. {row.label}
              </span>
              <span className="font-mono text-[10px]">{STATE_LABEL[row.state]}</span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] leading-5">
              <span className="font-mono opacity-85">{row.detail}</span>
              {row.reference && (
                <span className="rounded border border-current/30 px-1 font-mono text-[9.5px]">参考实现</span>
              )}
            </div>
            <p className="mt-1 text-[11px] leading-5 text-paper/80">{row.note}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function SearchLab({ data }: { data: DynData }) {
  const [binary, setBinary] = useState<SearchBinary>('greet_lazy');
  const [ldPath, setLdPath] = useState('');
  const [preload, setPreload] = useState(false);

  const experiment = useMemo(
    () => experimentFor(data.experiments, binary, ldPath, preload),
    [data.experiments, binary, ldPath, preload],
  );

  const selectBinary = (next: SearchBinary) => {
    setBinary(next);
    if (!LD_OPTIONS[next].some((option) => option.value === ldPath)) setLdPath('');
  };

  if (!experiment) {
    return (
      <section className="panel p-5" data-testid="search-lab">
        <p className="text-[13px] text-danger">该组合没有记录在 manifest 中。</p>
      </section>
    );
  }

  const verdict = verdictFor(experiment, binary, ldPath, preload);
  // Both columns use real recorded runs: the current binary, or the same environment
  // running the other binary (greet_lazy vs greet_rpath) when such a record exists.
  const preloadRaw = preload ? '1' : '0';
  const findSearch = (candidate: SearchBinary, candidateLdPath: string) =>
    data.experiments.find(
      (item) =>
        item.kind === 'search' &&
        item.params?.binary === candidate &&
        item.params?.ldLibraryPath === candidateLdPath &&
        item.params?.preload === preloadRaw,
    );
  const lazyExperiment = binary === 'greet_lazy' ? experiment : findSearch('greet_lazy', ldPath);
  const rpathExperiment = binary === 'greet_rpath' ? experiment : findSearch('greet_rpath', ldPath);
  const runpathExperiment = binary === 'greet_badrunpath' ? experiment : lazyExperiment;
  const detailFor = (candidate: SampleExperiment | undefined) =>
    candidate?.params?.binary === 'greet_badrunpath'
      ? '$ORIGIN/nowhere'
      : '$ORIGIN → public/samples/greet';
  const rpathRows = rpathExperiment
    ? ladderRows(
        rpathExperiment,
        'rpath',
        rpathExperiment.params?.ldLibraryPath ?? '',
        rpathExperiment.params?.preload === '1',
        '$ORIGIN → public/samples/greet',
      )
    : referenceLadder('rpath', ldPath, preload);
  const runpathRows = runpathExperiment
    ? ladderRows(
        runpathExperiment,
        'runpath',
        runpathExperiment.params?.ldLibraryPath ?? '',
        runpathExperiment.params?.preload === '1',
        detailFor(runpathExperiment),
      )
    : referenceLadder('runpath', ldPath, preload);
  const rpathBadge = rpathExperiment
    ? rpathExperiment === experiment
      ? '当前选择 · 真实记录'
      : '同环境对照 · greet_rpath 的真实记录'
    : '无对应真实记录 · 仅列顺序';
  const runpathBadge = runpathExperiment
    ? runpathExperiment === experiment
      ? '当前选择 · 真实记录'
      : '同环境对照 · greet_lazy 的真实记录'
    : '无对应真实记录 · 仅列顺序';
  const toneClass =
    verdict.tone === 'ok'
      ? 'border-rodata/40 bg-rodata/5'
      : verdict.tone === 'warn'
        ? 'border-data/40 bg-data/5'
        : 'border-danger/40 bg-danger/5';
  const toneText =
    verdict.tone === 'ok' ? 'text-rodata' : verdict.tone === 'warn' ? 'text-data' : 'text-danger';

  return (
    <section className="panel overflow-hidden p-5 sm:p-6" data-testid="search-lab" aria-label="库搜索路径实验">
      <SectionHeading
        eyebrow="Library search lab"
        title="库搜索路径实验：RUNPATH、RPATH、LD_LIBRARY_PATH 与 LD_PRELOAD 谁先说话？"
        description="下面每一次切换都对应 manifest 里一条真实运行记录（23 个实验）：同一 cwd（public/samples/greet）下切换二进制、LD_LIBRARY_PATH 与 LD_PRELOAD，展示真实退出码、stdout 与 stderr。"
        right={
          <>
            <RealBadge>真实产物 · 真实 ld.so 运行记录</RealBadge>
            <DemoBadge>参考实现 · 默认目录与缓存步骤</DemoBadge>
          </>
        }
      />

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <div className="space-y-3">
          <div>
            <p className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-muted">① 选择二进制（决定 RUNPATH / RPATH / 坏路径）</p>
            <div className="grid gap-1.5" role="group" aria-label="选择实验二进制">
              {BINARIES.map((item) => {
                const active = item.id === binary;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`search-binary-${item.id}`}
                    aria-pressed={active}
                    onClick={() => selectBinary(item.id)}
                    className={clsx(
                      'rounded-xl border px-3 py-2 text-left transition-colors',
                      active ? 'border-code/55 bg-code/10' : 'border-line bg-ink/45 hover:border-line-strong',
                    )}
                  >
                    <span className={clsx('font-mono text-[12px] font-semibold', active ? 'text-code' : 'text-paper')}>
                      {item.label}
                    </span>
                    <span className="ml-2 font-mono text-[10.5px] text-muted">{item.detail}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-muted">② LD_LIBRARY_PATH</p>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="选择 LD_LIBRARY_PATH">
              {LD_OPTIONS[binary].map((option) => {
                const active = option.value === ldPath;
                return (
                  <button
                    key={option.id}
                    type="button"
                    data-testid={`search-ldpath-${option.id}`}
                    aria-pressed={active}
                    onClick={() => setLdPath(option.value)}
                    className={clsx(
                      'rounded-lg border px-2.5 py-1.5 font-mono text-[11px] transition-colors',
                      active ? 'border-dyn/55 bg-dyn/10 text-dyn' : 'border-line bg-ink/50 text-muted hover:text-paper',
                    )}
                  >
                    {option.id === 'default' ? '未设置' : option.value}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-muted">③ LD_PRELOAD</p>
            <button
              type="button"
              role="switch"
              aria-checked={preload}
              data-testid="search-preload-toggle"
              onClick={() => setPreload((value) => !value)}
              className={clsx(
                'inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-[12px] font-medium transition-colors',
                preload ? 'border-code/45 bg-code/10 text-code' : 'border-line bg-ink/50 text-muted hover:text-paper',
              )}
            >
              <span
                aria-hidden="true"
                className={clsx(
                  'relative h-4 w-7 rounded-full border transition-colors',
                  preload ? 'border-code/60 bg-code/30' : 'border-line-strong bg-surface-2',
                )}
              >
                <span
                  className={clsx(
                    'absolute top-0.5 h-2.5 w-2.5 rounded-full transition-all',
                    preload ? 'left-3.5 bg-code' : 'left-0.5 bg-muted',
                  )}
                />
              </span>
              LD_PRELOAD=./libgreet_preload.so {preload ? '开' : '关'}
            </button>
          </div>

          <div className="rounded-xl border border-line/70 bg-ink/45 p-3 text-[11px] leading-5 text-muted">
            <p className="font-mono text-[10px] uppercase tracking-wider text-muted">候选库（都在 public/samples/greet 下，文件名都叫 libgreet.so.1）</p>
            <ul className="mt-2 space-y-1.5">
              <li>
                <span className="font-mono text-paper">libgreet.so.1</span>：同目录原版，GREET_1.0，版本 12
              </li>
              <li>
                <span className="font-mono text-paper">alt_good/libgreet.so.1</span>：同名替代库，GREET_1.0，版本 777
              </li>
              <li>
                <span className="font-mono text-paper">alt_badver/libgreet.so.1</span>：只导出 GREET_2.0
              </li>
              <li>
                <span className="font-mono text-paper">alt_unversioned/libgreet.so.1</span>：没有版本信息
              </li>
              <li>
                <span className="font-mono text-paper">libgreet_preload.so</span>：LD_PRELOAD 抢占库，GREET_1.0，版本 99
              </li>
            </ul>
          </div>
        </div>

        <div className="space-y-3">
          <div className={clsx('rounded-2xl border p-4', toneClass)} data-testid="search-result">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className={clsx('text-[13px] font-semibold', toneText)}>{verdict.label}</span>
              <span className="mono-chip" data-testid="search-result-exit">
                exit {experiment.exitCode}
              </span>
            </div>
            <p className={clsx('mt-1.5 font-mono text-[10.5px] break-all', toneText)} data-testid="search-command">
              $ {experiment.command}
            </p>
            <p className="mt-2 text-[12.5px] leading-6 text-paper/90" data-testid="search-verdict">
              {verdict.text}
            </p>
            <div className="mt-3 space-y-2">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-wider text-muted">stdout（真实）</p>
                <pre
                  data-testid="search-stdout"
                  className="mt-1 min-h-[20px] whitespace-pre-wrap break-words rounded-lg border border-line/60 bg-ink/60 px-3 py-2 font-mono text-[10.5px] leading-5 text-paper/90"
                >
                  {experiment.stdout || '（空）'}
                </pre>
              </div>
              <div>
                <p className="font-mono text-[10px] uppercase tracking-wider text-muted">stderr（真实）</p>
                <pre
                  data-testid="search-stderr"
                  className="mt-1 min-h-[20px] whitespace-pre-wrap break-words rounded-lg border border-line/60 bg-ink/60 px-3 py-2 font-mono text-[10.5px] leading-5 text-danger"
                >
                  {experiment.stderr || '（空）'}
                </pre>
              </div>
            </div>
          </div>
          <p className="text-[11px] leading-5 text-muted">
            真实运行记录：{experiment.title}。{experiment.description}
          </p>
        </div>
      </div>

      <div className="mt-4 grid gap-3 lg:grid-cols-2" data-testid="search-ladder">
        <LadderColumn
          columnId="rpath"
          title="带 DT_RPATH 时：greet_rpath（→ --disable-new-dtags）"
          subtitle="LD_PRELOAD → DT_RPATH → LD_LIBRARY_PATH → ld.so.cache → 默认目录。RPATH 只在该 ELF 没有 DT_RUNPATH 时生效。"
          badge={rpathBadge}
          isCurrent={rpathExperiment === experiment}
          rows={rpathRows}
        />
        <LadderColumn
          columnId="runpath"
          title="带 DT_RUNPATH 时：greet_lazy / greet_badrunpath"
          subtitle="LD_PRELOAD → LD_LIBRARY_PATH → DT_RUNPATH → ld.so.cache → 默认目录。现代链接器默认写 RUNPATH。"
          badge={runpathBadge}
          isCurrent={runpathExperiment === experiment}
          rows={runpathRows}
        />
      </div>
      <p className="mt-2 text-[11px] leading-5 text-muted">
        高亮步骤表示对应真实实验的判定位置：当前选择的二进制一列标“当前选择”，另一列在同一 LD_LIBRARY_PATH 与
        LD_PRELOAD 环境下运行另一个二进制的真实记录（因此可以直接对比 RPATH 与 RUNPATH 的搜索顺序差异）；若该环境没有对照记录，则仅列出顺序。ld.so.cache
        与默认目录标为“参考实现”，因为 libgreet.so.1 并未安装到本容器系统路径。setuid / AT_SECURE
        程序会忽略 LD_PRELOAD 与 LD_LIBRARY_PATH（且只采用受信任路径的 RPATH），本项目不构建 setuid 样本，只在文字中说明该特例。
      </p>
    </section>
  );
}
