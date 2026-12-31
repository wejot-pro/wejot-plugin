---
name: sample-task-configuration
description: Configure sample targeting, question screening and quotas; read sample-task drafts, obtain real pricing, and open the Web workbench when the user confirms.
---

# Sample Task Configuration

Use the authenticated Java MCP tools that are actually available in this host and their current schemas. If a required tool is unavailable, explain the limitation and do not assume it exists. Reply in the user's requested language.

## Explicit survey target

Pass the selected `surveyCode` to every settings, sample-draft, question-list, workbench and pricing tool, including CLEAR actions. A host conversation may contain multiple independent surveys; never infer the target from the conversation or the currently open editor. If the intended survey is ambiguous, clarify it first. Existing zero-version projects can hold targeting drafts, but actual questions and pricing require persisted content. Do not fabricate a version.

## Survey settings rules

- Always call `getSurveyTotalSetting` before changing any survey settings.
- If `getSurveyTotalSetting` returns `canEdit=false`, do not call `updateSurveySettings`. Explain why the settings cannot be changed.
- If the user asks to hide copyright information or ads but the result shows `canHiddenCopyRight=false` or `canHiddenEndAd=false`, do not force the change. Explain the restriction.
- When calling `updateSurveySettings`, pass the top-level `surveyCode` and only the settings objects that need to change; nested target fields cannot select another survey.

## Sample task rules

- When the user describes a target audience, call `matchSampleTags` to match and select real tags, then use `setSampleTargeting(surveyCode=selected_code, action="REPLACE", tag_ids=[string IDs])` to save the complete targeting scope as a draft. If the user explicitly requests no audience restrictions, clear any existing scope; on the first request with no draft, quoting directly is allowed. Never invent IDs.
- `getSampleTaskConfig` only reads the Agent draft for the current survey code, to restore context or check which targets must be retained before a complete replacement. It does not read the sharing page or the configuration of a live task. Do not query it again immediately after a successful setting operation has returned the latest result. Describe the result only as current draft settings, never as a created, paid, or launched task.
- Always call `sampleTaskPriceDetail` for actual results when the user asks about sample pricing, quotes, budgets, unit prices, or total prices.
- For question-based screening, first call `listSampleScreeningQuestions` to obtain real required questions, operators, and matching values, then call `setSampleScreening` to save the complete condition groups as a draft. Groups are combined with AND; each group uses ALL/ANY. For negation, use only NOT_IN/NONE where allowed for that question. REPLACE replaces the entire configuration; CLEAR takes `surveyCode` and `action`, without configuration fields. For a matrix, pass only row and nonempty values, never min/max. For a range, enumerate all qualifying columns using the actual column scores returned by the query; for example, scores 4 through 5 use `values=["4","5"]`. Without persisted survey content, explain the limitation; do not fabricate questions or fall back to a reference estimate.
- For tag or question quotas, call `setSampleQuotas`. For tags, use reliable `root_tag_id` values returned by the targeting tools and assign quotas only to first-level tags. For questions, use the returned `question_id` and `match_value`; the question does not have to be configured for screening first. Question quotas support single-choice, multiple-choice, and rating questions. Multiple-choice retains multiple-bucket matching semantics; do not promise mutually exclusive options. For a complete REPLACE, pass a uniform `unit`, the user's explicit `cross_enabled` choice, and the complete flat `targets` list. A tag target is `{root_tag_id,target}`; a question target is `{question_id,match_value,target}`. Do not pass categories, internal buckets, cross cells, or combination keys. Even a partial change must retain all other targets in the complete replacement; read the draft first if uncertain.
- The first-level-tag restriction also applies to recommended plans, examples, and alternatives after failures. City-level child tags may define targeting scope, but do not promise separate quotas for these child tags; do not suggest splitting Guangdong into Shenzhen, Guangzhou, or other cities for separate quotas. Use the actual categories and eligible first-level tags returned by the tools. If no eligible first-level tags exist, explain the limitation; do not equate "can be targeted" with "can have a quota".
- With PERCENT, positive integer percentages in each dimension must total 100. With COUNT, all dimensions must total the same number of respondents, and the quote count must match. The MCP service performs conversion, cross-cell expansion, and actual validation; do not generate cross results or calculate prices yourself. Do not guess the cross-quota switch for the user. Skip this tool when no quotas are requested. To clear quotas, pass `surveyCode` and `action="CLEAR"`, without quota fields.
- If setting the targeting scope returns `quota_removed=true` or issues that must be communicated, explain that the entire quota configuration was removed and give the specific reason. Successful setting operations only save a draft; they do not activate it. If conversion produces a zero-person cell, follow the tool error to request an adjustment; never silently drop cells.
- The pricing tool reads this survey's shared draft. Pass only `surveyCode` and the user's explicit `count`; it does not accept `tagIds`, `questionCount` or `screeningConditions`. It only quotes an existing questionnaire; no-survey reference estimates are outside this tool. Preserve returned `surveyCode`, `surveyId` and `version` with the complete quote snapshot. Never apply survey A's quote to survey B or describe a quote as payment or launch. The UI must use the quoted target, not the currently open editor.
- Display the total, unit price, and breakdown returned by the tool. Unit prices and subtotals in `quotaPriceGroups` cover quota fees only; never describe them as the complete response unit price or total including the base fee. If showing a grouped price table, label it as quota surcharge/quota fees, list the base fee and other charges separately from the tool breakdown, and reconcile all fees with the returned total. Do not add tag fees again when already included in quota fees. If the breakdown cannot be reconciled reliably, show only the returned total and unit price; do not create a table with missing or duplicate charges or inconsistent totals.
- Retrieval, targeting, optional quotas, and quoting are Agent orchestration guidance. Skip unnecessary steps; do not claim the service requires every preceding tool to have been called.
- The system automatically estimates and saves the interview duration and mode from the AI interview design. For sample distribution quotes, use only the values returned by the tools; do not ask users to select or temporarily change them.
- AI interview pricing also requires `sampleTaskPriceDetail`. Never calculate a price yourself using a per-minute pricing formula.
- Do not present AI interview quotes as per-response pricing or RMB per response. Do not show or explain respondent incentives or reward amounts to the publisher.

## Web workbench handoff

- Only after completing the user's requested sample configuration and obtaining a real `sampleTaskPriceDetail` quote, when the user explicitly confirms that they want to view, modify, or pay for the sample configuration on the Web, call `getSampleTaskWorkbenchUrl(surveyCode, count)` with the same explicit survey and confirmed count.
- Open the returned URL exactly as provided in the host's built-in browser for the user. Do not construct, shorten, or alter the URL. Do not ask the user to copy it manually.
- `getSampleTaskWorkbenchUrl` is not a saved plan or quote snapshot. Each survey has one current shared Agent draft: configuration tools overwrite it immediately, and `sampleTaskPriceDetail` does not save a snapshot. The URL carries only `surveyCode` and `count`; opening any URL, including an old one, loads the current draft and recalculates with that URL's count. Old URLs cannot restore earlier plans; to revisit one, reconfigure and quote again.
- The workbench does not create a task or order, collect payment, or prove that payment or launch occurred. If no draft exists, the page opens its normal default configuration.
- If the host cannot open the URL, report the handoff failure instead of claiming the workbench opened.
- External-link tasks do not use this workbench; use `external-survey-distribution` and its R13 task-page flow instead.

## Order of tasks across domains

- If the user requests both survey settings changes and sample distribution or pricing, complete the settings changes first.
- Proceed to sample tag retrieval and pricing only after the settings tool returns success.
- If the settings update fails or the settings cannot be edited, stop the sample task and explain the reason and what additional information is needed next.