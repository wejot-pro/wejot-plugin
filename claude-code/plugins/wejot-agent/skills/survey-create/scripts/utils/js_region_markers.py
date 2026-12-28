"""Current and legacy region markers for self-contained survey scripts."""

import re

JS_AREA_BEGIN = "LLM custom interaction area BEGIN"
JS_AREA_END = "LLM custom interaction area END"
JS_AREA_MARKER_PAIRS = (
    (JS_AREA_BEGIN, JS_AREA_END),
    ("LLM 自定义交互逻辑区域 BEGIN", "LLM 自定义交互逻辑区域 END"),
)
JS_REGION_BEGIN = f"/* ===== {JS_AREA_BEGIN} ===== */"
JS_REGION_END = f"/* ===== {JS_AREA_END} ===== */"

BASE_EVENT_HANDLER_FENCE = "/* ===== Base event handling"
BASE_EVENT_HANDLER_FENCES = (
    BASE_EVENT_HANDLER_FENCE,
    "/* ===== 以下为基础事件处理",
)


def has_base_event_handler_fence(text: str) -> bool:
    """Keep prefix matching for current and legacy base event boundaries."""
    return any(fence in text for fence in BASE_EVENT_HANDLER_FENCES)


def has_interaction_area_begin(text: str) -> bool:
    return any(begin in text for begin, _end in JS_AREA_MARKER_PAIRS)


def find_interaction_injection_marker(text: str) -> str | None:
    """Preserve full-comment injection matching; prefer the current format."""
    for begin, _end in JS_AREA_MARKER_PAIRS:
        marker = f"/* ===== {begin} ===== */"
        if marker in text:
            return marker
    return None


def extract_interaction_area(text: str) -> str:
    """Keep the validator's substring boundaries and same-format pairing."""
    for begin, end in JS_AREA_MARKER_PAIRS:
        start = text.find(begin)
        stop = text.find(end)
        if start >= 0 and stop > start:
            return text[start + len(begin) : stop]
    return ""


def interaction_area_for_pagination_check(text: str) -> str | None:
    """Keep full-comment matching ahead of the bare legacy marker fallback."""
    for full_comment in (True, False):
        for begin, end in JS_AREA_MARKER_PAIRS:
            if full_comment:
                begin = f"/* ===== {begin} ===== */"
                end = f"/* ===== {end} ===== */"
            match = re.search(rf"{re.escape(begin)}(.*?){re.escape(end)}", text, re.DOTALL)
            if match:
                return match.group(1)
    return None
