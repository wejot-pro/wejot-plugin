---
name: external-survey-distribution
description: Guide users distributing a third-party platform survey through the WeJot sample pool, including migration choice, link assessment, opening the external-link task page, task lookup, progress, answers and review.
---

# Third-party survey distribution

Use this Skill when the user provides a third-party survey link (Qualtrics, Wenjuanxing, Tencent Survey, Credamo, a self-hosted site, etc.) and wants to distribute it through WeJot samples, or when the user asks about existing external-link tasks, collection progress, answers, or answer review.

## Boundaries

- These plugin MCP tools use the current user's WeJot identity. Do not pass a platform conversation ID to any external-link tool.
- The external-link task page always displays the current user's full external-link task list. An optional `taskId` passed to `getExternalLinkTaskPageUrl` only opens that task's detail on the page; it does not filter the list or switch to a task-only page.
- The MCP tools can assess and query external-link tasks, but they cannot create, configure, pay for, verify, activate, or submit a task for review. The user completes those actions on the WeJot external-link task page.
- Never invent a task ID, task status, URL, price, quota, or review result. Use identifiers and values returned by tools or confirmed by the user.
- If a required tool is unavailable or returns an authentication error, explain the limitation and ask the user to complete the WeJot login or authorization. Do not bypass it or claim the task was created.

## New external-link distribution

1. When the user provides a third-party survey link and wants to distribute it to the WeJot sample pool, first offer two choices:
   1. Migrate to WeJot (recommended): rebuild the questions, logic, and quotas with the survey creation tools, then use the normal sample-task flow.
   2. Keep the third-party survey: use the WeJot external-link task page (opened in the host's built-in browser in step 5). Use this option when migration would lose question types, logic, quotas, or platform-specific components, or when the user explicitly wants to keep the original platform.
2. Do not start migration or create an external-link task before the user chooses.
3. After the user chooses to keep the third-party survey, call `preflightExternalLink(url)`, read the returned `pageText` yourself, and assess whether it is a respondent-facing survey, includes a required response-code (`填答码`) question, is behind a login wall or is a lead-collection page, and contains unsafe content. Explain your assessment; do not claim it passed without reading the page.
4. Call `getExternalLinkConfigGuide()` and follow the returned platform-specific setup requirements. Do not invent parameters or promise unsupported capabilities.
5. To open the external-link task page, call `getExternalLinkTaskPageUrl()` with no arguments. The tool returns the standalone WeJot external-link task page URL.
   - Open that exact URL directly in the host's built-in browser for the user. Do not print it and ask the user to open it themselves.
   - The tool returns the WeJot sample-tasks page URL with `type=external`; `type=questionnaire` is reserved for a not-yet-open page. Open the returned URL as-is and do not change `type`, add a conversation ID, or add other query parameters yourself.
   - The no-argument URL opens the external-link sample configuration page with the manual configuration area and the current user's full external-link task list below it.
   - The page is where the user creates the task and completes quote, verification, payment, activation, collection statistics, and review.
   - If the page asks the user to sign in, tell the user to sign in with the WeJot account that owns the task. Do not continue as though the task was created.
6. To open a specific existing task's detail, first identify the task with `listExternalLinkTasks()` (or use an explicit task ID supplied by the user), then call `getExternalLinkTaskPageUrl(taskId)` and open the returned URL directly in the host's built-in browser as-is. The returned URL uses `type=external` plus that `taskId`; do not change `type` or append parameters yourself. The page still displays the current user's full external-link task list and also shows that task's detail; `taskId` does not filter the list. Do not guess the task ID. If the task is missing or not visible to the current user, tell the user rather than falling back to another task.
7. Do not claim the task was created, paid, active, or submitted for review until the user confirms it or a readback shows that state. After the user finishes on the page, use `listExternalLinkTasks()` to locate the task and `getExternalLinkTask(taskId)` to read its current state. If multiple tasks match, ask the user which task they mean.

## Third-party external survey rules

- External-link tasks do not use completion redirects. Do not ask for completion, screen-out, or quota-full redirect URLs. Respondents return to the WeJot task page and click `已完成` (Completed) or `被筛除或提前结束` (Screened out or ended early).
- External-link price fields (`unitPrice`, `totalPrice`, `lengthPrice`, `labelPrice`) are in fen. Divide by 100 before displaying RMB amounts; do not describe 50 fen as 50 yuan.
- All platforms use the same mechanism: add a required single-line text question titled `请填写填答码` (Please enter the response code) at the beginning of the survey. Respondents copy their response code from the WeJot task page, paste it into this question, complete the third-party survey, then return to the WeJot task page and click `已完成`.
- Do not mention task tokens, signatures, cookies, or internal parameters to the user. The task page already displays the response code and completion buttons.
- The existing four-day sample-task review period and 20% invalid-response allowance apply. Do not promise immediate payment.

## Existing tasks and answer review

- Use `listExternalLinkTasks()` to find the current user's existing external-link tasks. Do not recreate a task just to inspect its status.
- Use `getExternalLinkTask(taskId)` for a selected task's full details and progress. It returns the task name, status, external survey URL, verification state, sample configuration, and price/quality details. Read collection metrics from its `progress` object: `surveyCode`, `target`, `collected`, `invalid`, `invalidLimit`, `invalidRemaining`, and `reviewDeadlineDays`.
- Use `getExternalLinkAnswers(taskId)` to retrieve answers for the selected task. Preserve source identifiers and base quality judgments on the returned evidence.
- Use `markExternalLinkAnswers(taskId, answerCodes, result, reason)` only for the user's requested or confirmed marking action, following its current schema and restrictions. Report the actual result; never claim records changed without a successful response.
