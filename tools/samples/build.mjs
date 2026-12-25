#!/usr/bin/env node
/**
 * Build all real ELF samples inside the pinned Ubuntu 24.04 container and
 * generate public/samples/manifest.json.
 *
 * Run inside the container:
 *   bash tools/samples/build.sh
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import {
  BASE_IMAGE,
  BUILD_ENV,
  OUT_ROOT,
  REPO_ROOT,
  SOURCE_DATE_EPOCH,
  collectBaseline,
  filterLdDebugBindings,
} from './env.mjs';
import { collectFacts } from './readelf.mjs';

const TOOLS_SRC = path.join(REPO_ROOT, 'tools', 'samples', 'src');
const REPRO_FLAG = `-ffile-prefix-map=${REPO_ROOT}=.`;
const MAX_BUFFER = 64 * 1024 * 1024;

let currentCommands = [];

function normalizeText(text) {
  return text.replaceAll(REPO_ROOT, '<repo>');
}

function quoteArg(arg) {
  const normalized = normalizeText(arg);
  if (/^[A-Za-z0-9_@%+=:,./-]+$/.test(normalized)) return normalized;
  return `'${normalized.replaceAll("'", "'\\''")}'`;
}

function renderCommand(cmd, args) {
  return [cmd, ...args].map(quoteArg).join(' ');
}

function run(cmd, args, { record = true, cwd = REPO_ROOT, allowFailure = false } = {}) {
  const result = spawnSync(cmd, args, {
    cwd,
    env: BUILD_ENV,
    encoding: 'utf8',
    maxBuffer: MAX_BUFFER,
  });
  if (result.error) throw result.error;
  if (result.status !== 0 && !allowFailure) {
    throw new Error(
      `command failed (${result.status}): ${renderCommand(cmd, args)}\nstdout:\n${result.stdout}\nstderr:\n${result.stderr}`,
    );
  }
  if (record) {
    const display = renderCommand(cmd, args);
    currentCommands.push(display);
    console.log(`  $ ${display}`);
  }
  return result;
}

function mustRun(cmd, args) {
  const result = run(cmd, args, { record: false });
  return result.stdout;
}

function sha256File(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

function fileInfo(relToOut) {
  const abs = path.join(OUT_ROOT, relToOut);
  return { size: statSync(abs).size, sha256: sha256File(abs) };
}

function walkFiles(dir, base = dir) {
  const files = [];
  for (const name of readdirSync(dir).sort()) {
    const abs = path.join(dir, name);
    const stat = statSync(abs);
    if (stat.isDirectory()) {
      files.push(...walkFiles(abs, base));
    } else if (stat.isFile()) {
      files.push(path.relative(base, abs).split(path.sep).join('/'));
    }
  }
  return files;
}

function copySources(sampleId) {
  const from = path.join(TOOLS_SRC, sampleId);
  const to = path.join(OUT_ROOT, 'src', sampleId);
  cpSync(from, to, { recursive: true });
  return walkFiles(to).map((relative) => ({
    path: `src/${sampleId}/${relative}`,
    ...fileInfo(`src/${sampleId}/${relative}`),
  }));
}

function prepareSample(sampleId) {
  currentCommands = [];
  mkdirSync(path.join(OUT_ROOT, sampleId), { recursive: true });
  const sources = copySources(sampleId);
  return sources;
}

const READELF_CONTEXT_ARGS = {
  header: ['-h'],
  programHeaders: ['-lW'],
  sections: ['-SW'],
  symbols: ['-sW'],
  relocations: ['-rW'],
  dynamic: ['-dW'],
  notes: ['-nW'],
  versionInfo: ['-VW'],
};

function captureElfContexts(relToRepo, extraContexts = []) {
  const contexts = {};
  for (const key of ['header', 'programHeaders', 'sections', 'symbols', 'relocations']) {
    contexts[key] = mustRun('readelf', [...READELF_CONTEXT_ARGS[key], relToRepo]);
  }

  const dynamic = mustRun('readelf', [...READELF_CONTEXT_ARGS.dynamic, relToRepo]);
  if (dynamic.includes('Dynamic section')) contexts.dynamic = dynamic;

  const notes = mustRun('readelf', [...READELF_CONTEXT_ARGS.notes, relToRepo]);
  if (notes.trim().length > 0) contexts.notes = notes;

  for (const extra of extraContexts) {
    if (!READELF_CONTEXT_ARGS[extra]) throw new Error(`unknown readelf context: ${extra}`);
    contexts[extra] = mustRun('readelf', [...READELF_CONTEXT_ARGS[extra], relToRepo]);
  }

  return contexts;
}

function captureObjdump(relToRepo, kind) {
  const base = kind === 'elf-object' ? ['-dr'] : ['-d'];
  return mustRun('objdump', [...base, '-M', 'intel', '-l', relToRepo]);
}

function runArtifact(relToOut, { args = [], expectExit = 0, expectStdout, expectStderr = '' } = {}) {
  const abs = path.join(OUT_ROOT, relToOut);
  const result = spawnSync(abs, args, {
    cwd: path.dirname(abs),
    env: BUILD_ENV,
    encoding: 'utf8',
    maxBuffer: MAX_BUFFER,
  });
  if (result.error) throw result.error;
  if (result.status !== expectExit) {
    throw new Error(
      `run ${relToOut}: exit code ${result.status}, expected ${expectExit}\nstdout:\n${result.stdout}\nstderr:\n${result.stderr}`,
    );
  }
  if (expectStdout !== undefined && result.stdout !== expectStdout) {
    throw new Error(
      `run ${relToOut}: stdout mismatch\n--- expected ---\n${expectStdout}\n--- actual ---\n${result.stdout}`,
    );
  }
  if (result.stderr !== expectStderr) {
    throw new Error(
      `run ${relToOut}: stderr mismatch\n--- expected ---\n${expectStderr}\n--- actual ---\n${result.stderr}`,
    );
  }
  return {
    args,
    exitCode: result.status,
    stdout: result.stdout,
    stderr: result.stderr,
  };
}

function elfArtifact(relToOut, spec) {
  const relToRepo = `public/samples/${relToOut}`;
  const contexts = captureElfContexts(relToRepo, spec.extraReadelf ?? []);
  const artifact = {
    id: relToOut.split('/').slice(1).join('/'),
    path: relToOut,
    kind: spec.kind,
    description: spec.description,
    ...fileInfo(relToOut),
    readelf: contexts,
    facts: collectFacts(contexts),
  };
  if (spec.linkWarnings && spec.linkWarnings.length > 0) {
    artifact.linkWarnings = spec.linkWarnings;
  }
  if (spec.disassemble) {
    artifact.objdump = { disassembly: captureObjdump(relToRepo, spec.kind) };
  }
  if (spec.run) {
    artifact.run = runArtifact(relToOut, spec.run);
  }
  return artifact;
}

/**
 * Run a toolchain invocation that is expected to fail (e.g. a wrong archive
 * order or a region overflow) and record the real diagnostics in the manifest.
 * The output path must be inside public/samples so paths stay deterministic;
 * ld removes its output on failure, which we assert here.
 */
function errorScenario(id, title, description, cmd, args) {
  const result = spawnSync(cmd, args, {
    cwd: REPO_ROOT,
    env: BUILD_ENV,
    encoding: 'utf8',
    maxBuffer: MAX_BUFFER,
  });
  if (result.error) throw result.error;
  const display = renderCommand(cmd, args);
  console.log(`  $ ${display}   # expected failure (exit ${result.status})`);
  if (result.status === 0) {
    throw new Error(`scenario ${id} unexpectedly succeeded`);
  }
  const outIndex = args.indexOf('-o');
  const outputArg = outIndex >= 0 ? args[outIndex + 1] : undefined;
  if (!outputArg || !outputArg.startsWith('public/samples/')) {
    throw new Error(`scenario ${id}: -o must point inside public/samples`);
  }
  if (existsSync(path.join(REPO_ROOT, outputArg))) {
    throw new Error(`failed scenario ${id} left an output file: ${outputArg}`);
  }
  return {
    id,
    title,
    description,
    argv: [cmd, ...args],
    command: display,
    expect: 'error',
    exitCode: result.status,
    stdout: normalizeText(result.stdout),
    stderr: normalizeText(result.stderr),
    output: outputArg.replace(/^public\/samples\//, ''),
  };
}

function archiveArtifact(relToOut, spec) {
  const relToRepo = `public/samples/${relToOut}`;
  const members = mustRun('ar', ['t', relToRepo]);
  const symbolIndex = mustRun('nm', ['-s', relToRepo]);
  return {
    id: relToOut.split('/').slice(1).join('/'),
    path: relToOut,
    kind: 'archive',
    description: spec.description,
    ...fileInfo(relToOut),
    archive: { members, symbolIndex },
  };
}

function textArtifact(relToOut, spec) {
  return {
    id: relToOut.split('/').slice(1).join('/'),
    path: relToOut,
    kind: spec.kind ?? 'text',
    description: spec.description,
    ...fileInfo(relToOut),
  };
}

function noteCommand(display) {
  currentCommands.push(display);
  console.log(`  $ ${display}`);
}

/**
 * Run a real dynamic-loader experiment (search paths, LD_PRELOAD, version checks,
 * dlopen) from a directory inside public/samples and record the observed exit
 * code, stdout and stderr in the manifest. All environment values are relative
 * to the working directory so no host/container absolute path leaks into output.
 */
function runExperiment({
  id,
  title,
  description,
  kind,
  argv,
  env = {},
  params,
  expectExit,
  cwd = 'greet',
}) {
  const workdir = path.join(OUT_ROOT, cwd);
  const result = spawnSync(argv[0], argv.slice(1), {
    cwd: workdir,
    env: { ...BUILD_ENV, ...env },
    encoding: 'utf8',
    maxBuffer: MAX_BUFFER,
  });
  if (result.error) throw result.error;
  if (expectExit !== undefined && result.status !== expectExit) {
    throw new Error(
      `experiment ${id}: exit ${result.status}, expected ${expectExit}\nstdout:\n${result.stdout}\nstderr:\n${result.stderr}`,
    );
  }
  const command = [
    ...Object.entries(env).map(([key, value]) => `${key}=${quoteArg(value)}`),
    ...argv.map(quoteArg),
  ].join(' ');
  console.log(`  $ (cd public/samples/${cwd} && ${command})   # exit ${result.status}`);
  return {
    id,
    title,
    description,
    kind,
    cwd,
    argv,
    env,
    ...(params ? { params } : {}),
    command,
    exitCode: result.status,
    stdout: normalizeText(result.stdout),
    stderr: normalizeText(result.stderr),
  };
}

const S = (sampleId, file) => `public/samples/src/${sampleId}/${file}`;
const O = (sampleId, file) => `public/samples/${sampleId}/${file}`;

/* ------------------------------------------------------------------ */
/* Sample definitions                                                  */
/* ------------------------------------------------------------------ */

function buildHello() {
  const sources = prepareSample('hello');
  const c = S('hello', 'hello.c');

  run('gcc', ['-g', '-O0', REPRO_FLAG, '-Wl,--build-id=sha1', c, '-o', O('hello', 'hello_pie')]);
  run('gcc', [
    '-g',
    '-O0',
    '-no-pie',
    '-fno-pie',
    REPRO_FLAG,
    '-Wl,--build-id=sha1',
    c,
    '-o',
    O('hello', 'hello_nopie'),
  ]);
  run('gcc', ['-g', '-O0', '-c', REPRO_FLAG, c, '-o', O('hello', 'hello.o')]);

  const artifacts = [
    elfArtifact('hello/hello_pie', {
      kind: 'elf-executable',
      description: '默认 PIE 可执行文件（ET_DYN），使用真实 libc 与解释器 ld-linux-x86-64.so.2',
      disassemble: true,
      run: { expectStdout: 'Hello from ELF!\n' },
    }),
    elfArtifact('hello/hello_nopie', {
      kind: 'elf-executable',
      description: '非 PIE 可执行文件（ET_EXEC），固定虚拟地址，便于观察地址布局',
      disassemble: true,
      run: { expectStdout: 'Hello from ELF!\n' },
    }),
    elfArtifact('hello/hello.o', {
      kind: 'elf-object',
      description: 'ET_REL 目标文件：代码地址从 0 开始，含未定义符号 puts 与重定位',
      disassemble: true,
    }),
  ];

  return {
    sources,
    artifacts,
    notes: [
      'hello_pie 使用 GCC 默认 PIE；hello_nopie 显式使用 -no-pie -fno-pie。',
      '实际运行输出均来自容器内真实执行，未使用任何占位数据。',
    ],
  };
}

function buildPipeline() {
  const sources = prepareSample('pipeline');
  const c = S('pipeline', 'pipeline.c');

  run('gcc', ['-E', '-fno-pie', c, '-o', O('pipeline', 'pipeline.i')]);

  const variants = ['O0', 'O2'];
  for (const opt of variants) {
    run('gcc', [
      '-S',
      `-${opt}`,
      '-g',
      '-masm=intel',
      '-fno-pie',
      '-fno-pic',
      '-fno-asynchronous-unwind-tables',
      REPRO_FLAG,
      c,
      '-o',
      O('pipeline', `pipeline_${opt}.s`),
    ]);
    run('gcc', [
      '-c',
      `-${opt}`,
      '-g',
      '-fno-pie',
      '-fno-pic',
      '-fno-asynchronous-unwind-tables',
      '-fno-stack-protector',
      REPRO_FLAG,
      c,
      '-o',
      O('pipeline', `pipeline_${opt}.o`),
    ]);
  }

  const artifacts = [
    textArtifact('pipeline/pipeline.i', { description: '预处理输出：宏展开、条件编译展开后的翻译单元' }),
    textArtifact('pipeline/pipeline_O0.s', { description: '-O0 的 Intel 语法汇编（含调试行信息）' }),
    elfArtifact('pipeline/pipeline_O0.o', {
      kind: 'elf-object',
      description: '-O0 目标文件：保留 helper/compute/main 的函数结构',
      disassemble: true,
    }),
    textArtifact('pipeline/pipeline_O2.s', { description: '-O2 的 Intel 语法汇编' }),
    elfArtifact('pipeline/pipeline_O2.o', {
      kind: 'elf-object',
      description: '-O2 目标文件：内联、常量传播等优化后的结果',
      disassemble: true,
    }),
  ];

  return {
    sources,
    artifacts,
    notes: [
      'pipeline.c 不依赖 libc，便于直接观察 .i/.s/.o 的变化。',
      '只生成到目标文件，不进行链接；.o 中仍包含未解析的重定位。',
    ],
  };
}

function buildCalc() {
  const sources = prepareSample('calc');
  const common = [
    '-g',
    '-O0',
    '-fno-pie',
    '-fno-pic',
    '-fno-asynchronous-unwind-tables',
    '-fno-stack-protector',
    REPRO_FLAG,
  ];
  const linkCommon = ['-nostdlib', '-static', '-no-pie', '-Wl,-e,_start', '-Wl,--build-id=sha1'];

  run('gcc', ['-c', '-g', '-O0', '-fno-pie', '-fno-pic', REPRO_FLAG, S('calc', 'start.S'), '-o', O('calc', 'start.o')]);
  for (const name of ['main.c', 'add.c', 'mul.c', 'log.c', 'pick_main.c', 'weak.c', 'strong.c', 'strong2.c']) {
    run('gcc', ['-c', ...common, S('calc', name), '-o', O('calc', name.replace('.c', '.o'))]);
  }
  run('ar', ['rcsD', O('calc', 'libcalc.a'), O('calc', 'mul.o'), O('calc', 'log.o')]);
  run('gcc', [
    ...linkCommon,
    `-Wl,-Map=${O('calc', 'calc.map')}`,
    O('calc', 'start.o'),
    O('calc', 'main.o'),
    O('calc', 'add.o'),
    '-Lpublic/samples/calc',
    '-lcalc',
    '-o',
    O('calc', 'calc'),
  ]);
  run('gcc', [
    ...linkCommon,
    O('calc', 'start.o'),
    O('calc', 'pick_main.o'),
    O('calc', 'weak.o'),
    '-o',
    O('calc', 'calc_weak'),
  ]);
  run('gcc', [
    ...linkCommon,
    O('calc', 'start.o'),
    O('calc', 'pick_main.o'),
    O('calc', 'weak.o'),
    O('calc', 'strong.o'),
    '-o',
    O('calc', 'calc_strong'),
  ]);
  run('gcc', [
    ...linkCommon,
    O('calc', 'start.o'),
    O('calc', 'main.o'),
    O('calc', 'add.o'),
    '-Wl,--whole-archive',
    '-Lpublic/samples/calc',
    '-lcalc',
    '-Wl,--no-whole-archive',
    '-o',
    O('calc', 'calc_whole'),
  ]);

  const scenarios = [
    errorScenario(
      'bad_order',
      '-lcalc 写在引用它的目标文件之前',
      '静态归档只按命令行顺序扫描一次：ld 看到 -lcalc 时还没有任何未定义的 calc_mul，因此不抽取 mul.o；随后 main.o 引用 calc_mul 便无人提供。',
      'gcc',
      [
        ...linkCommon,
        '-Lpublic/samples/calc',
        '-lcalc',
        O('calc', 'start.o'),
        O('calc', 'main.o'),
        O('calc', 'add.o'),
        '-o',
        O('calc', 'calc_badorder'),
      ],
    ),
    errorScenario(
      'duplicate_strong',
      '两个强符号 calc_pick 冲突',
      'strong.o 与 strong2.o 都定义了强符号 calc_pick；多个强定义是链接错误，不会像弱符号那样被静默覆盖。',
      'gcc',
      [
        ...linkCommon,
        O('calc', 'start.o'),
        O('calc', 'pick_main.o'),
        O('calc', 'strong.o'),
        O('calc', 'strong2.o'),
        '-o',
        O('calc', 'calc_duplicate'),
      ],
    ),
  ];

  const artifacts = [
    elfArtifact('calc/start.o', {
      kind: 'elf-object',
      description: '汇编入口 _start：调用 main 并把返回值作为 exit 系统调用参数',
      disassemble: true,
    }),
    elfArtifact('calc/main.o', {
      kind: 'elf-object',
      description:
        '主目标文件：.rela.text 含调用 calc_add/calc_mul 的 PLT32 与访问 names 的 PC32，.rela.data 含 3 个 R_X86_64_64 字符串指针重定位',
      disassemble: true,
    }),
    elfArtifact('calc/add.o', {
      kind: 'elf-object',
      description: '定义 calc_add，直接参与链接',
      disassemble: true,
    }),
    elfArtifact('calc/mul.o', {
      kind: 'elf-object',
      description: '定义 calc_mul，打包在 libcalc.a 中；因 main.o 引用而被抽取',
      disassemble: true,
    }),
    elfArtifact('calc/log.o', {
      kind: 'elf-object',
      description: '定义 calc_log_tag / calc_checksum，位于 libcalc.a 中但未被引用，不进入最终可执行文件',
      disassemble: true,
    }),
    elfArtifact('calc/pick_main.o', {
      kind: 'elf-object',
      description: '只引用 calc_pick 的最小 main：用于观察弱定义、强覆盖与重复强定义',
      disassemble: true,
    }),
    elfArtifact('calc/weak.o', {
      kind: 'elf-object',
      description: '以 __attribute__((weak)) 定义 calc_pick（返回 11）：符号绑定为 WEAK',
      disassemble: true,
    }),
    elfArtifact('calc/strong.o', {
      kind: 'elf-object',
      description: '以普通全局符号定义 calc_pick（返回 22）：强定义可覆盖弱定义',
      disassemble: true,
    }),
    elfArtifact('calc/strong2.o', {
      kind: 'elf-object',
      description: '第二个强定义 calc_pick（返回 33）：与 strong.o 同时链接触发 multiple definition',
      disassemble: true,
    }),
    archiveArtifact('calc/libcalc.a', {
      description: 'GNU ar 归档：只包含 mul.o 与 log.o；链接器按需抽取成员',
    }),
    elfArtifact('calc/calc', {
      kind: 'elf-executable',
      description:
        '静态、非 PIE、无 libc 的可执行文件；.data 的指针已被重定位改写、.bss 保留零填充；main 返回 126 作为退出码',
      disassemble: true,
      run: { expectExit: 126, expectStdout: '' },
    }),
    elfArtifact('calc/calc_weak', {
      kind: 'elf-executable',
      description: '只有弱定义 calc_pick 时链接成功：最终符号仍是 WEAK，运行返回 11',
      disassemble: true,
      run: { expectExit: 11, expectStdout: '' },
    }),
    elfArtifact('calc/calc_strong', {
      kind: 'elf-executable',
      description: '同时给出 weak.o 与 strong.o：强定义覆盖弱定义，最终符号为 GLOBAL，运行返回 22',
      disassemble: true,
      run: { expectExit: 22, expectStdout: '' },
    }),
    elfArtifact('calc/calc_whole', {
      kind: 'elf-executable',
      description: '用 -Wl,--whole-archive 强制抽取 libcalc.a 全部成员：log.o 的 calc_checksum / calc_log_tag 也进入可执行文件，退出码仍为 126',
      disassemble: true,
      run: { expectExit: 126, expectStdout: '' },
    }),
    textArtifact('calc/calc.map', { description: 'GNU ld 生成的链接 map：可查看归档成员抽取与符号归属' }),
  ];

  return {
    sources,
    artifacts,
    scenarios,
    notes: [
      '链接顺序为 start.o main.o add.o -lcalc：-lcalc 位于引用它的目标文件之后，因此 mul.o 被抽取。',
      'log.o 虽然位于 libcalc.a 中，但没有被引用的符号，因此不会进入 calc；--whole-archive 则强制抽取全部成员（calc_whole）。',
      'calc 的退出码 126 来自 main 的返回值：calc_add(40, 2) = 42，calc_mul(42, 3) = 126。',
      'scenarios.bad_order 与 scenarios.duplicate_strong 保存了真实 GNU ld 的失败诊断；calc_weak / calc_strong 验证弱符号与强覆盖规则。',
    ],
  };
}

function buildTiny() {
  const sources = prepareSample('tiny');
  const obj = O('tiny', 'tiny.o');

  run('gcc', ['-c', '-g', '-O0', '-fno-pie', '-fno-pic', REPRO_FLAG, S('tiny', 'tiny.S'), '-o', obj]);

  const common = ['-nostdlib', '-static', '-no-pie', '-Wl,-e,_start', '-Wl,--build-id=none', obj];
  run('gcc', [...common, '-o', O('tiny', 'tiny_default')]);
  run('gcc', [
    ...common,
    `-Wl,-T,${S('tiny', 'link_flat.ld')}`,
    '-o',
    O('tiny', 'tiny_flat'),
  ]);
  run('gcc', [
    ...common,
    `-Wl,-T,${S('tiny', 'link_lma.ld')}`,
    '-o',
    O('tiny', 'tiny_lma'),
  ]);
  const mergeResult = run('gcc', [
    ...common,
    `-Wl,-T,${S('tiny', 'link_merge.ld')}`,
    '-o',
    O('tiny', 'tiny_merge'),
  ]);
  const mergeWarnings = normalizeText(mergeResult.stderr)
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  if (mergeWarnings.length === 0) {
    throw new Error('tiny_merge: expected GNU ld RWX warning, got empty stderr');
  }

  const scenarios = [
    errorScenario(
      'overflow',
      'MEMORY 容量不足：.text 放不进 ROM',
      'link_overflow.ld 把 ROM 限制为 0x20 字节，但紧凑排列的 .text/.rodata/.data/.bss 共需 0x90 字节；GNU ld 报区域溢出 112 字节并且不产生输出文件。',
      'gcc',
      [
        ...common,
        `-Wl,-T,${S('tiny', 'link_overflow.ld')}`,
        '-o',
        O('tiny', 'tiny_overflow'),
      ],
    ),
  ];

  const artifacts = [
    elfArtifact('tiny/tiny.o', {
      kind: 'elf-object',
      description: '纯汇编目标文件：.text / .rodata / .data / .bss 与一个 PC 相对重定位',
      disassemble: true,
    }),
    elfArtifact('tiny/tiny_default', {
      kind: 'elf-executable',
      description: '使用 GNU ld 默认链接脚本布局的无 libc 静态 ELF：4 个 PT_LOAD（文件头 / .text / .rodata / .data+.bss）加 GNU_STACK，可直接运行',
      disassemble: true,
      run: { expectStdout: 'hello from tiny\n' },
    }),
    elfArtifact('tiny/tiny_flat', {
      kind: 'elf-executable',
      description: '使用 link_flat.ld：MEMORY + SECTIONS + PHDRS 控制 text/rodata/data 三个 PT_LOAD，可直接运行',
      disassemble: true,
      run: { expectStdout: 'hello from tiny\n' },
    }),
    elfArtifact('tiny/tiny_lma', {
      kind: 'elf-baremetal',
      description: '使用 link_lma.ld：.data 的 VMA 在 RAM 0x410000、LMA(AT>) 留在 ROM 0x401010；.bss 拥有独立 bss PHDR，用于观察 p_vaddr 与 p_paddr 分离，不在 Linux 上运行',
      disassemble: true,
    }),
    elfArtifact('tiny/tiny_merge', {
      kind: 'elf-executable',
      description:
        '使用 link_merge.ld：省略 MEMORY / PHDRS 且不按页对齐，GNU ld 把 .text/.rodata/.data/.bss 合并成单个 RWE 的 PT_LOAD 并警告 RWX；仍可运行',
      disassemble: true,
      linkWarnings: mergeWarnings,
      run: { expectStdout: 'hello from tiny\n' },
    }),
  ];

  return {
    sources,
    artifacts,
    scenarios,
    notes: [
      'tiny_flat、tiny_lma、tiny_merge 均由真实 GNU ld 2.42 链接；可对比 readelf -lW 的 Offset / VirtAddr / PhysAddr 与 Section to Segment mapping。',
      'tiny_merge 的 linkWarnings 保存了 ld 的真实警告：同一页里混合代码与可写数据会被合并成一个 RWX 段。',
      'scenarios.overflow 保存了 ROM 容量不足时的真实 ld 诊断（overflowed by 112 bytes）；失败链接不产生 artifacts/tiny_overflow 文件。',
      'tiny_lma 仅用于教学观察 VMA/LMA 分离，不是 Linux 可执行布局，因此 manifest 不包含其运行结果。',
      'tiny 使用 -Wl,--build-id=none，避免在最小的布局示例中引入额外 note。',
    ],
  };
}

function buildGreet() {
  const sources = prepareSample('greet');
  const lib = O('greet', 'libgreet.so.1');
  const common = ['-g', '-O0', REPRO_FLAG, '-Wl,--build-id=sha1'];
  const pie = ['-fPIE', '-pie'];
  const runpath = ['-Wl,-rpath,$ORIGIN'];
  const linked = ['-Lpublic/samples/greet', '-lgreet'];

  run('gcc', [
    '-g',
    '-O0',
    '-fPIC',
    '-shared',
    REPRO_FLAG,
    '-Wl,-soname,libgreet.so.1',
    `-Wl,--version-script=${S('greet', 'greet.map')}`,
    '-Wl,-z,relro,-z,now',
    '-Wl,--build-id=sha1',
    S('greet', 'libgreet.c'),
    '-o',
    lib,
  ]);

  // Development symlink used only while linking the consumers, then removed.
  const devLink = path.join(OUT_ROOT, 'greet', 'libgreet.so');
  symlinkSync('libgreet.so.1', devLink);
  noteCommand('ln -sf libgreet.so.1 public/samples/greet/libgreet.so');

  const variants = [
    ['greet', [...pie, '-Wl,-z,relro,-z,now']],
    ['greet_lazy', [...pie, '-Wl,-z,relro,-z,lazy']],
    ['greet_norelro', [...pie, '-Wl,-z,norelro,-z,lazy']],
    ['greet_nopie', ['-fno-pie', '-no-pie', '-Wl,-z,relro,-z,now']],
  ];

  for (const [name, modeFlags] of variants) {
    run('gcc', [
      ...common,
      ...modeFlags,
      ...runpath,
      S('greet', 'greet.c'),
      ...linked,
      '-o',
      O('greet', name),
    ]);
  }

  // RTPATH/RUNPATH contrast: --disable-new-dtags emits DT_RPATH, which is searched
  // before LD_LIBRARY_PATH; DT_RUNPATH is searched after it.
  run('gcc', [
    ...common,
    ...pie,
    '-Wl,-z,relro,-z,now',
    ...runpath,
    '-Wl,--disable-new-dtags',
    S('greet', 'greet.c'),
    ...linked,
    '-o',
    O('greet', 'greet_rpath'),
  ]);
  // RUNPATH points to a directory without the library: loader error unless
  // LD_LIBRARY_PATH or a system path supplies libgreet.so.1.
  run('gcc', [
    ...common,
    ...pie,
    '-Wl,-z,relro,-z,now',
    '-Wl,-rpath,$ORIGIN/nowhere',
    S('greet', 'greet.c'),
    ...linked,
    '-o',
    O('greet', 'greet_badrunpath'),
  ]);

  // A library without DT_SONAME: consumers record the link-time file name.
  run('gcc', [
    '-g',
    '-O0',
    '-fPIC',
    '-shared',
    REPRO_FLAG,
    `-Wl,--version-script=${S('greet', 'greet.map')}`,
    '-Wl,-z,relro,-z,lazy',
    '-Wl,--build-id=sha1',
    S('greet', 'libgreet_nosoname.c'),
    '-o',
    O('greet', 'libgreet_nosoname.so'),
  ]);
  run('gcc', [
    ...common,
    ...pie,
    '-Wl,-z,relro,-z,now',
    ...runpath,
    S('greet', 'greet.c'),
    '-Lpublic/samples/greet',
    '-l:libgreet_nosoname.so',
    '-o',
    O('greet', 'greet_nosoname'),
  ]);

  // LD_PRELOAD interposer with the same GREET_1.0 version node.
  run('gcc', [
    '-g',
    '-O0',
    '-fPIC',
    '-shared',
    REPRO_FLAG,
    '-Wl,-soname,libgreet_preload.so',
    `-Wl,--version-script=${S('greet', 'greet.map')}`,
    '-Wl,-z,relro,-z,now',
    '-Wl,--build-id=sha1',
    S('greet', 'libgreet_preload.c'),
    '-o',
    O('greet', 'libgreet_preload.so'),
  ]);

  // Alternative libraries that all call themselves libgreet.so.1 so that
  // LD_LIBRARY_PATH can select them instead of $ORIGIN/libgreet.so.1.
  mkdirSync(path.join(OUT_ROOT, 'greet', 'alt_good'), { recursive: true });
  mkdirSync(path.join(OUT_ROOT, 'greet', 'alt_badver'), { recursive: true });
  mkdirSync(path.join(OUT_ROOT, 'greet', 'alt_unversioned'), { recursive: true });
  run('gcc', [
    '-g',
    '-O0',
    '-fPIC',
    '-shared',
    REPRO_FLAG,
    '-Wl,-soname,libgreet.so.1',
    `-Wl,--version-script=${S('greet', 'greet.map')}`,
    '-Wl,-z,relro,-z,now',
    '-Wl,--build-id=sha1',
    S('greet', 'libgreet_alt_good.c'),
    '-o',
    O('greet', 'alt_good/libgreet.so.1'),
  ]);
  run('gcc', [
    '-g',
    '-O0',
    '-fPIC',
    '-shared',
    REPRO_FLAG,
    '-Wl,-soname,libgreet.so.1',
    `-Wl,--version-script=${S('greet', 'greet_v2.map')}`,
    '-Wl,-z,relro,-z,now',
    '-Wl,--build-id=sha1',
    S('greet', 'libgreet_alt_badver.c'),
    '-o',
    O('greet', 'alt_badver/libgreet.so.1'),
  ]);
  run('gcc', [
    '-g',
    '-O0',
    '-fPIC',
    '-shared',
    REPRO_FLAG,
    '-Wl,-soname,libgreet.so.1',
    '-Wl,-z,relro,-z,now',
    '-Wl,--build-id=sha1',
    S('greet', 'libgreet.c'),
    '-o',
    O('greet', 'alt_unversioned/libgreet.so.1'),
  ]);

  // dlopen / dlsym demo: libgreet.so.1 is not in DT_NEEDED, it is opened at runtime.
  run('gcc', [
    ...common,
    ...pie,
    '-Wl,-z,relro,-z,now',
    S('greet', 'greet_dlopen.c'),
    '-ldl',
    '-o',
    O('greet', 'greet_dlopen'),
  ]);

  // GNU IFUNC demo: the resolver runs at load time via R_X86_64_IRELATIVE.
  run('gcc', [
    ...common,
    ...pie,
    '-Wl,-z,relro,-z,now',
    S('greet', 'ifunc_demo.c'),
    '-o',
    O('greet', 'ifunc_demo'),
  ]);

  // Hardened variant for chapter 9: -O2 + FORTIFY + stack protector-all makes
  // the real binary reference __printf_chk and __stack_chk_fail (Ubuntu GCC
  // enables -fstack-protector-strong by default, so -fstack-protector-all is
  // needed for functions without local arrays).
  run('gcc', [
    '-g',
    '-O2',
    '-D_FORTIFY_SOURCE=2',
    '-fstack-protector-all',
    REPRO_FLAG,
    ...pie,
    '-Wl,-z,relro,-z,now',
    ...runpath,
    '-Wl,--build-id=sha1',
    S('greet', 'greet.c'),
    ...linked,
    '-o',
    O('greet', 'greet_hardened'),
  ]);

  if (!existsSync(devLink)) throw new Error('temporary libgreet.so symlink missing');
  unlinkSync(devLink);
  noteCommand('rm public/samples/greet/libgreet.so');

  const runSpec = { args: ['ELF'], expectStdout: 'Hello, ELF! (from libgreet.so.1)\ngreet_version=12\n' };
  const normalGreet = 'Hello, ELF! (from libgreet.so.1)\ngreet_version=12\n';
  const altGoodGreet = 'Hello, ELF! (from alt_good/libgreet.so.1)\ngreet_version=777\n';
  const preemptedGreet = 'Hello, ELF! (preempted by libgreet_preload.so)\ngreet_version=99\n';
  const nosonameGreet = 'Hello, ELF! (from libgreet_nosoname.so)\ngreet_version=12\n';
  const dlopenGreet = 'Hello, dlopen! (from libgreet.so.1)\ngreet_version=12 (via dlsym)\n';

  // Real LD_DEBUG=bindings excerpt (PID prefix stripped, repo path normalized).
  const debugRun = spawnSync('./greet_lazy', ['ELF'], {
    cwd: path.join(OUT_ROOT, 'greet'),
    env: { ...BUILD_ENV, LD_DEBUG: 'bindings' },
    encoding: 'utf8',
    maxBuffer: MAX_BUFFER,
  });
  if (debugRun.error) throw debugRun.error;
  if (debugRun.status !== 0 || debugRun.stdout !== normalGreet) {
    throw new Error(`LD_DEBUG=bindings run failed: exit ${debugRun.status}\n${debugRun.stderr}`);
  }
  const debugExcerpt = filterLdDebugBindings(debugRun.stderr);
  if (!debugExcerpt.includes('libgreet.so.1') || !debugExcerpt.includes("normal symbol `greet' [GREET_1.0]")) {
    throw new Error(`LD_DEBUG=bindings excerpt missing greet bindings:\n${debugExcerpt}`);
  }
  writeFileSync(path.join(OUT_ROOT, 'greet', 'ld_debug_bindings.txt'), debugExcerpt);
  noteCommand(
    'LD_DEBUG=bindings ./greet_lazy ELF 2> ld_debug_raw.log  # filter greet bindings → public/samples/greet/ld_debug_bindings.txt',
  );

  const ldPathLabels = {
    '': '未设置',
    '.': '.（$ORIGIN 目录）',
    alt_good: 'alt_good（同名替代库，GREET_1.0，版本 777）',
    alt_badver: 'alt_badver（同名库，仅提供 GREET_2.0）',
    alt_unversioned: 'alt_unversioned（同名库，无版本信息）',
  };
  const binaryLabels = {
    greet_lazy: 'greet_lazy（RUNPATH=$ORIGIN）',
    greet_rpath: 'greet_rpath（RPATH=$ORIGIN，--disable-new-dtags）',
    greet_badrunpath: 'greet_badrunpath（RUNPATH=$ORIGIN/nowhere）',
  };
  const experiments = [];

  // 4 × 2 matrix for RUNPATH/RPATH binaries, plus 2 × 2 for the broken RUNPATH binary.
  const matrixBinaries = [
    ['greet_lazy', ['', 'alt_good', 'alt_badver', 'alt_unversioned']],
    ['greet_rpath', ['', 'alt_good', 'alt_badver', 'alt_unversioned']],
    ['greet_badrunpath', ['', '.']],
  ];
  for (const [binary, ldPaths] of matrixBinaries) {
    for (const ldPath of ldPaths) {
      for (const preload of [false, true]) {
        const env = {};
        if (preload) env.LD_PRELOAD = './libgreet_preload.so';
        if (ldPath) env.LD_LIBRARY_PATH = ldPath;
        const id = `search_${binary}_${ldPath ? ldPath.replaceAll('.', 'dot') : 'default'}_${preload ? 'preload' : 'nopreload'}`;
        let expectExit = 0;
        if (binary === 'greet_badrunpath' && ldPath === '') expectExit = 127;
        if (binary === 'greet_lazy' && ldPath === 'alt_badver') expectExit = 1;
        const experiment = runExperiment({
          id,
          title: `${binaryLabels[binary]} · LD_LIBRARY_PATH ${ldPathLabels[ldPath]} · ${preload ? 'LD_PRELOAD=./libgreet_preload.so' : '无 LD_PRELOAD'}`,
          description:
            '真实执行记录：在同一目录下切换二进制、LD_LIBRARY_PATH 与 LD_PRELOAD，观察 ld.so 最终选择哪个库、是否报错。',
          kind: 'search',
          argv: ['./' + binary, 'ELF'],
          env,
          params: { binary, ldLibraryPath: ldPath, preload: preload ? '1' : '0' },
          expectExit,
        });
        // Sanity-check a few key outcomes against the expected loader behavior.
        if (binary === 'greet_lazy' && ldPath === 'alt_good' && !preload && experiment.stdout !== altGoodGreet) {
          throw new Error(`experiment ${id}: RUNPATH should lose to LD_LIBRARY_PATH`);
        }
        if (binary === 'greet_rpath' && ldPath === 'alt_good' && !preload && experiment.stdout !== normalGreet) {
          throw new Error(`experiment ${id}: RPATH should win over LD_LIBRARY_PATH`);
        }
        if (preload && expectExit === 0 && experiment.stdout !== preemptedGreet) {
          throw new Error(`experiment ${id}: expected preempted output, got:\n${experiment.stdout}`);
        }
        experiments.push(experiment);
      }
    }
  }

  experiments.push(
    runExperiment({
      id: 'nosoname_run',
      title: '无 SONAME 的库：DT_NEEDED 记录链接时的文件名 libgreet_nosoname.so',
      description:
        'libgreet_nosoname.so 没有 DT_SONAME；greet_nosoname 的 DT_NEEDED 因而是链接时传入的文件名 libgreet_nosoname.so，并在 $ORIGIN 中找到同名文件。',
      kind: 'soname',
      argv: ['./greet_nosoname', 'ELF'],
      params: { binary: 'greet_nosoname' },
      expectExit: 0,
    }),
    runExperiment({
      id: 'dlopen_ok',
      title: 'dlopen("./libgreet.so.1") + dlsym("greet") 成功',
      description:
        'greet_dlopen 的 DT_NEEDED 里没有 libgreet.so.1；它在运行时用 dlopen(RTLD_NOW|RTLD_LOCAL) 打开相邻库，再用 dlsym 取函数指针。',
      kind: 'dlopen',
      argv: ['./greet_dlopen', './libgreet.so.1'],
      params: { binary: 'greet_dlopen' },
      expectExit: 0,
    }),
    runExperiment({
      id: 'dlopen_missing',
      title: 'dlopen 不存在的路径：dlerror() 返回真实错误',
      description: 'dlopen 失败不终止进程，由程序读取 dlerror() 并返回 1；错误文本与本机 glibc ld.so 一致。',
      kind: 'dlopen',
      argv: ['./greet_dlopen', './nowhere/libgreet.so.1'],
      params: { binary: 'greet_dlopen' },
      expectExit: 1,
    }),
  );

  if (!experiments.some((item) => item.stderr.includes("version `GREET_1.0' not found"))) {
    throw new Error('search experiments did not record the expected version-not-found diagnostic');
  }

  const artifacts = [
    elfArtifact('greet/libgreet.so.1', {
      kind: 'elf-shared',
      description: '共享库：SONAME=libgreet.so.1，版本脚本导出 GREET_1.0 的 greet/greet_version',
      disassemble: true,
      extraReadelf: ['versionInfo'],
    }),
    elfArtifact('greet/greet', {
      kind: 'elf-executable',
      description: '默认 PIE + full RELRO/BIND_NOW（Ubuntu 24.04 GCC 默认）；DT_NEEDED=libgreet.so.1，RUNPATH=$ORIGIN',
      disassemble: true,
      extraReadelf: ['versionInfo'],
      run: runSpec,
    }),
    elfArtifact('greet/greet_lazy', {
      kind: 'elf-executable',
      description: 'PIE + 显式 -Wl,-z,relro,-z,lazy：partial RELRO，保留 .got.plt 可写以演示惰性绑定',
      disassemble: true,
      extraReadelf: ['versionInfo'],
      run: runSpec,
    }),
    elfArtifact('greet/greet_norelro', {
      kind: 'elf-executable',
      description: 'PIE + -Wl,-z,norelro,-z,lazy：无 GNU_RELRO、无 BIND_NOW 的对照版本',
      disassemble: true,
      run: runSpec,
    }),
    elfArtifact('greet/greet_nopie', {
      kind: 'elf-executable',
      description: '非 PIE（ET_EXEC）+ full RELRO，链接同一个 libgreet.so.1',
      disassemble: true,
      run: runSpec,
    }),
    elfArtifact('greet/greet_hardened', {
      kind: 'elf-executable',
      description:
        '硬化对照：-O2 -D_FORTIFY_SOURCE=2 -fstack-protector-all，真实引用 __stack_chk_fail 与 __printf_chk；其余仍是 PIE + full RELRO + CET',
      disassemble: true,
      run: runSpec,
    }),
    elfArtifact('greet/greet_rpath', {
      kind: 'elf-executable',
      description:
        '用 -Wl,--disable-new-dtags 生成的 DT_RPATH=$ORIGIN 版本：RPATH 在 LD_LIBRARY_PATH 之前搜索，因此不会被同名替代库抢占',
      run: runSpec,
    }),
    elfArtifact('greet/greet_badrunpath', {
      kind: 'elf-executable',
      description:
        'DT_RUNPATH=$ORIGIN/nowhere：相邻目录没有 libgreet.so.1，直接运行会得到真实 ld.so 报错；设置 LD_LIBRARY_PATH=. 后可运行',
    }),
    elfArtifact('greet/greet_nosoname', {
      kind: 'elf-executable',
      description:
        '用 -l:libgreet_nosoname.so 链接无 SONAME 的库：DT_NEEDED 记录链接时文件名 libgreet_nosoname.so，而不是 SONAME',
      run: { args: ['ELF'], expectStdout: nosonameGreet },
    }),
    elfArtifact('greet/libgreet_nosoname.so', {
      kind: 'elf-shared',
      description: '未设置 -Wl,-soname 的共享库：.dynamic 中没有 DT_SONAME，只有 DT_NEEDED=libc.so.6',
    }),
    elfArtifact('greet/libgreet_preload.so', {
      kind: 'elf-shared',
      description: 'LD_PRELOAD 抢占库：SONAME=libgreet_preload.so，同样用 greet.map 导出 GREET_1.0，但 greet_version 返回 99',
      extraReadelf: ['versionInfo'],
    }),
    elfArtifact('greet/alt_good/libgreet.so.1', {
      kind: 'elf-shared',
      description: '同名替代库（同 SONAME=libgreet.so.1、GREET_1.0）：输出 alt_good 标签、版本 777，用于观察 LD_LIBRARY_PATH 抢在 RUNPATH 之前',
      extraReadelf: ['versionInfo'],
    }),
    elfArtifact('greet/alt_badver/libgreet.so.1', {
      kind: 'elf-shared',
      description: '同名但版本不匹配的库：SONAME=libgreet.so.1，但版本脚本 greet_v2.map 只导出 GREET_2.0；greet_lazy 加载它时报 version `GREET_1.0\' not found',
      extraReadelf: ['versionInfo'],
    }),
    elfArtifact('greet/alt_unversioned/libgreet.so.1', {
      kind: 'elf-shared',
      description: '同名但不带版本信息的库（未使用版本脚本）：加载时 ld.so 给出 no version information available 警告后仍可运行',
    }),
    elfArtifact('greet/greet_dlopen', {
      kind: 'elf-executable',
      description: 'dlopen/dlsym 示例：DT_NEEDED 只有 libc.so.6；运行时 dlopen("./libgreet.so.1") 并 dlsym("greet")',
      run: { args: [], expectStdout: dlopenGreet },
    }),
    elfArtifact('greet/ifunc_demo', {
      kind: 'elf-executable',
      description: 'GNU IFUNC 示例：current_version 是 STT_GNU_IFUNC，装载时解析器执行并通过 R_X86_64_IRELATIVE 写入已解析地址',
      run: { args: [], expectStdout: 'ifunc_version=42\n' },
    }),
    textArtifact('greet/ld_debug_bindings.txt', {
      description:
        '真实 LD_DEBUG=bindings ./greet_lazy ELF 输出的节选（去掉 PID 前缀、仓库路径规范化为 <repo>），用于对照惰性绑定与装载时绑定',
    }),
  ];

  return {
    sources,
    artifacts,
    experiments,
    notes: [
      'libgreet.so.1 在链接时通过 -Wl,-soname,libgreet.so.1 写入 DT_SONAME；greet 系列记录 DT_NEEDED=libgreet.so.1。',
      'libgreet.so 开发符号链接只在链接时临时存在，构建后删除；运行时通过 DT_RUNPATH=$ORIGIN 找到相邻的 libgreet.so.1。',
      'Ubuntu 24.04 的 GCC 默认生成 PIE + BIND_NOW/full RELRO；lazy 变体必须显式覆盖为 -Wl,-z,lazy。',
      'greet.map 是符号版本脚本（GREET_1.0），不是链接控制脚本，不改变段布局。',
      '实验矩阵真实执行 greet_lazy（RUNPATH）、greet_rpath（RPATH）与 greet_badrunpath（错误 RUNPATH），切换 LD_LIBRARY_PATH 与 LD_PRELOAD 并记录退出码、stdout、stderr；所有库名与路径都相对 public/samples/greet。',
      'alt_badver/libgreet.so.1 只导出 GREET_2.0；greet_lazy 需要 GREET_1.0，因此读取该库版本定义时立刻失败（exit 1），不会进入 main。',
      'greet_dlopen 的 dlopen/dlsym 指针值每次运行都不同，manifest 只记录真实输出，不记录地址。',
      'greet_hardened 在 greet 的基础上追加 -O2 -D_FORTIFY_SOURCE=2 -fstack-protector-all：真实符号表出现 __stack_chk_fail@GLIBC_2.4 与 __printf_chk@GLIBC_2.3.4（由 -O2 触发 FORTIFY 重定向）；它是第 9 章加固启发式的正例，其余 greet 变体是 -O0 构建。',
    ],
  };
}

function buildRuntime() {
  const sources = prepareSample('runtime');
  const src = S('runtime', 'runtime.c');
  const runtimeStdout =
    '[ctor] before main\n' +
    '[main] tls_counter=0x1234 tls_zero=0\n' +
    '[main] updated tls_counter=0x1235 tls_zero=7\n' +
    '[atexit] handler\n' +
    '[dtor] after main\n';
  const orderStdout =
    '[ctor 101] first priority\n' +
    '[ctor 102] second priority\n' +
    '[ctor default] after priority ctors\n' +
    '[main] registered two atexit handlers\n' +
    '[atexit 2] second registered\n' +
    '[atexit 1] first registered\n' +
    '[dtor default] before priority dtors\n' +
    '[dtor 102] second priority\n' +
    '[dtor 101] first priority\n';
  const tlsStdout =
    '[tls] before tls_counter=0x1234 tls_zero=0 tls_read=4660\n' +
    '[tls] after  tls_counter=0x1235 tls_zero=7 tls_read=4668\n';

  run('gcc', [
    '-g',
    '-O0',
    '-ftls-model=initial-exec',
    REPRO_FLAG,
    '-Wl,--build-id=sha1',
    src,
    '-o',
    O('runtime', 'runtime'),
  ]);

  // Multiple constructors / destructors with priorities and two atexit handlers.
  run('gcc', [
    '-g',
    '-O0',
    '-ftls-model=initial-exec',
    REPRO_FLAG,
    '-Wl,--build-id=sha1',
    S('runtime', 'runtime_order.c'),
    '-o',
    O('runtime', 'runtime_order'),
  ]);

  // Strip lab (chapter 9): real stripped / separate debug / .gnu_debuglink variants
  // derived from the same runtime binary.  strip + objcopy are deterministic here.
  run('cp', [O('runtime', 'runtime'), O('runtime', 'runtime_stripped')]);
  run('strip', ['--strip-all', O('runtime', 'runtime_stripped')]);
  run('objcopy', ['--only-keep-debug', O('runtime', 'runtime'), O('runtime', 'runtime.debug')]);
  run('cp', [O('runtime', 'runtime'), O('runtime', 'runtime_debuglink')]);
  run('strip', ['--strip-debug', O('runtime', 'runtime_debuglink')]);
  run('objcopy', [
    `--add-gnu-debuglink=${O('runtime', 'runtime.debug')}`,
    O('runtime', 'runtime_debuglink'),
  ]);

  // Global-dynamic TLS: a real shared library whose functions call
  // __tls_get_addr@plt, plus a consumer executable.  A temporary libtls.so
  // development symlink exists only while linking runtime_tls.
  run('gcc', [
    '-g',
    '-O0',
    '-fPIC',
    '-ftls-model=global-dynamic',
    '-shared',
    REPRO_FLAG,
    '-Wl,-soname,libtls.so.1',
    '-Wl,-z,relro,-z,now',
    '-Wl,--build-id=sha1',
    S('runtime', 'libtls.c'),
    '-o',
    O('runtime', 'libtls.so.1'),
  ]);
  const tlsDevLink = path.join(OUT_ROOT, 'runtime', 'libtls.so');
  symlinkSync('libtls.so.1', tlsDevLink);
  noteCommand('ln -sf libtls.so.1 public/samples/runtime/libtls.so');
  run('gcc', [
    '-g',
    '-O0',
    '-fPIC',
    '-ftls-model=global-dynamic',
    REPRO_FLAG,
    '-Wl,--build-id=sha1',
    '-Wl,-z,relro,-z,now',
    '-Wl,-rpath,$ORIGIN',
    S('runtime', 'runtime_tls.c'),
    '-Lpublic/samples/runtime',
    '-ltls',
    '-o',
    O('runtime', 'runtime_tls'),
  ]);
  if (!existsSync(tlsDevLink)) throw new Error('temporary libtls.so symlink missing');
  unlinkSync(tlsDevLink);
  noteCommand('rm public/samples/runtime/libtls.so');

  const artifacts = [
    elfArtifact('runtime/runtime', {
      kind: 'elf-executable',
      description: '含 constructor / destructor / atexit / __thread 变量的 PIE 可执行文件（TLS 模型 initial-exec）',
      disassemble: true,
      run: { expectStdout: runtimeStdout },
    }),
    elfArtifact('runtime/runtime_order', {
      kind: 'elf-executable',
      description:
        '多构造函数/析构函数：constructor(101/102/default)、destructor(101/102/default) 与两个 atexit 处理器；.init_array/.fini_array 顺序与真实运行输出一致',
      disassemble: true,
      run: { expectStdout: orderStdout },
    }),
    elfArtifact('runtime/libtls.so.1', {
      kind: 'elf-shared',
      description:
        'global-dynamic TLS 共享库（SONAME=libtls.so.1）：tls_read/tls_bump 通过 __tls_get_addr@plt 与 R_X86_64_DTPMOD64/DTPOFF64 访问 __thread 变量',
      disassemble: true,
    }),
    elfArtifact('runtime/runtime_tls', {
      kind: 'elf-executable',
      description:
        'global-dynamic TLS 消费者：DT_NEEDED=libtls.so.1、RUNPATH=$ORIGIN；直接读取 extern __thread 变量（R_X86_64_TPOFF64 GOT 槽）并调用 libtls 的 tls_read/tls_bump',
      disassemble: true,
      run: { expectStdout: tlsStdout },
    }),
    elfArtifact('runtime/runtime_stripped', {
      kind: 'elf-executable',
      description:
        'strip --strip-all 后的 runtime：.symtab 与全部 .debug_* 被移除，.dynsym 保留，运行输出不变',
      run: { expectStdout: runtimeStdout },
    }),
    elfArtifact('runtime/runtime_debuglink', {
      kind: 'elf-executable',
      description:
        'strip --strip-debug + objcopy --add-gnu-debuglink=runtime.debug：.debug_* 外置到 runtime.debug，保留 .symtab 与 .gnu_debuglink（文件名 + 4 字节 CRC32），运行输出不变',
      run: { expectStdout: runtimeStdout },
    }),
    elfArtifact('runtime/runtime.debug', {
      kind: 'elf-debug',
      description:
        'objcopy --only-keep-debug 生成的独立调试信息 ELF：.debug_* 与 .symtab 保留，装入节变为 NOBITS；由 runtime_debuglink 的 .gnu_debuglink 按文件名 + CRC32 定位',
    }),
  ];

  return {
    sources,
    artifacts,
    notes: [
      'runtime 的构造函数、析构函数与 atexit 执行顺序由真实运行记录在 run.stdout 中；tls_counter 位于 .tdata（初值 0x1234），tls_zero 位于 .tbss，两者由 PT_TLS（filesz 4 / memsz 8）描述。',
      'runtime_order 的真实运行顺序：.init_array 正序（ctor 101 → 102 → default，frame_dummy 在中间运行但无输出）→ main → atexit 逆序（2 → 1）→ .fini_array 逆序（dtor default → 102 → 101）。',
      'runtime_tls 与 libtls.so.1 都带 -ftls-model=global-dynamic：libtls.so.1 的函数真实调用 __tls_get_addr@plt，GOT 槽由 R_X86_64_DTPMOD64/DTPOFF64 重定位；runtime 的 main 则用固定 %fs 偏移直接访问 initial-exec TLS。',
      'runtime_debuglink 的 .gnu_debuglink 由 objcopy 写入 basename（runtime.debug）+ 补齐到 4 字节的 0 + 小端 CRC32；CRC 对应 runtime.debug 文件内容。',
      'runtime.debug 由 objcopy --only-keep-debug 生成：readelf -lW / -sW 会在 stderr 提示无法找到 program interpreter 名称（.interp 已变为 NOBITS），stdout 与退出码仍正常；manifest 只采集 stdout。',
    ],
  };
}

const SAMPLE_BUILDERS = [
  {
    id: 'hello',
    title: 'Hello, ELF!',
    chapters: ['00', '01', '02', '06', '09'],
    summary: '最小 C 程序：PIE / no-PIE 可执行文件与 ET_REL 目标文件，用于观察 ELF 头、节、符号与装载入口。',
    build: buildHello,
  },
  {
    id: 'pipeline',
    title: '从 C 到机器码',
    chapters: ['03'],
    summary: '同一份源码的预处理输出、Intel 语法汇编与 -O0 / -O2 目标文件。',
    build: buildPipeline,
  },
  {
    id: 'calc',
    title: '静态链接的拼图',
    chapters: ['04'],
    summary: '多目标文件 + libcalc.a 归档，真实静态链接出无 libc 的可执行文件并记录 map 文件；附弱/强符号、--whole-archive 与两种真实 ld 链接失败情景。',
    build: buildCalc,
  },
  {
    id: 'tiny',
    title: 'tiny 与链接控制脚本',
    chapters: ['05', '06', '09'],
    summary: '极小的无 libc 静态 ELF：默认脚本、link_flat.ld（MEMORY/SECTIONS/PHDRS）、LMA/VMA 分离的 link_lma.ld、RWX 合并的 link_merge.ld 与区域溢出的 link_overflow.ld。',
    build: buildTiny,
  },
  {
    id: 'greet',
    title: 'greet 与 SONAME 链',
    chapters: ['02', '06', '07', '09'],
    summary: '带 SONAME 与符号版本的共享库，以及 PIE/no-PIE/lazy/NOW/no-RELRO/硬化等真实消费者变体；第 7 章动态链接实验与第 9 章加固证据链的主要来源。',
    build: buildGreet,
  },
  {
    id: 'runtime',
    title: '运行时接力',
    chapters: ['08', '09'],
    summary: '构造函数/析构函数/atexit 顺序、initial-exec 与 global-dynamic TLS（.tdata/.tbss、PT_TLS），以及 strip / .gnu_debuglink 独立调试信息真实变体。',
    build: buildRuntime,
  },
];

/* ------------------------------------------------------------------ */
/* Main                                                               */
/* ------------------------------------------------------------------ */

function main() {
  if (!existsSync('/usr/bin/readelf') || !existsSync('/usr/bin/gcc')) {
    throw new Error('build.mjs must run inside the Ubuntu 24.04 samples container (bash tools/samples/build.sh)');
  }

  const only = new Set(process.argv.slice(2).filter((arg) => !arg.startsWith('-')));
  rmSync(OUT_ROOT, { recursive: true, force: true });
  mkdirSync(OUT_ROOT, { recursive: true });

  console.log('[samples] cleaning public/samples');
  const samples = [];

  for (const def of SAMPLE_BUILDERS) {
    if (only.size > 0 && !only.has(def.id)) continue;
    console.log(`\n[samples] building ${def.id}`);
    const built = def.build();
    samples.push({
      id: def.id,
      title: def.title,
      chapters: def.chapters,
      summary: def.summary,
      sources: built.sources,
      build: { commands: currentCommands },
      artifacts: built.artifacts,
      ...(built.scenarios && built.scenarios.length > 0 ? { scenarios: built.scenarios } : {}),
      ...(built.experiments && built.experiments.length > 0 ? { experiments: built.experiments } : {}),
      notes: built.notes,
    });
  }

  if (only.size > 0) {
    throw new Error('partial builds are not supported for manifest generation; run without sample ids');
  }

  const manifest = {
    schemaVersion: 1,
    project: 'elf-anim',
    phase: 'M4',
    baseline: collectBaseline(),
    samples,
  };

  writeFileSync(path.join(OUT_ROOT, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);

  const artifactCount = samples.reduce((sum, sample) => sum + sample.artifacts.length, 0);
  const elfCount = samples.reduce(
    (sum, sample) => sum + sample.artifacts.filter((a) => a.facts).length,
    0,
  );
  console.log(`\n[samples] wrote manifest.json: ${samples.length} samples, ${artifactCount} artifacts, ${elfCount} ELF files`);
  console.log(`[samples] base image: ${BASE_IMAGE}`);
  console.log(`[samples] SOURCE_DATE_EPOCH=${SOURCE_DATE_EPOCH}`);
}

try {
  main();
} catch (error) {
  console.error(`\n[samples] BUILD FAILED\n${error instanceof Error ? error.stack : error}`);
  process.exitCode = 1;
}
