# Exam surveys and objective grading

An exam stores a single string in `eval_result`. By default it shows the total score to the respondent after submission; `showResultToUser=false` shows only an in-survey thank-you page. The generator adds the opening page, grading, scroll or per-question layout, result/thank-you UI, and `submitAndStay` persistence. It does not add assessment sharing or posters.

## Generation

1. Create a valid `survey_spec.json` with one `questions` array.
2. Generate the free-mode skeleton first:

   ```bash
   python scripts/generate_free_mode_skeleton.py --spec <survey-workspace>/survey_spec.json --locale <respondent-locale>
   ```

3. Create `exam_config.json` using the appropriate template:
   - **Recommended for objective exams:** `references/exam_config.example.question-rules.json` with `scoring.model="questionRules"`.
   - Legacy additive objective scoring: `references/exam_config.example.json` with `scoring.model="sum"`.
   - Cross-question combination rules: `references/exam_config.example.rules.json` with `scoring.model="rules"`.
4. For `questionRules`, validate the config without changing artifacts:

   ```bash
   python scripts/generate_exam.py --html <survey-workspace>/survey-unified-generate.html --config <survey-workspace>/exam_config.json --check-only
   ```

5. Generate the exam scaffolding:

   ```bash
   python scripts/generate_exam.py --html <survey-workspace>/survey-unified-generate.html --config <survey-workspace>/exam_config.json --locale <respondent-locale>
   ```

The same directory must contain both `question_schema_generate.json` and the generated HTML. `questionRules` validation reads ordinary option ordinals and question identities from those artifacts before changing any file.

## Configuration

The full `questionRules` scoring schema is `references/exam_config.schema.json`.

### `intro`

The opening page is enabled by default.

| Field | Default | Meaning |
|---|---|---|
| `enabled` | `true` | `false` skips the opening page |
| `title` | `survey.title` | Main title; keep it consistent with the survey spec |
| `sub` | empty | Optional subtitle |
| `notices` | generated automatically | Respondent-facing notes; a non-empty array is used as-is, while `[]` explicitly suppresses automatic notes |
| `chips` | empty | Optional short highlight labels |
| `image` | empty | Optional cover URL; keep the submitted `header_image` consistent |
| `cta` | `"Start exam"` | Start button copy |

Do not hand-write the `#exam-intro` DOM. Configure it or edit `survey-ui.css`.

### `display`

- `layout`: `"scroll"` (default) or `"step"` for one question per page.
- `showResultToUser`: `true` by default; `false` shows only the thank-you page.
- `thanksText`: copy used by the in-survey thank-you page.

### `scoring.model = "questionRules"` — exact and partial objective grading

Use this for scored `RADIO` and `CHECKBOX` questions:

```json
{
  "scoring": {
    "model": "questionRules",
    "questions": {
      "Q1": {"method": "exactMatch", "correctOptions": ["2"], "maxScore": 5},
      "Q2": {"method": "exactMatch", "correctOptions": ["1", "2"], "maxScore": 5},
      "Q3": {"method": "partialNoWrong", "correctOptions": ["1", "2", "3"], "maxScore": 10}
    }
  }
}
```

- `correctOptions` contains ordinary **1-based option ordinal strings** such as `"1"`, never labels, translated text, or generated option-value strings. Selection order and duplicate selections do not change the score.
- `RADIO` requires `method="exactMatch"` and exactly one correct option.
- `CHECKBOX` supports:
  - `exactMatch`: all correct options and no others; otherwise zero.
  - `partialNoWrong`: equal credit for each selected correct option when no wrong option is selected; any wrong option makes the question zero. Credit is rounded half-up to two decimals per question, then summed.
- Empty answers score zero. Option selection is checked against the `question_schema_generate.json` / HTML option order, so update the grading config after adding, deleting, or reordering questions or options.
- `maxScore` is required on every scored question and must be a positive integer. The total is the sum of all question `maxScore` values; it is never rescaled. If `scoring.maxScore` is supplied, it must equal that sum.
- Every non-excluded question must have a rule. `TEXTAREA` and `UPLOAD` are excluded by default; explicitly list other unscored codes in `scoring.excludeQuestionCodes`. Scored questions with the Other option are not supported.
- Generated JSON and HTML question codes must be unique and identical; each scored question must also match by UUID and type. Scored questions allow only `RADIO` and `CHECKBOX`.

With `showResultToUser=false`, still compute and persist the grade; only the respondent-facing result page is suppressed.

### Legacy scoring models

- `"sum"` maps a question code and 1-based option ordinal to a numeric score. It is useful for simple additive objective questions but does not express an exact correct subset for a checkbox.
- `"rules"` evaluates cross-question conditions in array order; the first match wins. Supported conditions are `everyAllOptionsSelected`, `countAllOptionsSelected`, `everyNoneSelected`, and `"default"`. `everyAllOptionsSelected` requires every option, including distractors, so use `questionRules` when an exact checkbox subset must be graded.

### `evalResult.format`

`evalResult.format` controls the stored string:

- `score` (default): numeric total.
- `scoreMax`: total/maximum, such as `"85/150"`.
- `grade`: label from `grades`, matched by descending `min`.

`TEXTAREA` and `UPLOAD` answers are collected normally but are excluded from automatic scoring. Tell the user when those answers cannot affect the total; use manual grading or an objective-only exam in that case.

## Persistence and regeneration

The injected persistence suite sets `window.__WJ_EVAL_RESULT__`, shows the result or thank-you page, and persists with `submitAndStay({ evalResult, answers })`. Do not persist through `submit()`/`submitSurvey()` and then try to show the result; that jumps to the host completion page.

After generation, changing `exam_config.json` and rerunning `generate_exam.py` replaces the content inside the generated exam fences. Manual edits inside those fences do not survive a rerun. New markers are English (`Exam scaffold ...` / `Exam scaffold logic ...`); older Chinese fences remain recognized, and whichever fence pair an existing artifact uses must be preserved. Manual code outside the fences remains.

## Self-check

- Generate the skeleton first, then validate with `--check-only`, then generate the exam scaffold.
- Walk the full opening → answering → submit → result or thank-you flow and inspect the persisted `eval_result`.
- With `TEXTAREA` or `UPLOAD`, confirm those answers are stored but excluded from the score.
- For `questionRules`, verify that each persisted result matches the configured correct ordinals, especially checkbox partial credit and wrong-option behavior.
- Confirm `header_image` and the HTML cover stay consistent when a cover is used.