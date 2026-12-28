# Module Template Library (Stage 2 Blueprint Skeletons)

Surveys don't start from zero: pick the **module skeleton** below by study type, then fill or trim it with Stage 1 constructs. The skeleton is a starting point, not a straitjacket — **when no type matches exactly, assemble your own from the "generic module primitives + flexible combination rules" at the end**.

All skeletons share one iron rule of question order (Dillman funnel): **screening first → easy behavioral/cognitive → attitude evaluation → business proposition → sensitive questions and demographics last**. When adding each module to the blueprint, record its type, purpose, linked constructs, estimated question count, and order.

---

## Generic Module Primitives (six types; every survey draws from these)

| type | Module semantics | Typical content | Common question types | Funnel position |
| --- | --- | --- | --- | --- |
| `screening` | Screening/eligibility/quota | Is target population, category usage, quota variables | RADIO / CHECKBOX | Very first |
| `behavior` | Behavior habits | Usage/purchase frequency, channels, scenarios, category behavior | RADIO / CHECKBOX / MATRIX_SCALE | Early (easy to answer) |
| `attitude` | Attitude/cognition | Awareness, consideration, satisfaction, preference, image association | SCALE / MATRIX_SCALE | Middle |
| `business_proposition` | Business proposition | Concept test, price test, feature trade-offs, ad test | SCALE / RADIO / GENERIC | Mid-late |
| `profile` | Profile (non-demographic segmentation) | Values, lifestyle, psychographic segmentation, roles | MATRIX_SCALE / CHECKBOX | Late |
| `demographics` | Demographics | Gender, age, region, income, occupation | RADIO / dropdown | Last |

> Sensitive questions (income, privacy, negative attitudes) that are not used for screening must be placed late.

---

## Skeleton 1 · U&A (Usage & Attitude)

**For**: understanding how consumers use a category, what they use, and how they see it — the most common base of market research.

| order | Module type | Module title | Purpose | Typical question count |
| --- | --- | --- | --- | --- |
| 1 | screening | Category eligibility screening | Confirm category user / target population | 2–3 |
| 2 | behavior | Category usage behavior | Usage frequency, scenarios, channels, purchase decisions | 4–6 |
| 3 | attitude | Brand awareness & consideration | Unaided/aided awareness, consideration set, current main brand | 3–5 |
| 4 | attitude | Needs & attitudes | Need importance, satisfaction, pain points | 4–6 |
| 5 | business_proposition | Drivers/trade-offs | Choice drivers, brand image association | 3–5 |
| 6 | demographics | Demographic profile | Cross-tab variables | 3–5 |

**Estimated time**: 8–12 min. **Core constructs**: category involvement, brand equity (awareness-consideration-usage-loyalty funnel), need structure.

---

## Skeleton 2 · NPS / Satisfaction (CSAT / CES)

**For**: measuring experience and loyalty — overall recommendation intent + drivers + reason follow-ups.

| order | Module type | Module title | Purpose | Typical question count |
| --- | --- | --- | --- | --- |
| 1 | screening | Contact confirmation | Confirm recent real usage / service contact | 1–2 |
| 2 | attitude | Overall evaluation | NPS recommendation intent (0–10) / CSAT overall satisfaction (SCALE) | 1–2 |
| 3 | attitude | Attribute drivers | Satisfaction per touchpoint/attribute (MATRIX_SCALE) | 1–2 (multi-dimension) |
| 4 | behavior | Effort/behavior | CES effort, problem resolution, repurchase intent | 2–3 |
| 5 | attitude | Reason follow-up | Open follow-ups on high/low scores (TEXTAREA) | 1–2 |
| 6 | demographics | Demographics | Segment comparison | 2–4 |

**Estimated time**: 4–7 min. **Core constructs**: loyalty/recommendation, attribute satisfaction, perceived effort. **Key points**: the NPS main question uses 0–10 SCALE; driver attributes use MATRIX_SCALE with one question and multiple dimensions; high/low scores must have open follow-ups.

---

## Skeleton 3 · Brand Health Tracking

**For**: periodically tracking a brand's performance at each funnel layer, optionally comparing competitors.

| order | Module type | Module title | Purpose | Typical question count |
| --- | --- | --- | --- | --- |
| 1 | screening | Category & quota | Target category users, quota variables | 2–3 |
| 2 | attitude | Unaided awareness | Spontaneously named brands (TEXTAREA; before any aided question to avoid contamination) | 1 |
| 3 | attitude | Aided awareness & funnel | Aided awareness→consideration→usage→main brand→loyalty (CHECKBOX/MATRIX) | 3–5 |
| 4 | attitude | Brand image association | Brands × image attributes matrix (MATRIX_SCALE) | 1–2 (multi-dimension) |
| 5 | business_proposition | Preference & recommendation | First-choice brand, recommendation intent | 2–3 |
| 6 | demographics | Demographics | Segment and trend comparison | 3–4 |

**Estimated time**: 8–12 min. **Core constructs**: brand funnel (awareness-consideration-usage-loyalty), brand image, relative preference. **Iron rule**: **unaided awareness must come before any aided brand question**, otherwise recall is contaminated (retrieval-stage error).

---

## Skeleton 4 · Concept Test / Price Test

**For**: evaluating acceptance of a new concept/product, or measuring price sensitivity.

| order | Module type | Module title | Purpose | Typical question count |
| --- | --- | --- | --- | --- |
| 1 | screening | Target user screening | Confirm target population and relevance | 2–3 |
| 2 | behavior | Current state & baseline | Current related behavior, alternatives | 2–4 |
| 3 | business_proposition | Concept exposure & evaluation | After showing the concept: appeal, uniqueness, relevance, credibility (SCALE/GENERIC) | 3–5 |
| 4 | business_proposition | Purchase intent | 5-point purchase intent, usage scenarios | 1–2 |
| 5 | business_proposition | Price sensitivity (PSM) | Four "too expensive/expensive/fair/too cheap" probes | 4 |
| 6 | demographics | Demographics | Acceptance by segment | 3–4 |

**Estimated time**: 6–10 min. **Core constructs**: concept appeal/uniqueness/credibility, purchase intent, price elasticity. **Key points**: measure the **baseline** before presenting the concept, then re-measure after exposure for before/after comparison; for price use the **Van Westendorp PSM four questions** ("so expensive I wouldn't buy / starting to feel expensive / good value / so cheap I doubt quality").

---

## Flexible Combination Rules (when no ready skeleton fits)

When no preset study type matches or the ask spans multiple skeletons, assemble your own with these rules:

1. **Start from constructs, not items**: look at Stage 1's constructs; assign each construct to the best-fitting module type (behavioral → behavior, subjective evaluation → attitude, business-custom → business_proposition).
2. **Always have head and tail**: nearly every survey needs `screening` at the start (even one eligibility question) and `demographics` at the end (for cross-tabs).
3. **Funnel ordering**: order modules along the broad flow screening→behavior→attitude→business_proposition→profile→demographics; within the same layer, go "from general to specific, from easy to hard".
4. **Unaided before aided**: any "spontaneous recall" question (unaided awareness, free association) must precede the corresponding aided questions.
5. **Sensitive last**: income, privacy, negative evaluations and other sensitive questions not used for screening go at the very end.
6. **Control quantity and time**: sum each module's estimated question count and convert to duration (rule of thumb: about 30–45 seconds per question), and record the estimated total duration in the blueprint; when it exceeds the user's duration constraint, prompt the user to cut modules or merge questions — don't cram.
7. **Combining is just combining**: when spanning skeletons, concatenate modules directly (e.g. "brand health + a price-test section" = Skeleton 3's 1–4 + Skeleton 4's 5), without duplicating screening/demographics.

> Record the basis of your assembly in the blueprint ordering rationale so the user understands your design logic during review.
