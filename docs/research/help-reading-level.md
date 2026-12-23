# The reading-level measure and limit for Help

Research for [#4301](https://github.com/markgoho/doula-cloud/issues/4301), part of the Help map [#4298](https://github.com/markgoho/doula-cloud/issues/4298). Every web source below was read on 2026-12-23. This is evidence and a recommendation, not a decision.

## Recommendation

| Item | Recommendation |
| --- | --- |
| Measure | Flesch-Kincaid Grade Level, computed over the prose of one page |
| Page limit | Grade **8.0** or lower fails nothing; above 8.0 fails the build |
| Sentence limit | **25 words**. A longer sentence or list item fails the build |
| Writing target (in the guidelines, not gated) | About grade 6, most sentences 20 words or fewer |
| Exempt words | **None** for the grade. Product nouns count as ordinary words |
| Reading Ease | Print it, do not gate on it. It uses the same two inputs |
| Per-sentence grade | Do not gate on it |

**Why a grade of 8.** Nielsen Norman Group says to aim at an 8th-grade level for a broad consumer audience ([NN/g, 2015](https://www.nngroup.com/articles/legibility-readability-comprehension/)). The three pages the ticket names score 5.4 to 7.0 today, so 8 passes all of them with room for a page heavy in product nouns. The UK Home Office goes lower, to a reading age of 9 (below), but a reading age and a formula grade do not map onto each other exactly, so it was not converted into the limit.

**Why 25 words.** GOV.UK says "Try to split up sentences that are over 25 words long" ([Clear language](https://guidance.publishing.service.gov.uk/writing-to-gov-uk-standards/writing-guidelines/clear-language/)). The gate makes "try" into "must", which is this note's choice. The CMS web-writing sheet says 30 words max ([Writing for the Web](https://www.cms.gov/files/document/writing-web.pdf)). A sentence limit is the more useful of the two gates: it names one line to fix, and a page average hides it (`/support` averages 14.0 words and holds a 40-word sentence).

### What fails the build, and what a reviewer judges

Fails the build:

- A Help page whose prose scores above grade 8.0. Apply only to a page with 100 words of prose or more; below that the average swings too far (the passages behind the formula averaged 170 words). The 100-word floor is this note's choice.
- A sentence or list item over 25 words. Override with `voice:ignore` and a reason on the line, as the other copy specs do.
- No override for the page grade: rewrite the page.

Left to the reviewer (the fresh agent on an automatic update, the founder on the first read):

- Choppy text. It scores better than good text (see below), so no formula catches it. Do not add a minimum sentence length.
- Sentences split only to pass the gate.
- Whether a long word is one the reader already uses, and whether a new term is explained.
- Order, headings that can be skimmed, steps as numbered lists, and whether the page matches the screen.
- Everything the Voice section of [the design brief](../design/brief.md#voice) and [copy review](../agents/copy-review.md) already ask.

A passing score is not evidence that a page is clear. The CDC says formulas "are inadequate to assess communication effectiveness" ([CDC Clear Communication Index](https://www.cdc.gov/ccindex/tool/index-different.html)).

## The formulas

Both use two ratios: words per sentence (W/S) and syllables per word (Sy/W).

- **Grade Level** = 0.39 × W/S + 11.8 × Sy/W − 15.59
- **Reading Ease** = 206.835 − 1.015 × W/S − 84.6 × Sy/W (higher is easier)

The Grade Level comes from Kincaid and others, *Derivation of New Readability Formulas*, Research Branch Report 8-75, February 1975 (DTIC ADA006655). DTIC and the University of Central Florida both refused an automated fetch, so it was read from a mirror of the University of Central Florida (STARS) edition, a [copy in an edX course](https://studio.edge.edx.org/assets/courseware/v1/22a06e3b2ca8b8a998d7eccd84080c47/asset-v1:KULeuvenX+BIOETHICSx+2021_T4+type@asset+block/Derivation_Of_New_Readability_Formulas__Automated_Readability_Ind.pdf). Table 3 gives the formula. That table prints the older Reading Ease constant as `.836 (syllables/100 words)`; the [`flesch` library](https://raw.githubusercontent.com/words/flesch/main/index.js) uses 84.6 × syllables per word, which is .846 × syllables per 100 words, and the 1948 paper itself was not read to settle it.

### What it was tested on

From the same report:

- 531 Navy enlisted personnel in four technical training schools, mostly new enlistees and recent high school graduates, tested in September and October 1974.
- 18 passages from Navy Rate Training Manuals, 3,067 words, mean 170 words.
- Comprehension measured by cloze test (every fifth word removed). A passage's grade was the reading grade at which half the readers scored 35 percent or better.
- The report says the recalculated formulas "are specifically for Navy use".

So it was not tested on software help, on screens, on lists, or on readers like a doula.

### Counting rules in the report

A hyphenated word or a contraction is one word. A period, question mark, exclamation point, and usually a semicolon or colon end a sentence; a fragment counts as a sentence. Syllables are counted as pronounced, including for numbers ("1918" is 4).

### Known failures

- **Choppy text scores well.** "Go to the tab. Tap the plus. Pick a day. Pick who. Tap save. It is done. You see it. So do they." scores grade −2.7, Reading Ease 119.3 (measured here). It says almost nothing.
- **Familiar long words score badly.** "Open the Engagement to see your postpartum invoices." scores grade 9.7. "Open the job to see your late bills." scores 0.8. Both have 8 words.
- **A very short line can score very high.** "Email hello@doula.cloud." scores grade 26.5. This is why the grade is gated on a page, not a sentence: 48 of 253 sentences on the seven pages measured below score above grade 9.
- **Meaning is not measured.** The formulas do not consider "audience, purpose, or the majority of communication characteristics" ([CDC](https://www.cdc.gov/ccindex/tool/index-different.html)).
- **Tools disagree.** Different syllable and sentence rules give different grades; the two counters below differ by 0.4 on `/support`.

## What the authorities recommend

| Source | Grade or age | Sentence length | On formulas |
| --- | --- | --- | --- |
| [GOV.UK, Clear language](https://guidance.publishing.service.gov.uk/writing-to-gov-uk-standards/writing-guidelines/clear-language/) | No figure on this page | Try to split over 25 words; paragraphs of 5 sentences or fewer | Silent |
| [GOV.UK blog, 2014](https://insidegovuk.blog.gov.uk/2014/08/04/sentence-length-why-25-words-is-our-limit/) | No figure found | 25-word limit, applied "consistent rather than uniform"; the post warns it may be out of date | Silent |
| [Home Office design manual](https://design.homeoffice.gov.uk/accessibility/written-content/readability) | Usually a maximum reading age of 9, even for specialists | Avoid long sentences | Lists checking tools |
| [digital.gov (plainlanguage.gov redirects here)](https://digital.gov/guides/plain-language/writing/clear-short) | No figure ([principles](https://digital.gov/guides/plain-language/principles) too) | One idea to a sentence; no number. Paragraphs of 150 words or fewer | Silent on the two pages read |
| [CDC](https://www.cdc.gov/ccindex/tool/index-different.html) | None | None on this page | Inadequate on their own |
| [CMS, Writing for the Web](https://www.cms.gov/files/document/writing-web.pdf) | None | 30 words max; headings 8 words max; paragraphs 2 to 3 sentences | Silent |
| [NN/g, 2015](https://www.nngroup.com/articles/legibility-readability-comprehension/) | 8th grade for a broad audience; about 12th for college graduates | No number | Only an approximation of what matters; test with users |
| [NN/g, 2005](https://www.nngroup.com/articles/writing-for-lower-literacy-users/) | 6th grade on landing pages, 8th elsewhere | No number | Not read for this |

No NIH page was read (see "What stays unknown").

Two books in the repo mention the subject, as evidence only (ADR-0041): [*Inclusive Design Patterns*](books/inclusive-design-patterns.md) calls Flesch-Kincaid "subjective and an early warning system only" (p. 91), and [*Design for Cognitive Bias*](books/design-for-cognitive-bias.md) reports a study using third-grade materials (pp. 18–20).

## How the repo's text scores today

### What was measured

A throwaway Bun script, not committed, read the `+page.svelte` source under `site/src/routes` as of commit `fd190e04b`. Seven pages were measured. Each is transcribed from a document in `docs/copy/`, so this measures that copy, without the documents' editorial notes, for seven of its 22 documents.

- **Text:** the content of `<p>` and `<li>` only. Comments, `<script>`, `<svelte:head>`, headings, page titles, and component props are left out. `{PRODUCT_NAME}` is replaced with "DoulaCloud"; tags are stripped.
- **Sentences:** a block end always ends one; inside a block, `.`, `!`, or `?` followed by a space. Semicolons and colons do not (a departure from the report that raises scores slightly).
- **Words:** split on spaces and slashes; hyphenated words and contractions are one word.
- **Syllables:** [`syllable`](https://github.com/words/syllable) 5.0.1, at least 1 per word, so a number counts 1. Product nouns are not exempted.

### Scores

| Page | Copy document | Words | Sentences | Words per sentence | Syllables per word | Grade | Reading Ease | Longest | Over 20 | Over 25 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `/support` | `support-page.md` | 433 | 31 | 14.0 | 1.45 | **7.0** | 69.8 | 40 | 6 | 3 |
| `/doula-on-call-schedule` (guide) | `doula-on-call-schedule.md` | 538 | 35 | 15.4 | 1.27 | **5.4** | 83.5 | 30 | 5 | 2 |
| `/contractor-doulas` (guide) | `contractor-doulas-page.md` | 538 | 45 | 12.0 | 1.40 | **5.6** | 76.4 | 22 | 2 | 0 |

For range, four more pages. These hold Svelte expressions the script read as words, so treat them as approximate:

| Page | Words | Grade | Reading Ease | Longest | Over 25 |
| --- | --- | --- | --- | --- | --- |
| `/` | 284 | 4.1 | 80.7 | 31 | 1 |
| `/pricing` | 371 | 3.7 | 86.1 | 19 | 0 |
| `/pay-per-client` | 310 | 4.0 | 84.5 | 22 | 0 |
| `/how-many-doulas` (a register count, not a how-to) | 672 | 9.8 | 53.5 | 33 (includes an `{#if}` block) | 4 |

All seven together: grade 5.9, 12.4 words per sentence, 253 sentences, 10 over 25 words, 26 over 20.

The proposed gates on the three named pages: all pass the grade; `/support` would fail 3 sentences and the on-call guide 2. Help is new text, so nothing existing has to change, and these gates are for Help only.

## Computing it in a spec

### Library or short function

| Package | Version | What it does | Note |
| --- | --- | --- | --- |
| [`syllable`](https://github.com/words/syllable) | 5.0.1 | Estimates syllables in an English word | MIT, ESM, depends on `pluralize` and `normalize-strings` |
| [`flesch-kincaid`](https://github.com/words/flesch-kincaid) | 2.0.1 | The formula only, from three counts ([source](https://raw.githubusercontent.com/words/flesch-kincaid/main/index.js)) | One line; not worth a dependency |
| `text-readability` (npm registry) | 1.1.1 | Depends on `syllable` and `pluralize` | ISC; source not read |

Versions are from `npm view`. **Recommendation:** add `syllable` as a development dependency when the spec is built, and write the formula in the spec. This research added nothing to the repo.

A short hand-written counter (vowel groups with English adjustments) was compared against it:

- On the 396 distinct words of the three named pages the two disagreed on 29. Checked by hand, the library was right on 25, the short function on 3 ("charge", "charged", "else"), and "every" can be said either way.
- On a sample of every 8th distinct word (50 words), the library was right on 48 and the short function on 46. The library missed "reaches" and "charged"; the function missed "reaches", "clients", "whole", and "practice-management".
- On the three named pages the grades differed by at most 0.4 (`/support` 6.6 against 7.0); on `/how-many-doulas` by 0.5.

The library is an estimate too. Its count for "engagement" (3) is right; its count for "reaches" (1) is wrong.

### Headings, lists, and product nouns

- **Headings and titles:** leave out. They are fragments that pull words per sentence down and hide long sentences. A reviewer judges them.
- **Lists:** each `<li>` is its own sentence, as the report counts a fragment. A lead-in ending in a colon is its own block. A list of one-word items lowers the average, one more reason to keep the sentence limit.
- **Captions and alt text:** count captions; leave out alt text.
- **Screen names and button labels:** count them like any word.
- **Where to read from:** the built (prerendered) HTML of the Help pages is safer than Svelte source, which can hold expressions the script reads as words. The existing copy specs in `app/src/lib` read source; this is for the build to decide.

### Why no exempt list

The candidates were DoulaCloud, doula, postpartum, Engagement, Practice, Credit, invoice, contractor, client, and calculator. Counting each as one syllable moves the grade on the three named pages to 5.3, 4.6, and 3.5, a drop of up to about 2 grades (measured with the short function, which scored 6.6, 5.4, and 5.4 without the exemption). That makes the number impossible to compare with any published target, gives an automatic update a list to hide behind, and is not needed: every named page passes 8.0 without it. If a real Help page fails only because of these nouns, raise the question then.

## What stays unknown

- Whether doulas understand a page that passes. Only testing with them shows it.
- A current GOV.UK page stating a reading age of 9. The one reached does not; the figure here is the Home Office's.
- NIH's current figure: nih.gov refused the fetch. A search result reported an older NIH figure of grade 4 to 8, not confirmed on a page read here.
- MedlinePlus's figure: its writing guide returned "not found", and its [assessment tool](https://medlineplus.gov/pdf/HealthEducationMaterialsAssessmentTool.pdf) gave no grade or formula match. Search results report grade 7 to 8, not confirmed.
- The other 15 documents in `docs/copy/`, among them the comparison, legal, and calculator pages, were not measured.
- CMS Toolkit Part 7, the CMS caution on formulas: its PDF was not reached.
- Flesch's 1948 paper, and so what Reading Ease was tested on and which constant is original.
- How the formulas behave on text that is mostly numbered steps with screenshots. No Help page exists yet. Check the two limits against the first pages written and change them if they refuse good text.
