# Copy review: every line on the site is checked by an agent before it merges, and read aloud after

**Dated 2026-12-06. Decided by the founder the same day and recorded as [ADR-0068](../adr/0068-site-copy-is-reviewed-by-an-agent-that-did-not-write-it-and-read-aloud-by-the-founder.md). Changed 2026-12-24: the merge does not wait for the founder's read-aloud.**

The founder asked for this on 2026-12-06 ([#868](https://github.com/markgoho/doula-cloud/issues/868)): "I want us to leverage our library of written guidance about copywriting to ensure all copy we put on the site has gone through a review process to 'De-AI-ify' it."

Most of the site's copy is drafted by an agent. Copy drafted by an agent has habits a reader learns to spot, and a doula who spots them stops believing a person wrote to her. The founder signs every page in the first person ([`brand.md`](../marketing/brand.md)), so a line that sounds generated is a line that says something false about who is speaking.

## What it covers

- Every line a person reads under `site/src`.
- The documents that copy is transcribed from: the sentences fixed in [`docs/marketing/message.md`](../marketing/message.md) and the page copy under `docs/copy/`.

It does not cover the text of the Terms of Service, the Privacy Policy, or the refund section of the support page. Those sentences do legal work ([`support-page.md`](../copy/support-page.md)) and are changed only on their own tickets.

It does not cover an answer the Q&A writes at `/ask`, which exists only once a visitor asks ([ADR-0085](../adr/0085-the-qa-answers-a-doula-who-is-deciding-from-published-words-only-and-hello-stays-a-persons.md)). It does cover the facts file those answers draw on (`docs/copy/qa-facts.md`), the page's own words, the fixed lines and the questions to press.

It does not cover Help, at `/help` ([ADR-0087](../adr/0087-help-explains-the-staff-app-to-one-reader-at-a-time-and-a-daily-run-keeps-it-true.md)). Help has its own writing rules, its own machine checks and its own fresh reviewer, who is given the pictures and the code as well as the words. The founder does not have to read it aloud, and a pull request for it lists no unread lines.

The app's copy has its own gates: the Voice section of [the design brief](../design/brief.md#voice), the `copy.*.usage.spec.ts` specs, and [the experience review](experience-review.md). This review adds nothing to them.

## 1. The two passes

A change to covered copy goes through both, in this order.

**Pass one: a reviewer that did not write it.** Spawn a fresh agent. Give it the copy and this file, and nothing else: no ticket, no conversation, no reason for any line. A reviewer that knows why a line was written reads the reason into it. It reports each finding as the line, the check it fails (by its number below), and why. It may offer one plainer version of a line. It does not rewrite the page.

**Beside pass one: the site's readers read the page cold.** When a pull request changes what a page of the site says, run the read in [`docs/readers`](../readers/README.md) on the changed page and check each thing the readers couldn't find, didn't believe or misread against the page and the app. Fix what is wrong or missing, and leave the rest. It never holds up a merge: if it can't run, say so in the record and go on. A typo, a date or a price printed from the Terms doesn't need one.

**Pass two: the founder reads it aloud, after the merge.** The pull request auto-merges when its checks pass, like any other. Do not hold it for this pass, and do not ask the founder to read the copy or approve the merge first. He reads every line as he would say it to a doula across a table, and strikes or rewords what he would not say. This is Voice rule 6 applied to the site. His word on a line is final, and it outranks pass one in both directions: he may keep a line pass one flagged, and strike one it passed. What he strikes or rewords is changed in a new pull request.

**The record.** The pull request that lands the copy carries a section headed "Copy review" with pass one's findings and what was done about each, what the readers raised and what was done about it, and lists the lines the founder has not read aloud yet. Write the section before you queue the merge.

Pass one finds the patterns a list can name. It cannot tell whether a line sounds like the founder. Only pass two can, and that is why it still happens.

## 2. The page before the lines

Decided 2026-12-25 ([ADR-0088](../adr/0088-a-site-page-starts-with-the-readers-problem-in-words-doulas-share.md)). Pass one answers these four first, about the page as a whole. A "no" is a finding, and it comes before any finding about a line. The page's copy document names the reader and where the page starts; give the reviewer those two facts with the copy.

| # | The question |
|---|---|
| P1 | Does the first screen meet that reader where the reader is, with the problem or the promise and not the product's features? |
| P2 | Does the page do one job, with one thing to press? |
| P3 | Does each part follow from the one before, and does the page lead somewhere next? |
| P4 | Is the reader's last worry settled beside the thing to press? |

Then it reads the page once for each of these, one at a time: is it clear; does it sound like one person talking; so what, for the reader; is it proved; is it specific; would the reader feel it; is anything left that makes pressing the button a risk. A finding is about truth, law, voice or one of these. "I don't like it" is not a finding.

## 3. What is already a rule

These are recorded decisions. Pass one checks each, and a failure is a finding with no judgment needed.

| # | The check | The record |
|---|---|---|
| R1 | No pronoun for a doula or a Client. "You" and "your" for the reader | Voice rules 1 and 4; `brand.md` |
| R2 | "I", never "we". Contractions | `brand.md` |
| R3 | No adjective about the product: "easy", "simple", "secure", "powerful", "the best", or any other | [ADR-0047](../adr/0047-a-doula-sees-what-moves-her-and-her-own-words-do-the-moving.md) |
| R4 | No "the first", "unlike" or "all in one". "One place" only beside what is in it. "The only" only for one fact, with the day it was checked in the copy document | [ADR-0048](../adr/0048-nothing-holds-a-practice-here-but-the-next-family.md); ADR-0088 |
| R5 | Nothing shaped like a deadline or a limit | ADR-0047 |
| R6 | A problem on the page is one many doulas describe, in our own sentences. Nothing is set out as a quotation, and nothing could identify a person, unless that person agreed. No line blames or shames the reader | [ADR-0045](../adr/0045-a-doula-is-heard-before-she-is-chosen.md); ADR-0047; ADR-0088 |
| R7 | No claim the product on trunk cannot show. What is missing is said | `brand.md`; `message.md` |
| R8 | A label has no sentence under it, or one short line | Voice rule 5 |
| R9 | A sentence fixed in `message.md` appears word for word, or not at all | `message.md` |
| R10 | The price is printed from `creditPrice`, never typed | [#1841](https://github.com/markgoho/doula-cloud/issues/1841) |
| R11 | DoulaCloud, one word. "Sign in", never "log in" | [ADR-0050](../adr/0050-the-product-is-named-doulacloud-one-word.md); Voice rule 9 |
| R12 | Every sentence has been cut: no word stays that the sentence reads the same without. This is about a sentence, not the length of a page | ADR-0068 |
| R13 | The headline carries the reader's problem or the promise. The `<title>` and the first screen say plainly that this is doula software | ADR-0068; ADR-0088 |
| R14 | No inside language. "Credit", "Engagement" and "Practice" have plain words beside them the first time they appear on a page | ADR-0068 |
| R15 | Short words, short sentences, active verbs | ADR-0068 |
| R16 | Specific, not vague: a thing that can be pictured or counted. A number has a source, and there is no count of users (ADR-0044) | ADR-0068 |
| R17 | One idea to a section | ADR-0068 |
| R18 | Clear, not clever | ADR-0068 |
| R19 | Every section has a heading a person skimming could read alone | ADR-0068 |

## 4. The tells

This list is not from a book and not from a recorded decision. It is a working list of the habits that mark copy as generated, written by the agent that drafted this file. One entry has a record behind it: Voice rule 6 already names T1's example as a sentence that is not product copy.

A tell is a **flag, not a failure**. Pass one reports every one it finds, and the founder rules on each in pass two. Some true sentences have one of these shapes.

| # | The tell | What it looks like |
|---|---|---|
| T1 | The line that sounds like a slogan | A short sentence built to be quoted, often the last in its paragraph: "Nothing holds a Practice here but the next family" |
| T2 | "Not this, but that" | "It's not a tool, it's a partner." "More than software." A contrast is kept only when the thing denied is something the reader does expect, as in "not each month" |
| T3 | Things in threes | Three adjectives, three verbs or three fragments in a row, where the count is there for rhythm and one or two would say it |
| T4 | A run of fragments | "Chasing a signature. Remembering who is due. Working out what you're owed." |
| T5 | The colon that reveals | "The result: fewer late nights." "Here's the thing:" |
| T6 | The dash that adds a thought | A sentence with a dash in the middle, where a person talking would have stopped and started again |
| T7 | A question the copy then answers | "Tired of spreadsheets? So were we." |
| T8 | Words nobody says aloud | seamless, streamline, empower, elevate, effortless, unlock, robust, leverage, tailored, journey, hassle, game-changer, "peace of mind", "take control", "focus on what matters" |
| T9 | Words that only add weight | truly, really, simply, just, actually, very, "designed to", "built for", "helps you to" |
| T10 | "Whether you're X or Y" | Any sentence that opens by listing who the reader might be |
| T11 | Two halves that mirror each other | "You do the caring. We do the paperwork." |
| T12 | Abstract nouns where a verb would do | "the management of your client relationships" for "keeping track of your clients" |
| T13 | A sentence nobody would miss | Delete it. If the paragraph says the same thing, it stays deleted |

**The sentences fixed on 2026-12-06 have not been through this review**, and some carry tells. "You pay for each client, not each month" is T2. "It's open." is T1. The post's intro has T5's colon. Each may be right as it stands. That is pass two's to say, the first time the site's copy is reviewed.

### Lines the founder struck as generated

In pass two the founder strikes some lines because they sound generated. Each one is logged here in his words, with what replaced it. Pass one compares new copy against this log and flags a line of the same shape.

| Date | The line | What he said | What replaced it | The shape (the drafting agent's reading, not his) |
|---|---|---|---|---|
| 2026-12-07 | "It takes no card." | "an extremely AI-y way of saying this" | "You don't need a card." | The thing is the subject of a sentence a person would start with "you" |
| 2026-12-07 | "when something breaks, you write to me and I answer" and "I'm the one who answers" | "'I answer' sounds very AI-y" | "so if something breaks, email me" and "If you email hello@doula.cloud, you're emailing me." | A short clause at the end of a sentence in which the founder states his own virtue |

## 5. What the library gave

R12 to R19 came from the book read-backs under `docs/research/books/`. The founder accepted them on 2026-12-06, and ADR-0068 holds the pages and what he did not take: a "who it is for" line as a rule, and the customer's own words as a new rule (it is already Voice rule 7). A book is evidence, and only his decision made these rules ([ADR-0041](../adr/0041-a-book-enters-the-repo-as-evidence-and-becomes-a-rule-only-through-a-decision.md)).

ADR-0088 later took two that ADR-0068 had declined: copy about the reader and not the company, and the problem or the outcome before the feature.

Never candidates, because a recorded decision already refuses them: invented testimonials, counts, urgency, a lead magnet, and a brighter button (ADR-0044, ADR-0047).

## When this file changes

When the founder strikes a line in pass two for a reason part 4 does not name, and when a doula's words replace a line. A new tell is added with the line that showed it, and a line he strikes as generated goes in part 4's log. A new rule from a book, or the end of one, is a superseding ADR first.
