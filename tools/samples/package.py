#!/usr/bin/env python3
"""Build the deterministic downloadable sample package.

The package root is ``elf-anim-samples/`` and mirrors ``public/samples/``:
sources live under ``src/<family>/`` and real artifacts under ``<family>/``.
Run from the repository root (or via ``npm run samples:package``).
"""

from __future__ import annotations

import hashlib
import json
import time
import zipfile
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
SAMPLES_ROOT = REPO_ROOT / "public" / "samples"
OUTPUT = REPO_ROOT / "public" / "downloads" / "elf-anim-samples.zip"
PACKAGE_ROOT = "elf-anim-samples"
MANIFEST = SAMPLES_ROOT / "manifest.json"


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def build_readme(manifest: dict) -> str:
    samples = manifest["samples"]
    source_count = sum(len(sample["sources"]) for sample in samples)
    artifact_count = sum(len(sample["artifacts"]) for sample in samples)
    elf_count = sum(
        1
        for sample in samples
        for artifact in sample["artifacts"]
        if str(artifact.get("kind", "")).startswith("elf-")
    )
    lines: list[str] = [
        "# ELF 漫游指南 · 示例工程包（elf-anim-samples）",
        "",
        "本包是「ELF 漫游指南」v1.0 的离线示例工程，目录与站点 `/samples/` 同构，",
        "`manifest.json` 中的相对路径都可以直接从本包根目录解析。",
        "",
        "## 固定目录",
        "",
        "```text",
        f"{PACKAGE_ROOT}/",
        "├─ README.md                        本说明",
        "├─ manifest.json                    真实构建与 readelf / 运行记录清单",
        "├─ src/                             源文件与脚本（网站显示的源码路径基准）",
        "│  ├─ hello/hello.c                 第 1、2、10 章 · Hello 的一生",
        "│  ├─ pipeline/pipeline.c           第 3 章 · 编译流水线（独立样本）",
        "│  ├─ calc/                         第 4 章 · 静态链接与归档",
        "│  ├─ tiny/                         第 4、5、6 章 · 链接脚本",
        "│  ├─ greet/                        第 7 章 · 动态链接 / SONAME / 版本",
        "│  └─ runtime/                      第 8、9 章 · 运行时 / TLS / 安全 / 调试",
        "├─ hello/                           hello 家族真实产物（如 hello/hello_pie）",
        "├─ pipeline/                        pipeline 家族真实产物（.i / .s / .o）",
        "├─ calc/                            calc 家族真实产物（.o / .a / 可执行文件 / map）",
        "├─ tiny/                            tiny 家族真实产物与链接脚本产物",
        "├─ greet/                           greet 家族真实产物、替代库与版本脚本输出",
        "└─ runtime/                         runtime 家族真实产物与 strip / debug 变体",
        "```",
        "",
        "站内描述使用的路径均相对这个根目录：源码是 `src/<family>/<file>`，",
        "产物是 `<family>/<file>`；第 3 章流水线使用独立的 `src/pipeline/pipeline.c`，",
        "第 10 章“Hello 的一生”主源码是 `src/hello/hello.c`，不要混用。",
        "",
        "## 全部源文件",
        "",
    ]
    for sample in samples:
        source_paths = [source["path"] for source in sample["sources"]]
        lines.append(f"- `{sample['id']}/` · {sample['title']}（{len(source_paths)} 个文件）")
        for source_path in source_paths:
            lines.append(f"  - `{source_path}`")
    lines.extend(
        [
            "",
            "## 清单与实物",
            "",
            f"- 示例家族：{len(samples)} 个；源文件：{source_count} 个；产物：{artifact_count} 个（其中 ELF {elf_count} 个）。",
            "- 构建基线："
            f"{manifest['baseline']['distro']}；{manifest['baseline']['tools']['gcc']}；"
            f"{manifest['baseline']['tools']['ld']}；glibc {manifest['baseline']['tools']['glibc']}。",
            "- `manifest.json` 的 `sources[].path` 形如 `src/hello/hello.c`，`artifacts[].path` 形如 `hello/hello_pie`，均相对本包根目录。",
            "- 原始构建在固定 Ubuntu 24.04 容器中完成；`manifest.json` 的 `build.commands` 保留了仓库路径前缀 `public/samples/`，",
            "  在本包中复现时把命令里的 `public/samples/` 替换为本包根目录（或先 `cd` 到包根目录并去掉前缀），并保留相同的 `-ffile-prefix-map` 等可复现参数。",
            "- 所有 ELF 产物都是真实构建与运行记录的一部分；请只在可信环境执行二进制，不要运行来源不明的 ELF。",
            "",
            "## 与章节的对应",
            "",
            "- 第 1、2、10 章：`src/hello/hello.c` → `hello/hello.o` / `hello/hello_pie` / `hello/hello_nopie`",
            "- 第 3 章：`src/pipeline/pipeline.c` → `pipeline/pipeline.i` / `pipeline/pipeline_O0.s` / `pipeline/pipeline_O0.o` / `pipeline/pipeline_O2.s` / `pipeline/pipeline_O2.o`",
            "- 第 4 章：`src/calc/*.c` + `src/calc/start.S` → `calc/*.o` / `calc/libcalc.a` / `calc/calc*`",
            "- 第 5、6 章：`src/tiny/tiny.S` + `src/tiny/link_*.ld` → `tiny/tiny_*`",
            "- 第 7 章：`src/greet/*.c` + `*.map` → `greet/*`",
            "- 第 8、9 章：`src/runtime/*.c` → `runtime/*`",
            "",
        ]
    )
    return "\n".join(lines)


def main() -> None:
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    readme = build_readme(manifest).encode("utf-8")

    entries: list[tuple[str, bytes]] = [(f"{PACKAGE_ROOT}/README.md", readme)]
    for path in sorted(SAMPLES_ROOT.rglob("*")):
        if not path.is_file():
            continue
        relative = path.relative_to(SAMPLES_ROOT).as_posix()
        entries.append((f"{PACKAGE_ROOT}/{relative}", path.read_bytes()))
    entries.sort(key=lambda item: item[0])

    epoch = int(manifest["baseline"]["sourceDateEpoch"])
    date_time = time.gmtime(epoch)[:6]
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(OUTPUT, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for arcname, data in entries:
            info = zipfile.ZipInfo(arcname, date_time=date_time)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.create_system = 3
            info.external_attr = 0o644 << 16
            archive.writestr(info, data, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)

    data = OUTPUT.read_bytes()
    summary = {
        "path": OUTPUT.relative_to(REPO_ROOT).as_posix(),
        "bytes": len(data),
        "sha256": sha256_bytes(data),
        "entries": len(entries),
        "root": f"{PACKAGE_ROOT}/",
    }
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
