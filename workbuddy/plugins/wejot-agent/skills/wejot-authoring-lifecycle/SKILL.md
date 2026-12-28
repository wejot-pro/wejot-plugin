---
name: wejot-authoring-lifecycle
description: Preserve the shared WeJot explicit-survey-code, pull, local-edit, version-check, upload, and publication lifecycle after the current host has connected the WeJot MCP server, including multi-survey switching and version conflicts.
---

# WeJot Authoring Lifecycle

Use this skill after the current host has loaded and authenticated the WeJot MCP server. Use it for project recovery, survey switching, version conflicts, locks, or submission failures. It defines the shared authoring lifecycle; installation and authentication belong to the current host adapter, while questionnaire content belongs to `survey-create` or `ai-interview-create`.

## Core state model

- A host conversation/workspace can operate **multiple independent surveys**. The survey is identified only by its explicit `surveyCode`; a conversation, session id, current editor, or most recently mentioned survey never selects the target. If the user has not identified the target survey and more than one survey could match, ask before writing.
- Keep three identities distinct: `surveyCode` (stable survey identity), exact remote `version`/`base_version` (persisted versions), and local draft files. Version `0` means a project with no persisted version yet.
- For a traditional survey, the latest remote artifact bundle is the persisted source of truth. For an AI interview, `question_schema_generate.json` is the only persisted authoring source promised by the service; HTML, CSS, and JS are derived local companions. A local draft is editable working state and is not published until an explicitly approved submission succeeds.
- `base_version` is the remote version from which the local draft was derived. Obtain it from `createOrOpenSurvey`/`getSurveyAssets`; never invent a local version counter or substitute another survey's version.
- Pull the latest version before editing. Immediately before submission, check the latest version again without overwriting the edited draft.
- A version mismatch is a merge problem, not a retry problem: preserve both versions, reconcile the substantive differences, then submit against the new baseline. A conflict never creates a version.
- Use the exact `editor_url` returned by the service as the authoritative Web editor entry. Do not construct an editor URL from scratch or change its origin, path, `surveyCode`, `surveyId`, or `view=editor`.

## Web view handoff

After the service returns an authoritative `editor_url`, task Skills may guide the user to an existing Web in-view component by adding only these documented query parameters while preserving the existing parameters. When guiding the user to view any of these Web components, open the URL directly in the host's built-in browser for the user; do not ask the user to open or copy the URL themselves. If the host's browser cannot open it, report that failure instead of claiming the page opened:

- `tab=stats` opens the statistics view, including the response data table with pending red-packet review actions.
- `tab=share` opens the Published/share view with ordinary share link, QR code, poster and sample-library actions.
- `tabKey=sample` selects the mobile Published page's sample-library tab; it does not replace `tab=share`.
- `openSetting=redPacket` opens the red-packet settings and recharge/order panel. The Web page requires both `surveyCode` and `surveyId`, so use it only when the authoritative `editor_url` already contains a persisted `surveyId`.

General survey settings has no dedicated query parameter to auto-open its panel. Open the authoritative `editor_url` directly in the host's built-in browser for the user, then ask the user to choose 设置 from the opened editor header. Do not invent query parameters for missing components or pages, do not construct URLs for the independent external-link task page before the frontend implements it, and do not claim a Web panel opened or refreshed automatically.

## Host-driven lifecycle

The host owns all service interaction. Skills and helper scripts may prepare or validate local artifacts, but they do not establish their own service connection.

1. Establish or reopen the survey project:
   - To create a new independent survey, call `createOrOpenSurvey` with `survey_code` omitted.
   - To open an existing survey, call `createOrOpenSurvey` with the explicit `survey_code`.
   - Retain the returned `surveyCode`, `version`, `base_version`, `kind`, bundle state, and `editor_url`.
2. Fetch current metadata and the artifact-bundle manifest with `getSurveyAssets(survey_code, version?)`:
   - Always pass the explicit target `survey_code`; pass `version` only for an exact version, otherwise omit it for the latest.
   - The response exposes `surveyCode`, `surveyId`, `version`, `base_version`, `kind`, `bundle` (`download_url`, `sha256`, `size_bytes`), `source_type`, `header_image`, and `editor_url`.
   - A zero-version project has `bundle=null` and `base_version=0`; do not treat this as a pull failure.
3. Let the host materialize the bundle in an available local workspace, verify its declared SHA-256 and byte size, and keep the returned `version` as `base_version` for the next submission.
   - Inspect `question_schema_generate.json` before judging the companion files.
   - For a traditional survey, treat missing or unexpectedly empty required artifacts as a pull failure.
   - If `survey.kind` is `AI_INTERVIEW`, treat the JSON as canonical. Empty CSS or JS is a normal service response, not data loss or a reason to reject the pull. Route the draft through `ai-interview-create` so its generator reconstructs HTML, CSS, and JS before preview, validation, or submission.
4. Edit and locally validate the draft in the target survey's workspace. Local writes and successful local validation do not imply publication.
5. Submit only after the user explicitly requests publication:
   - deterministically package exactly the required four artifacts;
   - compute the bundle SHA-256 as 64 lowercase hexadecimal characters and record the positive byte size;
   - call `prepareSubmitBundleUpload(survey_code, base_version, bundle_sha256, bundle_size_bytes)` with the same explicit target and baseline;
   - let the host upload the unchanged bundle using the returned PUT URL and headers;
   - call `submitSurveyArtifacts(survey_code, base_version, bundle_sha256, bundle_size_bytes, header_image?)` with the same target, baseline, hash and size. `header_image` is optional and submitted separately from the four-file ZIP; keep the HTML cover reference consistent with it.
   - Never pass `session_id` or a conversation id as the survey target. The same `survey_code` must be used for every publication step.
6. Treat `submitSurveyArtifacts.success=true` and the returned `persisted_version`/`version` as the publication boundary. If `version_conflict=true` or `error_code` is returned, report the conflict and reconcile; do not blindly retry. Fetch metadata afterward only to verify the result; do not overwrite the just-submitted local draft.
7. After successful publication, open that submission's `editor_url` directly in the host's built-in browser so the user can preview and edit the published version. Do not ask the user to open or copy the URL themselves. Follow the current host adapter for preview limitations. Do not reconstruct or replace the URL. If opening fails, report the handoff failure and the URL; do not submit again.

The Java service requires the bundle to contain exactly these basenames at archive root: `survey-unified-generate.html`, `survey-ui.css`, `survey-ui.js`, and `question_schema_generate.json`. HTML must reference `survey-ui.css` and `survey-ui.js`. The service validates the bundle during submission; there is no separate public artifact-validation tool. Local validators are therefore useful preflight checks, not substitutes for the submission gate.

## Multiple surveys in one host conversation

- Keep a separate local workspace/draft and `base_version` per `surveyCode`. Never let files or version baselines from survey A overwrite survey B.
- Before every read, edit, fetch, upload, or submit, state the explicit target `surveyCode`. The active editor or last opened survey is not an implicit target.
- When the user asks to switch surveys, call `createOrOpenSurvey`/`getSurveyAssets` for the new explicit code; preserve the previous survey's draft unless the user chooses to discard it.
- Never infer a survey from a session id, conversation title, local folder name, or current UI selection. If no code is known and multiple surveys could match, ask the user to choose before proceeding.

## Traditional survey versus voice interview

- Use `survey-create` for conventional respondent-driven questionnaires: standard or free-mode pages, fixed question cards, custom `GENERIC` components, branching, exams, and assessments.
- Use `ai-interview-create` when the request is an AI interview, voice interview, conversational interview, interview outline, or interview-style research. Its JSON is the only persisted authoring source promised by the service; the platform interview host owns voice/chat presentation, recording behavior, probing, and the interview runtime. Pulled CSS or JS may be empty and must be regenerated rather than repaired by hand.
- Both forms use the same explicit-survey-code/version lifecycle and the same four-artifact submission boundary. For AI interviews, that boundary contains the canonical JSON plus generated companions; it does not make those companions independent persisted sources. Do not turn an AI interview into a hand-built traditional HTML questionnaire.

## Failure handling

- Project missing or inaccessible: stop and report the affected explicit `surveyCode`; do not probe other projects or guess a replacement.
- Survey locked: check `getSurveySampleLock(surveyCode)` before publishing a new version when it is available; if locked, report the returned state/reason and stop. Do not bypass product locks. If the tool is unavailable, explain the limitation rather than assuming unlocked.
- Version conflict: fetch the latest metadata and bundle for the same `surveyCode`, preserve the local draft, reconcile, and submit again only after the merged result is understood. A conflict never creates another version.
- Invalid artifact or validation failure: fix the reported artifact/schema problems and retain the same `base_version` unless the remote version changed.
- Retryable transport or persistence failure: retry only the identical bundle within a bounded host workflow. Check current state before deciding another write is needed.
- Non-retryable persistence failure: stop and report it. Never claim a version was published without a successful service result.

Keep private transport and deployment implementation details outside skills and survey artifacts.
