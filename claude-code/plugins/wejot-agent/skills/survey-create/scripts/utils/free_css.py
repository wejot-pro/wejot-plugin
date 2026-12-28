"""base-free.css 注入。"""

from __future__ import annotations

from .assets import read_asset

BASE_FREE_CSS_MARKER = "Default scaffold styles"
_BASE_FREE_CSS_MARKER_ALIASES = ("默认脚手架样式",)
BASE_FREE_CSS = read_asset("base-free.css")


def read_base_free_css() -> str:
    return BASE_FREE_CSS


def base_free_css_prefix(css_content: str) -> str:
    if BASE_FREE_CSS and not any(
        marker in css_content for marker in (BASE_FREE_CSS_MARKER, *_BASE_FREE_CSS_MARKER_ALIASES)
    ):
        return BASE_FREE_CSS + "\n\n"
    return ""
