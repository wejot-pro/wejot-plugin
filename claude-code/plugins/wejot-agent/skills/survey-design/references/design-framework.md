# Survey Design Methodology Framework (Authoritative Basis)

This file describes the five widely accepted frameworks underpinning the survey-design skill: what they are, their sources, and how they map to this skill's concrete steps. **When explaining to the user "why designed this way", cite the basis here — don't fabricate.** How the five relate:

- **TSE** is the top-level quality goal (which errors to minimize);
- **Construct operationalization** solves the "research question → items" conversion (Stage 1);
- **Market research module structure** provides the survey skeleton and module library (Stage 2);
- **Dillman's question-order funnel** decides module/item ordering (Stage 2);
- **Tourangeau's four cognitive stages** is the yardstick for single-question quality (Stage 3).

---

## Pillar 1 · Total Survey Error (TSE)

**Core idea**: a survey's total error comes from two chains — the **measurement side** (construct → measurement → response → editing) and the **representation side** (coverage → sampling → nonresponse → adjustment). The most relevant to survey design on the measurement side is **specification error**: *error that occurs when the concept implied by a question differs from the concept that should have been measured*; TSE calls the "gap between concept and measurement" **validity**, borrowed from psychometric true-score theory.

**Guidance for this skill**: every design decision should target "reducing one identifiable error". Especially from Stage 0 → Stage 1, you must first clarify the research question and then operationalize it into constructs; otherwise specification error is planted from the start — however pretty the items, you'd be measuring the wrong thing.

**Sources**: Groves & Lyberg, *Total Survey Error: Past, Present, and Future*, Public Opinion Quarterly 74(5), 2010; Groves et al., *Survey Methodology* (Wiley).
- https://academic.oup.com/poq/article/74/5/849/1817502
- https://academic.oup.com/poq/article/74/5/817/1815551

---

## Pillar 2 · Construct Operationalization (Conceptualization → Operationalization)

**Core idea**: from an abstract research question to answerable items runs a chain: **research question → construct → dimension → indicator → item**. A construct is the abstract concept to measure (e.g. "brand loyalty"); a dimension is a decomposable facet of the construct (e.g. behavioral loyalty / attitudinal loyalty); an indicator is the observable manifestation under each dimension (e.g. repurchase frequency, recommendation willingness); indicators are what directly correspond to items. This chain is the survey-level operational cure for TSE "specification error".

**Guidance for this skill**: this is the whole of **Stage 1**, and the methodological answer to professional users' complaint "items cannot be generated out of thin air" — items are not written on a whim; they are derived along the chain from constructs. Criterion: every confirmed research objective in the design record must be covered by at least one construct, and every drafted question must trace back to the indicator it measures.

**Sources**: psychometric true-score theory and TSE's specification error / validity discussion (same as Pillar 1); classic construct-validity work Cronbach & Meehl, *Construct Validity in Psychological Tests*, 1955.

---

## Pillar 3 · Tourangeau's Four Cognitive Stages (CASM question-answering model)

**Core idea**: a respondent passes through four cognitive stages when answering a question; trouble at any stage contaminates the data:

1. **Comprehension**: understanding what the question is asking (wording, concepts, context).
2. **Retrieval**: pulling relevant experiences, facts, and opinions from memory.
3. **Judgment**: synthesizing, estimating, and integrating retrieved information into an internal answer.
4. **Response**: mapping the internal answer onto the given options/scales (and possibly editing it).

Empirical findings: respondents' most common difficulty arises first at **comprehension**, then **retrieval**. This model stems from the CASM (Cognitive Aspects of Survey Methodology) movement that emerged in the 1980s and is the theoretical basis of cognitive interviewing and survey pretesting.

**Guidance for this skill**: this is the self-check yardstick for each item in **Stage 3**; record the comprehension, retrieval, judgment, and response check with the drafted item or in the durable design notes. Common risk points are in `item-quality-checklist.md`: comprehension (double negatives, jargon, double-barreled), retrieval (beyond memory span, demanding precise recall), judgment (leading, social desirability), response (unbalanced scales, non-exclusive/non-exhaustive options).

**Sources**: Tourangeau, Rips & Rasinski, *The Psychology of Survey Response* (Cambridge University Press, 2000); CASM movement overview.
- https://nces.ed.gov/FCSM/pdf/2003FCSM_Esposito.pdf

---

## Pillar 4 · Dillman's Question-Order Funnel (Tailored Design Method)

**Core idea**: the ordering of a survey directly affects completion rate and data quality. Tailored Design practice: **put easy, non-sensitive questions first to build engagement; group related questions together; put sensitive and demographic questions last**. The underlying logic is "lower response cost, raise benefits, build trust" — respondents who have already invested time and effort become more willing to answer sensitive/demographic questions later. This is the "funnel" ordering: **screening → easy behavioral/cognitive → attitude evaluation → sensitive and demographics last**.

**Guidance for this skill**: this is the rule for ordering the modules in **Stage 2**, with the rationale recorded in the blueprint. Combined with ESOMAR practice: if a sensitive question is not used for screening, always place it at the end of the survey to avoid repeated interruptions and friction.

**Sources**: Dillman, Smyth & Christian, *Internet, Mail, and Mixed-Mode Surveys: The Tailored Design Method* (Wiley, 4th ed. 2014).
- https://www.une.edu/sites/default/files/Microsoft-Word-Guiding-Principles-for-Mail-and-Internet-Surveys_8-3.pdf

---

## Pillar 5 · Market Research Module Structure (ESOMAR practice)

**Core idea**: a mature market research survey is not a string of isolated questions but is assembled from standardized **modules**, following a common flow: **screening → behavior/attitude → demographics last**. The five content types that recur in market research: screening, purchase/usage habits, needs, purchase intent, price. Common modules:

- **Screening**: confirming whether a respondent matches the target population (eligibility/quotas).
- **Profile / demographics**: demographic and classification variables for cross-tabs and segmentation; unless used for screening, **place at the end**.
- **Behavior**: usage/purchase frequency, channels, category behavior — relatively easy to answer, placed early.
- **Attitude**: subjective evaluations such as awareness, consideration, satisfaction, preference.
- **Business proposition**: custom modules strongly tied to the current business question (concept test, price test, feature trade-offs, etc.).

**Guidance for this skill**: this is the source of the modular blueprint in **Stage 2**; pick the matching module skeleton by study type in `module-templates.md`. It directly answers professional users' feedback — providing "fixed profile modules, behavior-habit modules, and business-proposition-related modules" so they don't start from zero.

**Sources**: ESOMAR (European Society for Opinion and Market Research) codes and guidelines plus global market research reports; common practice of market research survey structure.
- https://esomar.org/codes-and-guidelines
- https://www.intotheminds.com/blog/en/market-research-survey/
