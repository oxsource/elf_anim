import { SectionHeading } from '../../components/Feedback';

const CARDS = [
  {
    id: 'readelf',
    title: 'readelf / objdump / nm：静态读取',
    tone: 'border-rodata/30 bg-rodata/5',
    titleTone: 'text-rodata',
    body:
      'readelf -h/-l/-S/-s/-r/-d/-n/-V 与 objdump -d、nm 都只读取文件结构，不把目标程序当作进程运行；本章的每一列证据都来自这些输出。注意：解析超大或刻意畸形的文件仍可能消耗内存/时间，分析不可信样本时建议放在隔离环境并限制文件大小。',
  },
  {
    id: 'ldd',
    title: 'ldd：在 glibc 上并不是纯只读',
    tone: 'border-data/30 bg-data/5',
    titleTone: 'text-data',
    body:
      'glibc 的 ldd 通常是启动动态加载器并设置 LD_TRACE_LOADED_OBJECTS=1 来打印依赖；对某些旧式或非 glibc 二进制，它可能执行目标程序本身。因此不要对不可信 ELF 直接运行 ldd；改用 readelf -d 查看 NEEDED / RPATH / RUNPATH，或用 objdump -p。若必须确认运行时依赖，也应在隔离环境里执行。',
  },
  {
    id: 'untrusted',
    title: '分析不可信 ELF 的工作流',
    tone: 'border-code/30 bg-code/5',
    titleTone: 'text-code',
    body:
      '先看文件类型与 ELF 头（readelf -h / 本项目的解析器），再看程序头与 RELRO/NX/PIE 字段，最后才决定是否运行。本站的 strip 实验室只在固定 Ubuntu 24.04 容器里运行本仓库自己编译的样本；浏览器端不执行任何机器码。上传/分享 ELF 前可先 strip 掉符号与调试信息，但保留 .dynsym 与 .gnu_debuglink 指向的独立调试文件。',
  },
];

export function SafetyCards() {
  return (
    <section className="panel overflow-hidden p-5 sm:p-6" data-testid="security-cards" aria-label="工具安全提醒">
      <SectionHeading
        eyebrow="Tool safety"
        title="工具安全提醒：读 ELF 之前，先确认工具会不会运行它"
        description="加固徽章与家族图鉴都依赖静态读取；下面三张卡片说明常用工具的行为边界与不可信样本的处理顺序。"
      />
      <div className="mt-4 grid gap-3 lg:grid-cols-3">
        {CARDS.map((card) => (
          <div key={card.id} data-testid={`safety-${card.id}`} className={`rounded-2xl border p-4 ${card.tone}`}>
            <p className={`font-mono text-[12px] font-semibold ${card.titleTone}`}>{card.title}</p>
            <p className="mt-2 text-[12px] leading-6 text-paper/85">{card.body}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
