"""从仓库根执行离线接手检查。功能测试见 AGENTS.md。"""
from pathlib import Path
import re
import sys


ROOT = Path(__file__).resolve().parents[1]
HANDOFF = 'docs/HANDOFF.md'
ENTRY = 'main.ts'
EXPECTED = ("Google Drive", "仓库对照", "B 列", "SHA-256", "复测", "交接")


def check(root):
    errors = []
    for name in ("README.md", "AGENTS.md", ".gitignore", HANDOFF, ".github/workflows/agent-check.yml"):
        path = root / name
        if path.is_symlink() or not path.is_file() or not path.read_bytes().strip():
            errors.append(f"缺少有效文件 {name}")
    if ENTRY and not (root / ENTRY).exists():
        errors.append(f"项目入口失效 {ENTRY}")
    agents = root / "AGENTS.md"
    if not agents.is_symlink() and agents.is_file():
        text = agents.read_text(encoding="utf-8-sig")
        sections = re.findall(r"^## 项目附件与交付[ \t]*\r?\n(.*?)(?=^#{1,2} |\Z)", text, re.M | re.S)
        if len(sections) != 1:
            errors.append("需要唯一的项目附件与交付章节")
        elif missing := [term for term in EXPECTED if term not in sections[0]]:
            errors.append("交付说明缺少 " + ", ".join(missing))
        if "python3 -B tools/check.py" not in text:
            errors.append("缺少自测命令")
    for skill in (root / ".agents/skills").glob("*/SKILL.md"):
        if skill.is_symlink() or not skill.resolve().is_relative_to(root):
            errors.append(f"技能入口越界 {skill.name}")
        elif not skill.read_bytes().strip():
            errors.append(f"技能为空 {skill.parent.name}")
    return errors


if __name__ == "__main__":
    problems = check(ROOT)
    if problems:
        print("\n".join(problems), file=sys.stderr)
        sys.exit(1)
    print("仓库入口、交接和附件规则检查通过")
