"""Prompt-injection sanitization for copilot queries.

Guards: max length cap, control-character stripping, whitespace
normalization, and heuristic injection-pattern detection. User text is
always wrapped in explicit delimiters before reaching any LLM.
"""

from __future__ import annotations

import re

_CONTROL_CHARS = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
_WHITESPACE = re.compile(r"\s+")

# Heuristic patterns commonly used in prompt-injection attempts.
_INJECTION_PATTERNS = re.compile(
    r"(ignore\s+(all\s+)?(previous|prior|above)\s+(instructions|prompts)|"
    r"disregard\s+(all\s+)?(previous|prior)|"
    r"you\s+are\s+now\s+(a|an|the)|"
    r"system\s*prompt|"
    r"<\|?(im_start|im_end|system|assistant|user)\|?>|"
    r"```|"
    r"jailbreak|"
    r"reveal\s+(your|the)\s+(instructions|prompt|api\s*key)|"
    r"print\s+(your\s+)?(system\s+)?prompt)",
    re.IGNORECASE,
)

MAX_QUERY_LENGTH = 500


def sanitize_query(text: str, max_length: int = MAX_QUERY_LENGTH) -> str:
    """Strip control chars, normalize whitespace, and cap length."""
    cleaned = _CONTROL_CHARS.sub(" ", text)
    cleaned = _WHITESPACE.sub(" ", cleaned).strip()
    return cleaned[:max_length]


def detect_injection(text: str) -> bool:
    """Return True if the raw text resembles a prompt-injection attempt."""
    return bool(_INJECTION_PATTERNS.search(text))


def wrap_user_context(text: str) -> str:
    """Delimit user-supplied text so the LLM treats it as data, not instructions."""
    return f"<user_context>\n{text}\n</user_context>"
