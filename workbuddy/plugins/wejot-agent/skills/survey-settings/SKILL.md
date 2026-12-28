---
name: survey-settings
description: Read and update WeJot survey settings such as login, answer editing, copyright and end-ad visibility, collection controls, and ordinary-link share quotas. Use when the user asks to inspect or change survey settings or share quotas, and guide visual review to the Web editor settings panel.
---

# Survey Settings

Use the actual MCP tool schemas and returned results. Reply in the user's language.

## Explicit survey target

All four tools require the top-level `surveyCode`. Select the intended questionnaire explicitly; the active host conversation and editor do not choose it. Read and update the same code. Nested DTO codes cannot select another target. If the target is ambiguous, ask the user.

## Survey settings rules

- Always call `getSurveyTotalSetting` before changing any survey settings.
- If `getSurveyTotalSetting` returns `canEdit=false`, do not call `updateSurveySettings`. Explain why the settings cannot be changed.
- If the user asks to hide copyright information or ads but the result shows `canHiddenCopyRight=false` or `canHiddenEndAd=false`, do not force the change. Explain the restriction.
- When calling `updateSurveySettings`, pass top-level `surveyCode` and only the settings objects that need to change. Omitted fields retain their existing values.
- For ordinary-link collection controls, use `collectionControlDto`. Read the current `collectionControl` first and reuse its revision as `expectedRevision`. Confirm absolute times and the IANA timezone before setting a schedule. These controls do not manage sample-task deployment.
- The update result is an object with `surveyCode` and the changed fields under their existing keys, including `COPY_RIGHT`, `END_AD`, `LOGIN`, `WX_SHARE`, `ALLOW_EDIT`, `FREQUENCY`, `PERMISSION`, `QUALITY_SETTING`, and `COLLECTION_CONTROL`. Omitted fields did not change. Do not assume a nested `changes` wrapper or infer values from the active editor.
- After a successful update, call `getSurveyTotalSetting` again to read back the persisted values and report any difference from the update response. The update response alone is not an independent readback.
- Collection capacity counts successful ordinary-link submissions across versions. Deleting or invalidating answers does not restore capacity. Pause, deadline and capacity rules also apply to answer editing; preserve reported business refusals, including active sample deployment blocking a pause.

## Ordinary-link share quota rules

Ordinary-link share quotas are separate from sample-task quotas. They constrain which respondents can successfully submit through the ordinary share link by question options or IP/location dimensions. Do not use sample-task tools (`setSampleQuotas`, `sampleTaskPriceDetail`) for this configuration.

1. Read `getSurveyTotalSetting` first and keep the returned `collectionControl` and `revision`; use that revision as `expectedRevision` when changing a share quota.
2. Call `getShareQuotaQuestions` before constructing a QUESTION dimension. Use only returned logical `uuid`, `type`, `title`, `value` and `label` candidates; never invent question identifiers or option values.
3. Call `previewShareQuota` with `surveyCode`, the proposed quota patch and the current `expectedRevision` before saving. It calculates integer cell targets and checks historical usage or cross constraints without writing data. Read the returned plan/validation result; if the preview reports invalid configuration, explain the reason and do not save.
4. Save only after the user confirms, using `updateSurveySettings` with top-level `surveyCode` and `collectionControlDto` containing the complete `quota` (or `clearQuota`) plus `expectedRevision`. Omitted fields keep their existing values; do not invent a new revision.
5. If the user asks to clear a share quota, pass `clearQuota=true` with the current `expectedRevision`. Do not clear unrelated collection controls or sample-task settings.
6. Report the actual returned state. A saved configuration is not a guarantee that a particular respondent can complete the survey; full-bucket respondents are blocked according to the configured quota and message.

## Web view handoff

The plugin does not embed the Web settings panel. The Web settings UI exists inside the `pages/chat` editor view (`view=editor`), including the desktop settings drawer and mobile settings popup.

- Obtain the authoritative editor URL with `getSurveyAssets(survey_code)` (or reuse the latest `editor_url` returned by `createOrOpenSurvey` or `submitSurveyArtifacts`). Open that exact URL directly in the host's built-in browser for the user; do not ask the user to open or copy the URL themselves.
- General survey settings have no dedicated Web query parameter to auto-open the panel. Do not invent an `openSetting` value for general settings. After the host opens the editor page, ask the user to choose 设置 from the editor header.
- After a plugin-side update, do not claim that an already-open Web settings panel refreshed automatically. Report the independent readback from `getSurveyTotalSetting`; if the user is looking at the Web page, ask them to refresh or reopen the settings panel.
- Red-packet settings use a separate deep link documented in `survey-red-packet`. Do not use that parameter for unrelated settings.