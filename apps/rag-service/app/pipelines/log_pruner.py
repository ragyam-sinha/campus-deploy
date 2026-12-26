import hashlib
import re
from typing import Dict, List

ANSI_RE = re.compile(r"\x1B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])")
TIMESTAMP_RE = re.compile(r"^\d{4}-\d{2}-\d{2}T[\d:.]+Z\s*")
NOISE_RE = re.compile(
    r"^(added \d+ packages|up to date|found \d+ vulnerabilities|\[?\d+%\]?|\s*[█▓▒░=->]+\s*|npm notice.*|downloading .*)$",
    re.IGNORECASE,
)
ERROR_LINE_RE = re.compile(
    r"(error|err!|eresolve|failed|exception|traceback|syntaxerror|typeerror|module not found|"
    r"cannot find module|modulenotfounderror|disallowedhost|oom|exit code 137|killed|"
    r"command failed|eaddrinuse|could not resolve|enoent|permission denied)",
    re.IGNORECASE,
)


def strip_ansi_and_timestamps(text: str) -> str:
    cleaned = ANSI_RE.sub("", text or "")
    lines = [TIMESTAMP_RE.sub("", line).rstrip() for line in cleaned.splitlines()]
    return "\n".join(lines)


def prune_logs(raw_logs: str, context_lines: int = 4, max_chars: int = 3500) -> Dict[str, object]:
    """Removes ANSI codes, progress bars, and boilerplate while preserving error context."""
    cleaned_text = strip_ansi_and_timestamps(raw_logs)
    lines = [ln for ln in cleaned_text.splitlines() if ln.strip() and not NOISE_RE.match(ln.strip())]

    if not lines:
        return {
            "pruned_text": "No build log output captured.",
            "error_signature": "empty-log",
            "matched_error_lines": [],
        }

    hit_indices = [idx for idx, ln in enumerate(lines) if ERROR_LINE_RE.search(ln)]
    if not hit_indices:
        # Fallback: keep the tail of the log where failures typically occur
        tail = lines[-25:]
        joined = "\n".join(tail)[-max_chars:]
        return {
            "pruned_text": joined,
            "error_signature": hashlib.sha1(tail[-1].encode("utf-8")).hexdigest()[:16],
            "matched_error_lines": tail[-3:],
        }

    selected = set()
    for idx in hit_indices:
        start = max(0, idx - context_lines)
        end = min(len(lines), idx + context_lines + 1)
        for pos in range(start, end):
            selected.add(pos)

    ordered = sorted(selected)
    excerpt_lines: List[str] = []
    prev = None
    for idx in ordered:
        if prev is not None and idx > prev + 1:
            excerpt_lines.append("...")
        excerpt_lines.append(lines[idx])
        prev = idx

    pruned_text = "\n".join(excerpt_lines)
    if len(pruned_text) > max_chars:
        pruned_text = pruned_text[-max_chars:]

    primary_err = lines[hit_indices[0]]
    normalized = re.sub(r"(/[\w.\-/]+|:\d+:\d+|\b[0-9a-f]{7,40}\b)", "", primary_err.lower()).strip()
    sig = hashlib.sha1(normalized.encode("utf-8")).hexdigest()[:16]

    return {
        "pruned_text": pruned_text,
        "error_signature": sig,
        "matched_error_lines": [lines[i] for i in hit_indices[:5]],
    }
