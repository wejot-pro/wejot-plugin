"""CSS region markers shared by the self-contained survey-create scripts."""

CSS_REGION_BEGIN = "LLM custom CSS area BEGIN"
CSS_REGION_END = "LLM custom CSS area END"

# Read existing survey artifacts without rewriting their original contents.
CSS_REGION_MARKER_PAIRS = (
    (CSS_REGION_BEGIN, CSS_REGION_END),
    ("LLM 自定义 CSS 区域 BEGIN", "LLM 自定义 CSS 区域 END"),
)


def has_custom_css_region_begin(text: str) -> bool:
    return any(begin in text for begin, _end in CSS_REGION_MARKER_PAIRS)


def extract_custom_css_region(text: str) -> str:
    """Prefer a complete current region; accept a complete legacy region.

    Keep the existing substring boundaries and malformed-region behavior.
    Opening and closing markers must belong to the same format.
    """
    for begin, end in CSS_REGION_MARKER_PAIRS:
        begin_index = text.find(begin)
        end_index = text.find(end)
        if begin_index >= 0 and end_index > begin_index:
            return text[begin_index + len(begin) : end_index]
    return ""
