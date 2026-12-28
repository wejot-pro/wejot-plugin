"""Read survey UI language resources for artifact validation without executing JS."""

from __future__ import annotations

import json
import re
from html.parser import HTMLParser

from survey_ui_i18n import CONFIG_BEGIN, CONFIG_END, DEFAULT_LOCALE, html_dict_for_locale, other_labels_for_locale


class _HtmlLanguageParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.locale: str | None = None

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag == "html" and self.locale is None:
            self.locale = dict(attrs).get("lang")


def _json_object_after(source: str, pattern: str) -> dict:
    match = re.search(pattern, source)
    if match is None:
        return {}
    try:
        value, _end = json.JSONDecoder().raw_decode(source[match.end():].lstrip())
    except ValueError:
        return {}
    return value if isinstance(value, dict) else {}


def survey_validation_messages(html: str, script_content: str = "") -> dict:
    """Use persisted UI configuration, falling back to the HTML language resource."""
    parser = _HtmlLanguageParser()
    parser.feed(html)
    source = script_content + "\n" + html
    config: dict = {}
    if source.count(CONFIG_BEGIN) == 1 and source.count(CONFIG_END) == 1:
        begin = source.index(CONFIG_BEGIN) + len(CONFIG_BEGIN)
        end = source.index(CONFIG_END)
        if end >= begin:
            config = _json_object_after(
                source[begin:end], r"\bwindow\.SurveyRuntime\.configure\s*\(",
            )
    locale = config.get("locale")
    messages = html_dict_for_locale(locale if isinstance(locale, str) else parser.locale)
    overrides = config.get("messages")
    if not isinstance(overrides, dict):
        overrides = _json_object_after(source, r"\bvar\s+SURVEY_UI_I18N\s*=")
    messages.update(overrides)
    return messages


def validation_other_labels(html: str, script_content: str = "") -> tuple[str, ...]:
    """Keep exact schema-label matching and accept historical Chinese labels."""
    messages = survey_validation_messages(html, script_content)
    labels = messages.get("otherLabels")
    if not isinstance(labels, list):
        labels = []
    values = [value for value in labels if isinstance(value, str) and value]
    values.extend(other_labels_for_locale(DEFAULT_LOCALE))
    return tuple(dict.fromkeys(values))


def has_validation_next_question_text(html: str, script_content: str = "") -> bool:
    """Preserve the full-text heuristic, including historical Chinese copy."""
    messages = survey_validation_messages(html, script_content)
    labels = (
        messages.get("nextQuestion"),
        html_dict_for_locale(DEFAULT_LOCALE).get("nextQuestion"),
    )
    source = script_content + "\n" + html
    return any(isinstance(label, str) and label and label in source for label in labels)
