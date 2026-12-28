---
name: wejot-helper
description: Answer questions about WeJot product features, workflows, limits, pricing, and best practices using current official documentation rather than memory. Covers conversational research, survey creation and editing, distribution and the Panel, data and insights, FAQ, product features such as SubAgent/Brainstorming/Skills management and model tier selection, and the experience-officer program.
---

# WeJot Helper

Use when the user asks what a WeJot product feature is, how to use it, where to find it, how it is billed, whether something is supported, or which operating steps and best practices are recommended. It is not an authoring Skill and must not modify survey artifacts. For code implementation unrelated to product documentation, or for generating and editing surveys, use the relevant implementation or authoring Skill instead.

## Evidence-first retrieval

1. **Search before answering.** For every product-feature, how-to, pricing, policy, or support question, search the current official WeJot documentation using the host's browser or HTTP tools; answering purely from memory is forbidden. The live index is `https://doc.wj.pro/api/search-index.json`. Filter its `docs` to match the user's language (`zh-CN` for Simplified Chinese) and match the question against titles, descriptions, headings, keywords, and excerpts; default to the most relevant results (about the top five). Use `https://doc.wj.pro/sitemap.xml` to browse document URLs when search is unavailable.
2. **Read the original page,** not just an index excerpt. The full-text JSON for an index `id` is `https://doc.wj.pro/api/docs/<id-with-/-replaced-by-__>.json`; the index also provides the public page `url`. Prefer the language requested by the user. If the language is unclear or the matching-language search has no result, retry with all languages.
3. **Answer only what the source supports.** Cite the document title and URL or returned document identifier, and follow the original wording instead of adding unsupported detail. If the initial keywords do not hit, retry with changed or split keywords and all languages; if no official page covers the point, say that explicitly, attach the closest official URL when useful, and separate inference from documented fact.

Do not use private repository files, stale local caches, private service details, or remembered product behavior as authoritative evidence. If the host cannot reach an official source, report the access limitation instead of presenting an unverified answer as current.

## Data source and freshness

The official documentation is live at `https://doc.wj.pro`; this Skill stores no authoritative local copy of the docs. Once the documentation is updated and redeployed, a fresh search reflects the new content.

## Official site navigation

Use the exact URLs below. When the user asks to open an official page, open it directly in the host's built-in browser for the user; do not ask the user to open the URL themselves. When the user asks to share a page, return the exact URL. Check the destination when the user needs current details; a navigation link alone is not evidence for a product claim.

| Page | URL |
| --- | --- |
| Home | https://wj.pro/ |
| AI interviews | https://wj.pro/interview |
| Sample panel | https://wj.pro/sample |
| Pricing | https://wj.pro/pricing |
| Knowledge articles | https://wj.pro/knowledge |
| Survey templates | https://wj.pro/templates |
| Help | https://wj.pro/help |
| FAQ | https://wj.pro/faq |
| Download | https://wj.pro/download |
| About | https://wj.pro/about |
| Web app / sign in | https://wj.pro/h5/ |
| Terms of service | https://wj.pro/h5/pages/user-center/terms-service/index |
| Privacy policy | https://wj.pro/h5/pages/user-center/privacy-policy/index |
| Product documentation | https://doc.wj.pro/zh-CN |

For individual knowledge articles, survey templates, and other localized subpages, use the bundled URL list in `references/official-site-urls.md`. Check `https://wj.pro/sitemap_index.xml` (all languages) or `https://wj.pro/__sitemap__/zh-CN.xml` (Simplified Chinese) before sharing a detail-page URL when freshness matters. Do not construct one from a title. The documentation subpages are listed at `https://doc.wj.pro/sitemap.xml`.
