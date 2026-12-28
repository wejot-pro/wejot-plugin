# General Text Analysis

Use this flow for open-ended feedback outside the specialized consumer-VOC loop.

## 1. Define the plan

Persist an analysis plan containing:

- source and stable identifier;
- text and context fields;
- population, language, time range, filters, and sampling decision;
- requested outputs such as sentiment, theme, subtheme, need, pain point, severity, intent, feature, journey stage, and evidence;
- allowed labels, definitions, unknown/other handling, confidence scale, and output schema.

Run a small representative pilot before full processing. Revise overlapping, ambiguous, or unusable labels and then freeze the shared frame for all batches.

## 2. Prepare and size the data

Normalize only the fields required for analysis while retaining stable identifiers and an untouched original source. Profile row count, empty text, duplicates, languages, source groups, dates, and text-length distribution.

Apply volume-based handling before partitioning:

- Up to 200 rows: normal volume; use batches of about 50 rows.
- 200 to 1,000 rows: tell the user that token cost and analysis time will rise materially and obtain confirmation before continuing with unchanged batch size.
- More than 1,000 rows: strongly recommend one of the following, in order: a representative random sample of about 500 rows; a stratified sample across important time, channel, product, region, or customer groups; a user-defined filter; or larger batches. If the user insists on full analysis, obtain a second explicit confirmation and raise the batch size to about 100 rows.

Explain the coverage and inference trade-off. Sampling or filtering must happen before partitioning and the selected population recorded. The coordinating agent prepares the plan, partitions and accepts/merges results; it must not serially classify batch rows itself or put raw source text into worker task descriptions.

## 3. Partition and analyze

Create bounded batch artifacts. Each semantic worker receives only the relevant batch reference, shared coding definitions, required output reference, and schema—not raw data embedded in the task description.

Each output row must retain the source identifier and contain structured labels, confidence, and concise evidence. Semantic classification must read the text in context; keywords may support retrieval or consistency checks but cannot substitute for judgment.

Use independent workers in parallel when available. Otherwise process the same persisted batches sequentially without changing the coding frame between batches.

## 4. Accept batch outputs

Validate each batch for:

- required columns and standard comma-delimited serialization;
- all original input columns retained and source identifiers unchanged in content and order;
- unique and complete source identifiers, with input/output row reconciliation;
- allowed labels, with enum dimensions selecting exactly one legal value rather than joining several values; if text covers multiple topics, choose the most central one;
- score or numeric ranges and boolean values within their allowed domain;
- nonempty evidence where required.

Retry only failed batches. After two unsuccessful attempts, use a controlled fallback for that batch or disclose the missing coverage; do not discard it silently.

## 5. Merge and synthesize

Merge accepted rows deterministically and recompute counts from the merged artifact. Distinguish frequency from severity and descriptive association from causation. Inspect low-confidence cases, rare but high-impact issues, and disagreements between batches.

The final output must state population and sample scope, coding definitions, processed coverage, counts or proportions with denominators, representative permitted evidence or paraphrases, uncertainty, limitations, and actionable follow-up questions.
