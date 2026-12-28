# Single-Item Quality Self-Check Checklist (Tourangeau's Four Cognitive Stages)

In Stage 3, run every written item through the four stages below and record `ok` or `risk:<specific issue>` for each stage in the item's design notes or the durable design record. If any stage hits a risk, revise the item — don't leave it to review. The four stages correspond to a respondent's cognitive process when answering a question: comprehension → retrieval → judgment → response.

---

## ① Comprehension — can the respondent accurately read what the question is asking

- [ ] **No double-barreled wording**: one question asks one thing only. ✗ "Are you satisfied with the price and the quality" → split into two.
- [ ] **No double negatives**: ✗ "Do you not think prices shouldn't rise" → state positively.
- [ ] **No jargon/abbreviations/internal terms**: use the target population's everyday language; explain necessary terms in `description`.
- [ ] **Clear concept boundaries**: time range ("in the past month" not "usually"), subject scope ("your company" vs "you personally") explicit.
- [ ] **Stem not overloaded**: readable in one breath; move long premises to `description`.

## ② Retrieval — can the respondent pull out the needed information

- [ ] **Within memory span**: don't ask exact counts of frequent low-stakes behaviors (✗ "how many bottles did you drink last year"); use frequency ranges or "most recent time".
- [ ] **No overly precise recall required**: prefer ranges/scales over exact numbers.
- [ ] **Provide retrieval cues**: give scenario/time anchors when needed.
- [ ] **Unaided before aided**: spontaneous-recall items (unaided awareness) must precede aided option questions to avoid options contaminating memory.

## ③ Judgment — is the respondent steered when forming the internal answer

- [ ] **No leading wording**: the stem takes no position and doesn't hint at the "right" answer. ✗ "Many people think X is great, what about you?"
- [ ] **Guard against social desirability**: for sensitive/moral/privacy topics, use neutral wording, third person, or an anonymity promise; place late.
- [ ] **No false premises**: don't assume the respondent necessarily has some experience/opinion (first screen or provide an "not applicable" fallback).
- [ ] **Avoid straightlining**: in long matrix questions, interleave reverse-worded items or grouping so respondents don't click the same column throughout.

## ④ Response — can the internal answer map accurately onto the given options

- [ ] **Mutually exclusive options**: ✗ age "20–30 / 30–40" overlaps → change to "20–29 / 30–39".
- [ ] **Exhaustive options**: add "Other (please specify)", "None of the above", "Not applicable" when needed.
- [ ] **Balanced scales**: symmetric positive/negative endpoints (equal numbers of positive/negative steps), consistent treatment of the midpoint.
- [ ] **Clear scale anchors**: endpoints (and necessary midpoints) have explicit text labels, not just numbers.
- [ ] **Question type matches measurement purpose**: don't mix single vs multiple choice; use SCALE for degrees, MATRIX_SCALE for multi-dimensional evaluation, TEXTAREA for open reasons.
- [ ] **Restrained required flags**: be careful making sensitive questions required, to avoid forcing random answers or dropouts.

---

## Cognitive-check record example

```text
Comprehension: ok
Retrieval: risk: original 'purchase count in the past year' exceeded memory span; changed to a frequency range
Judgment: ok
Response: risk: original age options overlapped; changed to non-overlapping ranges
```

> After revising, keep the `risk:` record as a trace of what was fixed, so Stage 4 review can re-check and the user can understand each item's design considerations.
