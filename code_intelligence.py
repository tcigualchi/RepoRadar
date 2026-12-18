"""Deterministic repository signals that anchor the AI review in evidence."""
from __future__ import annotations

import re
from collections import Counter


RULES = [
    ("PY-EVAL", "Python", re.compile(r"\b(eval|exec)\s*\("), "Dynamic code execution; verify that input cannot be controlled by an untrusted user.", "high"),
    ("PY-SHELL", "Python", re.compile(r"subprocess\.(run|Popen|call|check_output)\s*\([^\n]*shell\s*=\s*True"), "Shell execution is enabled; verify that command arguments are not built from untrusted input.", "high"),
    ("PY-PICKLE", "Python", re.compile(r"\bpickle\.(load|loads)\s*\("), "Deserializing pickle data can execute code; only load data from a trusted source.", "high"),
    ("PY-YAML", "Python", re.compile(r"\byaml\.load\s*\("), "Review YAML loader configuration; use a safe loader for untrusted documents.", "medium"),
    ("JS-EVAL", "JavaScript", re.compile(r"\beval\s*\("), "Dynamic code execution; verify that input cannot be controlled by an untrusted user.", "high"),
    ("JS-HTML", "JavaScript", re.compile(r"\.innerHTML\s*="), "HTML is assigned directly; verify that the value is escaped or sanitized.", "medium"),
    ("JS-URL", "JavaScript", re.compile(r"(?:href|src)\s*=\s*[{`][^\n]*(?:user|input|query|search)", re.I), "A URL may include user-controlled data; validate allowed schemes and destinations.", "medium"),
    ("CFG-SECRET", "Configuration", re.compile(r"(?i)\b(api[_-]?key|client[_-]?secret|password|access[_-]?token)\b\s*[:=]\s*['\"][A-Za-z0-9_./+=-]{12,}['\"]"), "A credential-shaped literal is present; confirm it is a placeholder and rotate it if real.", "high"),
]

EXTENSIONS = {
    ".py": "Python", ".pyi": "Python", ".js": "JavaScript", ".jsx": "JavaScript", ".mjs": "JavaScript",
    ".cjs": "JavaScript", ".ts": "TypeScript", ".tsx": "TypeScript", ".java": "Java", ".kt": "Kotlin",
    ".go": "Go", ".rs": "Rust", ".rb": "Ruby", ".php": "PHP", ".cs": "C#", ".swift": "Swift",
    ".vue": "Vue", ".svelte": "Svelte", ".html": "HTML", ".css": "CSS", ".sql": "SQL",
}
MANIFESTS = {
    "package.json": "Node.js", "pyproject.toml": "Python", "requirements.txt": "Python", "Pipfile": "Python",
    "Cargo.toml": "Rust", "go.mod": "Go", "pom.xml": "Java / Maven", "build.gradle": "Java / Gradle",
    "Gemfile": "Ruby", "composer.json": "PHP", "*.csproj": ".NET",
}


def inspect_line(path: str, line: str, line_number: int) -> list[dict]:
    suffix = path.rsplit(".", 1)[-1].lower() if "." in path.rsplit("/", 1)[-1] else ""
    language = EXTENSIONS.get("." + suffix, "")
    findings = []
    for rule_id, applies_to, pattern, advice, severity in RULES:
        compatible_languages = {language, "Configuration"}
        if applies_to == "JavaScript":
            compatible_languages.update({"TypeScript", "Vue", "Svelte"})
        if applies_to not in compatible_languages:
            continue
        if pattern.search(line):
            findings.append({"id": rule_id, "severity": severity, "path": path, "line": line_number,
                             "evidence": line.strip()[:240], "reason": advice,
                             "confidence": "review required; pattern match is not proof of a vulnerability"})
    return findings


def code_example_score(path: str, line: str) -> int:
    """Score a single source line for bounded, non-secret similarity queries."""
    suffix = path.rsplit(".", 1)[-1].lower() if "." in path.rsplit("/", 1)[-1] else ""
    if EXTENSIONS.get("." + suffix) not in {"Python", "JavaScript", "TypeScript", "Go", "Rust", "Java", "Ruby", "PHP", "C#", "Kotlin", "Vue", "Svelte", "HTML"}:
        return 0
    text = line.strip()
    if not 55 <= len(text) <= 180 or text.startswith(("#", "//", "*", "/*", "* ")):
        return 0
    if re.search(r"(?i)(password|secret|token|api[_-]?key)\s*[:=]", text):
        return 0
    words = re.findall(r"[A-Za-z_$][A-Za-z0-9_$]{2,}", text)
    if len(set(words)) < 5:
        return 0
    score = min(len(text), 140)
    if re.search(r"=>|\breturn\b|\bawait\b|\.(?:map|filter|reduce)\s*\(|\bif\s*\(|\bwith\s*\(|\bselect\s*\(", text):
        score += 35
    if re.search(r"\b(def|function|class)\s+\w+", text):
        score += 15
    return score


def summarize(inventory: list[dict], findings: list[dict]) -> dict:
    paths = [row["path"] for row in inventory]
    ext_counts = Counter((p.rsplit(".", 1)[-1].lower() if "." in p.rsplit("/", 1)[-1] else "(no extension)") for p in paths)
    language_counts = Counter(EXTENSIONS.get("." + ext, "Other") for ext, count in ext_counts.items() for _ in range(count))
    manifests = []
    for p in paths:
        name = p.rsplit("/", 1)[-1]
        if name in MANIFESTS or name.endswith(".csproj"):
            manifests.append({"path": p, "ecosystem": MANIFESTS.get(name, ".NET")})
    tests = [p for p in paths if re.search(r"(^|/)(tests?|specs?)(/|$)|(^|/)[^/]*(test|spec)[^/]*$", p, re.I)]
    docs = [p for p in paths if re.search(r"(^|/)(readme| contributing|docs?/|documentation)|\.md$", p, re.I)]
    ci = [p for p in paths if p.startswith(".github/workflows/") or p.startswith(".gitlab-ci") or p.startswith(".circleci/") or p in {"Jenkinsfile", "azure-pipelines.yml"}]
    top_dirs = sorted({p.split("/", 1)[0] for p in paths if "/" in p and not p.startswith(".")})[:18]
    return {
        "files_counted": len(paths), "languages_by_file_count": dict(language_counts.most_common(8)),
        "key_manifests": manifests[:20], "test_paths_count": len(tests), "test_path_examples": tests[:12],
        "documentation_paths_count": len(docs), "ci_workflow_paths": ci[:20], "top_level_areas": top_dirs,
        "rule_matches_count": len(findings), "rule_matches_by_severity": dict(Counter(f["severity"] for f in findings)),
    }
