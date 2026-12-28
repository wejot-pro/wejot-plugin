"""HTML5 structure checks shared by survey-create validators.

This module is self-contained inside the Skill. Keep its validation logic in sync
with system_work/survey_validation/html_structure.py; do not import that module.

Only tree-recovery and truncated-markup errors block validation. Other HTML5
conformance errors are warnings. Parse the source without serializing it back.
"""

from __future__ import annotations

# Explicit codes keep dependency upgrades from silently expanding the gate.
STRUCTURE_ERROR_CODES = frozenset({
    "expected-closing-tag-but-got-right-bracket",
    "expected-closing-tag-but-got-eof",
    "expected-closing-tag-but-got-char",
    "eof-in-tag-name",
    "expected-attribute-name-but-got-eof",
    "eof-in-attribute-name",
    "expected-end-of-tag-name-but-got-eof",
    "expected-attribute-value-but-got-eof",
    "eof-in-attribute-value-double-quote",
    "eof-in-attribute-value-single-quote",
    "eof-in-attribute-value-no-quotes",
    "unexpected-EOF-after-solidus-in-tag",
    "eof-in-comment",
    "eof-in-comment-end-dash",
    "eof-in-comment-double-dash",
    "eof-in-comment-end-space-state",
    "eof-in-comment-end-bang-state",
    "end-tag-after-implied-root",
    "expected-named-closing-tag-but-got-eof",
    "unexpected-end-tag",
    "unexpected-start-tag-out-of-my-head",
    "unexpected-start-tag",
    "missing-end-tag",
    "missing-end-tags",
    "unexpected-start-tag-implies-end-tag",
    "unexpected-start-tag-treated-as",
    "unexpected-start-tag-ignored",
    "expected-one-end-tag-but-got-another",
    "end-tag-too-early",
    "end-tag-too-early-named",
    "end-tag-too-early-ignored",
    "adoption-agency-1.1",
    "adoption-agency-1.2",
    "adoption-agency-1.3",
    "adoption-agency-4.4",
    "unexpected-end-tag-treated-as",
    "no-end-tag",
    "non-void-element-with-trailing-solidus",
    "non-html-root",
    "two-heads-are-not-better-than-one",
    "unexpected-select-in-select",
    "unexpected-input-in-select",
    "unexpected-html-element-in-foreign-content",
    "unexpected-implied-end-tag-in-table",
    "unexpected-implied-end-tag-in-table-body",
    "unexpected-char-implies-table-voodoo",
    "unexpected-form-in-table",
    "unexpected-start-tag-implies-table-voodoo",
    "unexpected-end-tag-implies-table-voodoo",
    "unexpected-cell-in-table-body",
    "unexpected-cell-end-tag",
    "unexpected-end-tag-in-table-body",
    "unexpected-implied-end-tag-in-table-row",
    "unexpected-end-tag-in-table-row",
    "unexpected-start-tag-in-select",
    "unexpected-end-tag-in-select",
    "unexpected-table-element-start-tag-in-select-in-table",
    "unexpected-table-element-end-tag-in-select-in-table",
    "unexpected-start-tag-after-body",
    "unexpected-end-tag-after-body",
    "unexpected-start-tag-in-frameset",
    "unexpected-end-tag-in-frameset",
    "unexpected-start-tag-after-frameset",
    "unexpected-end-tag-after-frameset",
    "unexpected-end-tag-after-body-innerhtml",
    "expected-eof-but-got-start-tag",
    "expected-eof-but-got-end-tag",
    "eof-in-table",
    "eof-in-select",
    "eof-in-frameset",
    "eof-in-script-in-script",
    "eof-in-foreign-lands",
    "unexpected-end-tag-before-html",
    "unexpected-inhead-noscript-tag",
    "eof-in-head-noscript",
})


def validate_html_structure(html: str) -> tuple[list[str], list[str]]:
    """Return blocking errors and nonblocking warnings with source positions."""
    try:
        import html5lib
        from html5lib.constants import E
    except ImportError:
        return [
            "HTML structure validation unavailable: html5lib is not installed. "
            "Install html5lib==1.1 in the validation environment and rerun validation."
        ], []

    parser = html5lib.HTMLParser(strict=False)
    parser.parse(html, scripting=True)
    errors: list[str] = []
    warnings: list[str] = []
    for (line, column), code, details in parser.errors:
        description = E[code] % details
        message = f"HTML structure at line {line}, column {column} [{code}]: {description}"
        if code in STRUCTURE_ERROR_CODES:
            errors.append(
                message + " Check tag pairing and nesting near this location; "
                "the browser may repair the DOM and move content."
            )
        else:
            warnings.append(message)
    return errors, warnings
