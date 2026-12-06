# Copy review: every line on the site is checked twice before it lands

**Dated 2026-12-06. Parts 1 to 3 are in force from the day this file lands. Part 4 is a list of candidates and is no rule until the founder accepts it.**

The founder asked for this on 2026-12-06 ([#868](https://github.com/markgoho/doula-cloud/issues/868)): "I want us to leverage our library of written guidance about copywriting to ensure all copy we put on the site has gone through a review process to 'De-AI-ify' it."

Most of the site's copy is drafted by an agent. Copy drafted by an agent has habits a reader learns to spot, and a doula who spots them stops believing a person wrote to her. The founder signs every page in the first person ([`brand.md`](../marketing/brand.md)), so a line that sounds generated is a line that says something false about who is speaking.

## What it covers

- Every line a person reads under `site/src`.
- The documents that copy is transcribed from: the sentences fixed in [`docs/marketing/message.md`](../marketing/message.md) and the page copy under `docs/copy/`.

It does not cover the text of the Terms of Service, the Privacy Policy, or the refund section of the support page. Those sentences do legal work ([`support-page.md`](../copy/support-page.md)) and are changed only on their own tickets.

The app's copy has its own gates: the Voice section of [the design brief](../design/brief.md#voice), the `copy.*.usage.spec.ts` specs, and [the experience review](experience-review.md). This review adds nothing to them.

## 1. The two passes

A change to covered copy goes through both, in this order.

**Pass one: a reviewer that did not write it.** Spawn a fresh agent. Give it the copy and this file, and nothing else: no ticket, no conversation, no reason for any line. A reviewer that knows why a line was written reads the reason into it. It reports each finding as the line, the check it fails (by its number below), and why. It may offer one plainer version of a line. It does not rewrite the page.

**Pass two: the founder reads it aloud.** He reads every line as he would say it to a doula across a table, and strikes or rewords what he would not say. This is Voice rule 6 applied to the site. His word on a line is final, and it outranks pass one in both directions: he may keep a line pass one flagged, and strike one it passed.

**The record.** The pull request that lands the copy carries a section headed "Copy review" with pass one's findings and what was done about each, and the date the founder read it aloud. A pull request that changes covered copy and has no such section is not merged.

Pass one finds the patterns a list can name. It cannot tell whether a line sounds like the founder. Only pass two can, and that is why it is never skipped.

## 2. What is already a rule

These are recorded decisions. Pass one checks each, and a failure is a finding with no judgment needed.

| # | The check | The record |
|---|---|---|
| R1 | No pronoun for a doula or a Client. "You" and "your" for the reader | Voice rules 1 and 4; `brand.md` |
| R2 | "I", never "we". Contractions | `brand.md` |
| R3 | No adjective about the product: "easy", "simple", "secure", "powerful", "the best", or any other | [ADR-0047](../adr/0047-a-doula-sees-what-moves-her-and-her-own-words-do-the-moving.md) |
| R4 | No "the only", "the first", "unlike", "all in one" or "one place" | [ADR-0048](../adr/0048-nothing-holds-a-practice-here-but-the-next-family.md) |
| R5 | Nothing shaped like a deadline or a limit | ADR-0047 |
| R6 | No claim about what a doula feels, uses, or has lost, unless a doula said it and agreed to its use | [ADR-0045](../adr/0045-a-doula-is-heard-before-she-is-chosen.md); ADR-0047 |
| R7 | No claim the product on trunk cannot show. What is missing is said | `brand.md`; `message.md` |
| R8 | A label has no sentence under it, or one short line | Voice rule 5 |
| R9 | A sentence fixed in `message.md` appears word for word, or not at all | `message.md` |
| R10 | The price is printed from `creditPrice`, never typed | [#1841](https://github.com/markgoho/doula-cloud/issues/1841) |
| R11 | DoulaCloud, one word. "Sign in", never "log in" | [ADR-0050](../adr/0050-the-product-is-named-doulacloud-one-word.md); Voice rule 9 |

## 3. The tells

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

**The sentences fixed on 2026-12-06 have not been through this review**, and some carry tells. "You pay for each family, not each month" is T2. "It's open." is T1. The post's intro has T5's colon. Each may be right as it stands. That is pass two's to say, the first time the site's copy is reviewed.

## 4. Candidates from the library

**None of these is a rule.** A book is evidence, and only the founder's recorded decision turns it into a rule ([ADR-0041](../adr/0041-a-book-enters-the-repo-as-evidence-and-becomes-a-rule-only-through-a-decision.md)). Each line below is what the read-backs under `docs/research/books/` record a book as saying, with the page as the read-back gives it. Every result the books offer for these is their author's own practice, with no control.

Until the founder accepts or strikes each, pass one does not check them. An accepted candidate moves to part 2 with the ADR that records it.

| # | The candidate | The evidence | Its limit, or what it runs into here |
|---|---|---|---|
| C1 | Cut words. The exercise is to cut half | *Building a StoryBrand 2.0*, ch. 14, PDF pp. 182–183; *Marketing Made Simple*, ch. 5, p. 57 | The books disagree on length: *Marketing Made Simple* says no page is too long while it stays interesting (ch. 5, p. 100). So this is a rule about a sentence, not about a page |
| C2 | The headline names the thing sold, in plain terms | *Marketing Made Simple*, ch. 5, pp. 62–63; *Building a StoryBrand 2.0*, ch. 14, PDF pp. 176–178 | The January headline in `message.md` already does |
| C3 | No inside language | *Marketing Made Simple*, ch. 4, p. 50; *Landing Page Hot Tips*, Tip #06, PDF p. 24 | "Credit", "Engagement" and "Practice" are the product's own nouns. On the site each would need plain words beside it the first time, or not appear |
| C4 | Short words, short sentences, active verbs | *Lean Marketing*, Chapter 5, pp. 96–98; *Marketing Made Simple*, ch. 7, pp. 127–128 | The second source states it for email |
| C5 | Specific, not vague. A thing that can be pictured or counted | *Marketing Made Simple*, ch. 5, p. 79; *Lean Marketing*, Chapter 5, pp. 102–104 | A number needs a source. ADR-0044 allows no count of users |
| C6 | One idea to a section | *Building a StoryBrand 2.0*, ch. 4, PDF pp. 62–63; *The 1-Page Marketing Plan*, Chapter 2, pp. 67–68 | None found |
| C7 | Clear, not clever | *Marketing Made Simple*, ch. 3, p. 34; *Obviously Awesome*, Step 9, p. 121 | It overlaps T1 and T11 |
| C8 | Every section has a heading a person skimming could read alone | *Marketing Made Simple*, ch. 5, pp. 80–81; *Lean Marketing*, Chapter 5, pp. 106–107 | None found |
| C9 | The copy is about the customer, not the company | *Building a StoryBrand 2.0*, Introduction, PDF p. 16; *Lean Marketing*, Chapter 9, pp. 151–152 | The site is in the founder's first person. The same book lets the guide speak about itself where it shows care and competence (ch. 6, PDF p. 98) |
| C10 | Lead with the problem or the outcome, not the feature | *Marketing Made Simple*, ch. 2, p. 22; *Obviously Awesome*, Step 6, pp. 85–86 | ADR-0047 has the site state facts in verbs, and an outcome for a doula is a claim no doula has made (R6) |
| C11 | Say who it is for, and who it is not for | *Landing Page Hot Tips*, Tip #17, PDF pp. 45–46; *The 1-Page Marketing Plan*, Chapter 2, pp. 101–103 | ADR-0044 left the "who this is not for" sentence to #868 |
| C12 | Use the customer's own words, from open questions | *Forget the Funnel*, ch. 3, PDF pp. 41–42 | Already Voice rule 7, and no doula has been heard |

Left out because a recorded decision already refuses it: stakes written by the seller, testimonials, counts, urgency, a lead magnet, and a brighter button (ADR-0044, ADR-0047).

## When this file changes

When the founder accepts or strikes a candidate, when he strikes a line in pass two for a reason part 3 does not name, and when a doula's words replace a line. A new tell is added with the line that showed it.
