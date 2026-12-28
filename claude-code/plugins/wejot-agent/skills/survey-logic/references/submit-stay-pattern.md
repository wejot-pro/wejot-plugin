# In-form ending persistence (submitAndStay)

After answering, show an ending page in the survey (thank-you page / results summary / custom poster, etc.) while persisting the answers, **without** triggering host hiding or a jump to the generic completion page.

## When to use

- The user wants "collect answers + in-form poster/ending/result display, submit without jumping away"
- The user wants "in-form ending / result / poster, submit without jumping away"
- An in-form custom ending is also the intended final submission point

Showing results or offering a retake does not itself require submission; for retakes or multiple rounds, first choose the strategy in [retake-pattern.md](../../survey-create/references/retake-pattern.md) and call this interface only at its designated submission point.

## Interface

`SurveyDataBridge.submitAndStay(opts)`

| Difference from `submit()` | Description |
|---|---|
| Message | sends `SUBMIT_NO_REDIRECT`; the host performs a formal answer submission and stays in the form (not a draft save) |
| Return | Promise, always resolves (enables chaining: persist → render ending) |
| Don't use for | driving the ending display — first show the in-form DOM, then call this interface to persist |

**Recommended call** (in the `survey-ui.js` LLM custom interaction area):

```javascript
async function showEndingAndPersist() {
  // 1. switch to the in-form ending DOM (show/hide or page to the ending screen)
  await SurveyDataBridge.submitAndStay({
    answers: buildAnswers(),
  })
}
```

- When `answers` is omitted the bridge auto-collects: it goes through `buildSubmitData()`, assembling what the bridge itself collected from the current DOM and **automatically dropping** questions hidden by `data-logic-visible="false"`. Free mode should still pass `buildAnswers()` explicitly — it is the skeleton-generated per-question entry list reading straight from `state.answers[uuid]`, so the submitted payload is fully under your control; the trade-off is that it has **no filtering fallback**: hidden questions and custom questions added later must be handled inside it.
- **Answer snapshot**: `snapshot` defaults to being omitted (equivalent to `true`), which is what lets the backend show the answer-detail snapshot; pass `snapshot: false` **only when the user explicitly asks not to record the snapshot**.
- Keep the `buildAnswers()` function and its `function buildAnswers() { return [ … ]; }` shape: the bundled validators recognize it and extract `state.answers['uuid']` from the function body for key-name consistency checks; `append_questions_to_free_mode_survey.py` also relies on this shape to locate the insertion point. Keep hidden-question filtering inside the function body as well.
- **Forbidden**: persisting with `submitSurvey()` / `SurveyDataBridge.submit()` and then showing the ending (it jumps to the host completion page).

## Assessment result persistence (when there's scoring/result)

At the designated submission point, set a user-readable display string, then call `submitAndStay` (writes `t_survey_answer.eval_result`, shown on the statistics page):

```javascript
window.__WJ_EVAL_RESULT__ = '85'        // sum: pure number
// or
window.__WJ_EVAL_RESULT__ = 'Leader'    // dimension: type-name title
await SurveyDataBridge.submitAndStay({
  answers: buildAnswers(),
  evalResult: window.__WJ_EVAL_RESULT__,  // may also pass explicitly
})
```

- `__WJ_EVAL_RESULT__` is a **string** (not an object); when unset, the bridge tries a fallback read from the standard `#eval-result-*` DOM.
- Forms going through `assessment-pattern` + `generate_assessment.py` set it automatically; no hand-writing.
- Forms going through `exam-pattern` + `generate_exam.py` set it automatically; no hand-writing.

## Submit entry

- The skeleton has no visible submit button by default; you must build a visible trigger (e.g. "View results", "Done") whose handler goes through `showEndingAndPersist` at the designated final submission point. If another button in the form calls `submitSurvey()`, it may be hidden, but the visible trigger above must remain.
- Intermediate round results must not call this interface; a "View results" label alone does not imply submission.
- With immersive pagination, `state.totalPages` (or equivalent logic) must cover through the last question; the trigger chain points to the in-form ending + `submitAndStay`, not `submitSurvey()`.

## Ending DOM placement

In-form ending/poster HTML goes outside the question area — see **F5** (after `QUESTION_INSERT_POINT` or before `QUESTION_LIST_START`); don't place it in the question area where `generate_free_mode_skeleton.py --force` / append scripts would wipe it.

## Maintaining existing forms

After appending/deleting/reordering questions, if the form already uses this mode: confirm `buildAnswers()` is still complete, and the last page's trigger chain and `state.totalPages` (if any) still point to the in-form ending + `submitAndStay`.
