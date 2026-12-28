"""Current and legacy editable-region boundaries for standard survey scripts."""

import re

BUSINESS_LOGIC_LABEL_PAIRS = (
    ("Business logic extension area BEGIN", "Business logic extension area END"),
    ("业务逻辑扩展区 BEGIN", "业务逻辑扩展区 END"),
)
BUSINESS_LOGIC_MARKER_PAIRS = tuple(
    (f"// ==================== {begin} ====================",
     f"// ==================== {end} ====================")
    for begin, end in BUSINESS_LOGIC_LABEL_PAIRS
)
BUSINESS_LOGIC_BEGIN, BUSINESS_LOGIC_END = BUSINESS_LOGIC_MARKER_PAIRS[0]


def count_business_logic_markers(text: str) -> tuple[int, int]:
    """Count both formats together so duplicate regions remain an error."""
    return (
        sum(text.count(begin) for begin, _end in BUSINESS_LOGIC_MARKER_PAIRS),
        sum(text.count(end) for _begin, end in BUSINESS_LOGIC_MARKER_PAIRS),
    )


def find_business_logic_markers(text: str) -> tuple[re.Match[str], re.Match[str]] | None:
    """Keep full-marker matching and pair only boundaries of the same format."""
    for begin, end in BUSINESS_LOGIC_MARKER_PAIRS:
        begin_match = re.search(re.escape(begin), text)
        end_match = re.search(re.escape(end), text)
        if begin_match and end_match:
            return begin_match, end_match
    return None
