---
name: survey-red-packet
description: Read and update WeJot survey red-packet configuration, question eligibility rules, delivery orders and balances, and review pending reward serials. Use when the user asks about survey red packets, recharge or payment handoff, or reward approval, and guide visual operations to the Web editor views.
---

# Survey Red Packets

Pass an explicit `surveyCode` to all five companion tools. The host conversation does not choose the questionnaire. Reply in the user's language. Preserve tool names, field names, enum values, IDs, and business data.

## Tool readiness and scope

Use the actual tool schemas and returned results. If a required tool is unavailable or returns an authentication error, explain the limitation and ask the user to complete WeJot login or authorization. Do not invent data.

Configuration and screening queries use the explicit survey's current persisted version; orders cover all its versions. Auditing additionally requires the exact `version` analyzed. For personal surveys, access follows the stable project creator. For team surveys, all active members may configure, view orders/balances and audit while content privacy is off; with privacy on, only the stable creator who is still an active member may do so. Version authors and resource-billing roles do not grant permission. Trust the backend authorization result.

## Read and update the real configuration

`getRedPacketSetting` reads the real configuration shared with the settings panel. `updateRedPacketSetting` writes that configuration; it is not an agent-only draft store. `totalAmountFen` and `packetCount` are specifically the next delivery draft, not the funded balance.

1. Read `getRedPacketSetting` first. Check the returned `surveyId`, existing values, `questionRulesValid`, and `questionRulesInvalidReason`.
2. Submit only the fields the user wants changed. Omitted or null fields keep the values read by the update tool; `false` and `0` are explicit changes. `questionRules=[]` explicitly removes every question condition. Do not clear conditions or change unrelated settings to make another change succeed.
3. After a successful update, use a separate `getRedPacketSetting` call to check the saved fields and rule validity. The update response itself is not an independent readback. If that query fails, report the successful save response and the failed verification separately; do not blindly repeat the write.
4. Distinguish configuration saved, rules valid, order paid, and reward received. They are different results.

Configuration can be inherited from an older version of the same questionnaire. Reads map question UUID suffixes to the requested version's numeric IDs; saving moves the applicable configuration row to the latest version. After question edits are persisted, re-query the screening questions and option values before changing their rules. These tools read Java's persisted questionnaire, so a read is not verification of an edit that exists only in a local package. Use the returned survey and question identities to identify the version actually read.

Configuration behavior:

- Money uses integer fen: 1 yuan = 100 fen. A nonzero delivery draft requires both a positive `totalAmountFen` and a positive `packetCount`. The backend checks their integer quotient against 100–20000 fen for both packet types.
- Both draft fields may be zero when any non-canceled order exists for the questionnaire, including pending-payment, finished, or refunded orders. That condition does not prove there are available funds. Without such an order, a complete draft is required, including when changing unrelated fields or turning red packets off. Explain a validation failure rather than inventing a draft amount.
- `packetType=LUCKY` selects random amounts; `FIXED` uses the integer quotient of the order principal and count. The backend does not reject a remainder. For example, 1000 fen / 3 produces a nominal fixed amount of 333 fen and can leave 1 fen undistributed. If the user requests exact equal division of the entire principal, explain a remainder and ask how to adjust the total or count. Do not silently round or replace either input.
- Actual allocation is constrained by remaining order funds, a minimum of 100 fen reserved for each remaining slot, and a maximum of 20000 fen for one reward. Do not promise that every fen of the principal will necessarily be distributed.
- Packet type, principal, count, and `auditEnabled` belong to the existing order's snapshot; changing configuration does not rewrite those order fields. Read orders when explaining an existing delivery.
- `winRate` accepts 1–100. Subsequent draws use the current questionnaire configuration, not the historical `winRate` shown on an order. A value of 100 removes the random probability rejection; it does not bypass eligibility, funds, or participation restrictions. Existing draw outcomes are retained.
- `auditEnabled` is copied into newly created orders. An existing order keeps its audit switch. A mismatch between the answer's IP and the draw IP can still force review even when that switch is off. Do not promise that disabling review guarantees every reward bypasses review.
- `auditAutoPassHours` accepts 1–168. Pending rewards are checked using their creation time plus the configured hours resolved for the reward's survey version, rather than a deadline frozen when the order was created. Shortening the applicable setting can make existing pending rewards eligible for automatic approval. Approval and payout are separate operations; do not promise receipt at the exact deadline.
- `validAnswerOnly=true` requires the stored response validity to be `VALID` when current eligibility is evaluated. This tool does not perform response-quality analysis itself.
- `senderNickname` sets the sender's displayed name. A blank configured name falls back to the questionnaire creator's available nickname/name/username; blank does not guarantee an empty display name.
- Saving `enabled=true` also makes the questionnaire require login. Saving `enabled=false` does not restore an earlier login setting. Keep the enable switch unchanged unless the user requests a change, and explain this side effect when enabling.
- Turning red packets off does not cancel paid orders, revoke already frozen eligible participation, or cancel existing rewards. Frozen eligible participation skips rechecking the current enable switch, response-validity switch, and question filter; it still needs an eligible order and passes the remaining participation checks. Reward review and payout do not re-run the current question filter or enable switch.

## Configure question eligibility

Before adding or changing `questionRules`, call `listRedPacketScreeningQuestions`. Only returned single-choice and multiple-choice questions are supported. Copy each `questionId` and `questionUuid`, and use `options[].value` for `optionIds`; never invent identifiers from question numbers, labels, HTML, or a previous version. One question can have at most one rule. Inconsistent ID/UUID pairs and references to another questionnaire are rejected.

Use `questionRelation=AND` for all conditions or `OR` for any condition, according to the user's intent. Empty rules mean no question filter. Send the intended relation explicitly; do not broaden the audience by clearing rules or changing AND to OR merely to pass validation.

Supported operators:

- Single choice: `EQ`, `NOT_EQ`, `NO_ANSWER`.
- Multiple choice: those three plus `ANY_OF`, `ALL_OF`, `NONE_OF`.
- `EQ` and `ANY_OF` match at least one specified selected value. `ALL_OF` requires every specified value to be selected, and allows additional selections.
- `NOT_EQ` and `NONE_OF` require at least one selected option and no specified value selected. They do not include unanswered questions.
- `NO_ANSWER` means no selected option records for that question and needs no option IDs. It does not distinguish intentional skipping, an unfinished response, or a missing structured write. It does not mean the respondent said nothing in a conversation.

`interviewQuestionnaire=true` is not a prohibition on question filtering. AI interviews can save structured single-choice and multiple-choice answers into the same selected-option storage used by this filter. Free-form conversation text is stored separately and is not itself a selected option. Use the tool's supported questions and actual values; do not infer stored selections from a transcript or summary. `questionRulesValid=true` establishes that the rules can be resolved, not that every response has completed and persisted its choices.

When `questionRulesValid=false`, report `questionRulesInvalidReason` and re-query current questions. Do not silently delete, replace, or loosen conditions. While `enabled=false`, saving can retain invalid rules and still return a successful save with invalidity reported. Enabling with invalid rules is rejected. Structural validity also does not prove that the selected conditions express the user's intended audience.

Responses linked to a sample task, or with an existing sample-reward record, are excluded from this red-packet eligibility flow. Do not promise that a matching question filter overrides that exclusion.

## Inspect delivery orders and balances

Use `listRedPacketOrders` for recorded deliveries across versions of the same questionnaire. Distinguish `PENDING_PAY`, `PAID`, `SENDING`, `FINISHED`, `CANCELED`, and `REFUNDED`. An empty list means no returned delivery orders, not a verified payment failure.

- `totalAmountFen` is the order principal. `channelFeeFen` is the channel fee, and `payableAmountFen` is the payable total. Do not equate all three with the amount available for rewards.
- A new unpaid order has zero `remainingFen`; its draft/principal is not funded balance.
- `remainingFen` is the unreserved amount on that order. A draw selects the latest order by ID among same-questionnaire `PAID`/`SENDING` orders with positive remaining funds and `sentCount < packetCount`. Do not describe the sum of every historical order's balance as the next draw's spendable pool.
- `sentCount` increases when a winning reward reserves funds and a slot, before review or transfer. It is not proof of payment or receipt. Rejection or terminal transfer failure can release that reservation and reduce the count.
- `claimedCount` increases when the transfer result is `SUCCESS` and the reward is first marked claimed. Approval, transfer acceptance, and waiting for recipient confirmation do not count as receipt.

## Review specified pending rewards

`auditRedPacket` requires `surveyCode`, exact positive `version`, and response `serials` from that analyzed version. These are display numbers, not answer database IDs, CSV row positions, question IDs or order numbers. Publishing a newer version does not change this target. Missing numbers are reported only within the specified version, never searched across versions. Do not omit or replace the analyzed version with the latest.

1. Obtain the user's exact target serials and intended approval or rejection. Do not audit merely to inspect or discover pending records.
2. Send `pass=true` for approval or `pass=false` for rejection explicitly. An omitted/null value defaults to approval.
3. Report the actual `auditedCount`, `passedCount`, `rejectedCount`, `notPendingSerials`, `notFoundSerials`, actual `surveyCode`/`version`, and message. `success=true` can accompany zero processed rewards; partial processing does not mean every requested serial was handled. Missing answers, missing rewards, and rewards no longer eligible for the pending transition can be unprocessed.
4. Only pending rewards that have not entered transfer can transition. Their order must be `PAID` or `SENDING`; other order states can reject the call. Report errors as errors rather than claiming a batch was completed.
5. Approval queues the existing payout flow; it does not itself call the transfer provider or confirm receipt. Rejection releases the reserved amount and slot back to the reward's active order; it is not a refund to the payer. Already processed serials are not newly reviewed again.

These five tools provide neither a pending-reward detail list nor response-content/quality analysis. The order list is not a review queue, and screening questions are not respondent records. Do not invent serials, pending status, or response evidence to justify a review.

## Web view handoff

The plugin does not embed the red-packet configuration panel, recharge flow, or order/balance UI. Those Web components exist in the `pages/chat` editor view (`view=editor`).

- To open the red-packet settings and recharge/order panel, obtain the authoritative `editor_url` with `getSurveyAssets(survey_code)` and append `openSetting=redPacket` while keeping all existing query parameters. The Web page requires both `surveyCode` and `surveyId`; open the URL directly in the host's built-in browser for the user; do not ask the user to open or copy the URL themselves. If no persisted `surveyId` is available, tell the user a persisted survey version is required before red-packet configuration can be opened on Web.
- `openSetting=redPacket` only opens the Web panel. It does not recharge, pay, refund, or change configuration.
- To guide visual review of pending rewards, open the same authoritative `editor_url` with `tab=stats` directly in the host's built-in browser and direct the user to the statistics data table's 红包审核 actions. Do not add `openSetting=redPacket` for that task and do not claim the review was performed automatically.
- Recharge, payment, refund, and receipt remain Web operations. Report only the tool results returned by the service; never claim that money was charged, refunded, or received because a page was opened.