# Retakes and multiple-round assessments

Applies to standard and free modes. Decide first: submit every round, or submit only the final selected round.

## Four rules

1. **Both submission paths save real responses.** `submitAndStay()` stays in-form; ordinary submission opens the host completion page. Neither saves a draft.
2. **For ordinary-link surveys, non-staying submission uses the host's "Answer again" entry.** No duplicate in-form entry is needed; platform participation limits and permissions still apply.
3. **Submit and retake in-form:** `submitAndStay()` → confirmed success → user click → `requestRestart()`. The submitted response remains; the host starts a new attempt.
4. **Multiple rounds, one response:** manage rounds, scoring, answer resets, and the selected round's full answers locally. Intermediate results call neither submission APIs nor `requestRestart()`; submit once at the end, staying in-form or opening the host completion page as requested.

Viewing results alone does not imply submission. For staying in-form, see [submit-stay-pattern.md](submit-stay-pattern.md).

## Platform-managed retake after submission

- The bridge permits `requestRestart()` only after confirmed submission success; failure or an unconfirmed result does not unlock retaking.
- `accepted` means the host received and accepted the restart request. It still needs to initialize the new attempt and check entry requirements before showing the next form; initialization can fail. The host handles that transition, not an iframe reload or local answer reset.
- This in-form restart requires bridge and host support. For WeJot sample-distribution tasks (bound to a task/deployment token), the current frontend and backend do not support submitting one response and then creating a second response for the same user in the same task. This is separate from standard/free mode and third-party external-link surveys.

## Form-managed rounds before submission

When implementing multiple in-form rounds with a single final submission, load the [survey-logic skill](../../survey-logic/SKILL.md) for logic implementation guidelines.

The form can manage rounds and scores, preserve the selected round's complete answers independently, and reset current-round state without starting a new platform attempt. These are generated interactions, not built-in platform assessment policies.

For sample-distribution tasks, multiple in-form practice rounds before a single final submission are not a second task participation. Existing process screening and platform quality checks still apply; local resets cannot bypass a terminal participation state already established by the platform.

### Keep the selected round and snapshot consistent

`submitAndStay()` saves the supplied `answers`, but its default HTML snapshot comes from the current DOM. Passing `best.answers` alone does not restore the page; it can save the best score with the last round's visible selections. The Agent can handle this in generated form code without changing the backend or bridge:

1. Deep-copy the best round's complete answers and score before later rounds can overwrite them.
2. Before final submission, restore that round to form state and option/input DOM, and clear stale last-round feedback or score displays. Complete rendering before snapshot capture.
3. Submit the same round's answers and `evalResult` through `submitAndStay()` with the snapshot retained by default. The saved answers, score, and snapshot must all describe that round.

For example, after 100 → 0 → 50, restore the first round's selections before submitting its answers and 100 points; do not capture the third round's 50-point page. This is generated interaction logic, not automatic best-round restoration provided by the bridge.

### Examples, not default rules

| Explicit user request | Possible behavior |
| --- | --- |
| Up to three rounds; retry only after failure; keep best score | Finish on the first pass or third completed round; submit the best round |
| Up to three rounds; keep best score | Allow retries even after passing; submit the best round when finished |

Only for these examples, three rounds means the initial round plus two retries. Counts, pass thresholds, stopping conditions, early finish, and tie handling follow the user's requirements; do not impose the examples as defaults. For best-of-three scores 85/60/75, the selected response contains round one's answers and 85, not round three's answers labeled 85.

## Capability boundaries

- Shared rules do not imply built-in standard-mode multi-round support. If its generator/runtime cannot implement the requested interaction, switch to free mode; preserve existing assessment/exam routing rules.
- Platform account/device/IP limits count submitted responses, not local rounds. HTML generation does not apply platform settings; use available configuration tools when changes are needed.
- `evalResult` is display text, not server-verified scoring. Browser-managed rounds cannot strictly enforce per-person limits across refreshes, cleared storage, devices, or concurrent tabs; draft recovery helps continuity only. For local rounds with one final submission, intermediate scores are not saved as formal responses; closing the page before initiating that submission does not send them to the platform.
- `requestRestart()` does not enforce local-round limits or best-score selection. Strict enforcement requires additional platform capabilities; do not invent policy APIs.
