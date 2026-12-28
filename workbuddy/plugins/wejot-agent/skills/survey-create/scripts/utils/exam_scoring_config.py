"""Validate exam question rules against generated schema and HTML before writing assets."""
from __future__ import annotations

import json
from pathlib import Path

from .html_structure import validate_html_structure
from .scoring import TYPE_NAME_TO_NUM, resolve_scorable_codes


def unique_object(pairs: list[tuple[str, object]]) -> dict:
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError(f'Duplicate JSON key: {key}')
        result[key] = value
    return result


def load_json(path: Path) -> object:
    return json.loads(path.read_text(encoding='utf-8-sig'), object_pairs_hook=unique_object)


def prepare_question_rules(config: dict, html: str, html_dir: Path) -> dict:
    if not isinstance(config, dict):
        raise ValueError('exam_config.json must be an object')
    import html5lib
    from jsonschema import Draft202012Validator

    scoring = config['scoring']
    schema_path = Path(__file__).resolve().parents[2] / 'references' / 'exam_config.schema.json'
    schema = load_json(schema_path)
    errors = sorted(Draft202012Validator(schema).iter_errors(scoring), key=lambda e: str(list(e.path)))
    if errors:
        error = errors[0]
        path = '.'.join(['scoring', *(str(x) for x in error.path)])
        raise ValueError(f'{path}: {error.message}')
    structure_errors, _ = validate_html_structure(html)
    if structure_errors:
        raise ValueError('HTML structure: ' + str(structure_errors[0]))
    generated = load_json(html_dir / 'question_schema_generate.json')
    questions, uuids = {}, set()
    arrays = {'radioQuestions': 'RADIO', 'checkboxQuestions': 'CHECKBOX',
              'textQuestions': 'TEXTAREA', 'uploadQuestions': 'UPLOAD',
              'scaleQuestions': 'SCALE', 'matrixScaleQuestions': 'MATRIX_SCALE',
              'genericQuestions': 'GENERIC'}
    if not isinstance(generated, dict):
        raise ValueError('Generated question JSON must be an object')
    for array, kind in arrays.items():
        for q in generated.get(array, []):
            code, uuid = q.get('code'), q.get('uuid')
            if not code or not uuid or code in questions or uuid in uuids:
                raise ValueError('Generated question JSON requires unique nonempty question codes and UUIDs')
            questions[code] = (q, TYPE_NAME_TO_NUM[kind])
            uuids.add(uuid)
    root = html5lib.parse(html, namespaceHTMLElements=False)
    roots = [el for el in root.iter() if el.get('data-survey-role') == 'survey']
    if len(roots) != 1:
        raise ValueError('HTML must contain exactly one survey root')
    dom = {}
    survey_nodes = set(roots[0].iter())
    for el in root.iter():
        if 'data-question' not in el.attrib:
            continue
        code = el.get('data-code')
        if not code or code in dom:
            raise ValueError('HTML requires unique nonempty question codes')
        if el not in survey_nodes:
            raise ValueError(f'Question {code} is outside the survey root')
        dom[code] = el
    if set(dom) != set(questions):
        raise ValueError('Question codes differ between generated JSON and HTML')
    meta = [(code, q['uuid'], kind) for code, (q, kind) in questions.items()]
    active = set(resolve_scorable_codes(config, meta))
    unknown_exclusions = set(scoring.get('excludeQuestionCodes', [])) - set(questions)
    if unknown_exclusions:
        raise ValueError(f'Unknown excluded question codes: {sorted(unknown_exclusions)}')
    rules = scoring['questions']
    if set(rules) != active:
        raise ValueError(f'scoring.questions must cover exactly the non-excluded questions; missing={sorted(active-set(rules))}, unexpected={sorted(set(rules)-active)}')
    normalized = {}
    for code, (q, kind) in questions.items():
        el = dom[code]
        if el.get('data-question-uuid') != q['uuid'] or el.get('data-question-type') != kind:
            raise ValueError(f'Question {code}: JSON/HTML UUID or type mismatch')
        if code not in active:
            continue
        if kind not in ('8', '9'):
            raise ValueError(f'Question {code}: only RADIO/CHECKBOX can be scored; explicitly exclude this question')
        if q.get('otherEnabled'):
            raise ValueError(f'Question {code}: Other is not supported for scored questions')
        options = q.get('options')
        if not isinstance(options, list) or not options:
            raise ValueError(f'Question {code}: nonempty options required')
        values = [str(i) for i in range(1, len(options)+1)]
        nodes = [node for node in el.iter() if 'data-option' in node.attrib]
        if [node.get('data-option-value') for node in nodes] != values:
            raise ValueError(f'Question {code}: option values differ between JSON and HTML')
        r = rules[code]
        if not set(r['correctOptions']) <= set(values):
            raise ValueError(f'scoring.questions.{code}.correctOptions: unknown option; valid values: {values}')
        if kind == '8' and (r['method'] != 'exactMatch' or len(r['correctOptions']) != 1):
            raise ValueError(f'Question {code}: RADIO requires exactMatch with exactly one correct option')
        # Keep all intermediate cent arithmetic within JS safe integers.
        if r['maxScore'] * 100 * len(options) > (2**53-1)//2:
            raise ValueError(f'Question {code}: score is too large for safe integer arithmetic')
        normalized[q['uuid']] = dict(r, code=code, type=kind, options=values)
    max_score = sum(r['maxScore'] for r in normalized.values())
    if max_score * 100 > 2**53-1:
        raise ValueError('Total score is too large for safe integer arithmetic')
    if 'maxScore' in scoring and scoring['maxScore'] != max_score:
        raise ValueError(f'scoring.maxScore: configured {scoring["maxScore"]}, but question rules total {max_score}; scores are not rescaled')
    return {'rules': normalized, 'maxScore': max_score, 'questions': meta}
