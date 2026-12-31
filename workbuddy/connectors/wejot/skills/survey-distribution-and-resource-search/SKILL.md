---
name: survey-distribution-and-resource-search
description: Find personal-workspace surveys, conversations, or Agent-exported files by name, and obtain an ordinary survey answer link plus QR code. Use for name lookup or sharing a personal survey; guide AI interview unlock/upgrade and full poster operations to the Web share view.
---

# Survey Distribution and Resource Search

Use authenticated MCP tools; never pass or invent a user, team, or session ID. Both tools currently support only the current user's personal space; explain that team surveys and team workspace search are unavailable if asked.

## Distribution materials

`getDistributionMaterials(surveyCode)` returns `answerUrl` and `qrCodeImageUrl` for a personal survey. Return both as given; the link follows the latest content by survey code. It does not publish, change collection controls, pay for samples, reserve interview minutes, or generate a complete poster.

Report `success=false` errors honestly. For AI interviews, relay `interviewBalance` (status, available minutes, minutes per response). If `feature_not_unlocked` is returned or the balance status is `INSUFFICIENT`/`LOW`, explain that the plugin cannot unlock, recharge, or purchase; open `editor_url + tab=share` in the host's built-in browser and guide the user to the share view's unlock/upgrade prompt. For a complete poster or other share actions, use the Web share view below. External-link task placeholders use `external-survey-distribution`, not this tool.

## Resource search

`searchWorkspaceResources(resourceType, keyword?, pageNum?, pageSize?)` searches saved names in the current user's personal workspace. `resourceType` is `CONVERSATION`, `FILE`, or `SURVEY`; `FILE` means registered Agent exports only. It matches saved names only, not messages, questions, or file contents. Start at `pageNum=1`; default `pageSize=20`, maximum 20; while `hasMore=true`, continue with the next page and deduplicate conversations by `conversationUrl`, files by `fileId`, and surveys by `surveyCode`. Results have no `total`. Every item includes `createdAt` and `updatedAt` (ISO-8601 UTC), and results are sorted newest first by updated time.

- `CONVERSATION` results contain `name` and the authoritative `conversationUrl`. Open that URL directly in the host's built-in browser for the user. Do not display, request, or invent a separate `conversationId`.
- `SURVEY` ordinary/AI interview results contain `surveyCode`, `version`, `surveyKind`, and the authoritative `editorUrl`, but no `surveyId`. Open `editorUrl` directly in the host's built-in browser; do not call `getSurveyAssets` merely to obtain an edit entry. When `canOpenConversation=true`, `conversationUrl` is the visible source conversation link and may be used to locate that chat; never fabricate a source conversation.
- External-link placeholder results contain `externalTaskId` and no `editorUrl`. Never show `externalTaskId` directly to the user. Only when the user asks to open the task page, pass it to `getExternalLinkTaskPageUrl(externalTaskId)` and open the returned task-page URL in the host's built-in browser.
- `FILE` results contain `fileId`, `name`, `originalName`, `contentType`, and `downloadUrl` when provided. `conversationId` and `conversationName` are source information available only when `canOpenConversation=true`; FILE results do not include `conversationUrl`.
- If names are ambiguous, ask which resource the user means. Search itself does not grant copying, QR distribution, or an edit URL for files.

## Web share view

For full poster/share actions, call `getSurveyAssets(survey_code)`, append `tab=share` to its authoritative `editor_url` (mobile `tabKey=sample` selects the sample library), and open it in the host's built-in browser. Do not ask the user to open the URL. Do not claim that a page opened, a link was shared, or a poster was published unless the host or user confirms it.