# Positioning

**Dated 2026-12-06. Written on [#999](https://github.com/markgoho/doula-cloud/issues/999). The founder decided the category, the alternatives, the naming signal and the line on leaving the same day; each is marked where it sits.**

**Positioning** is who DoulaCloud is for, what it replaces, and why it is different. It is a choice, and it is looked at again when the market answers ([#991](https://github.com/markgoho/doula-cloud/issues/991)). `docs/marketing/message.md` ([#1001](https://github.com/markgoho/doula-cloud/issues/1001)) and the January site ([#868](https://github.com/markgoho/doula-cloud/issues/868)) are written from this file.

## What this file rests on

**Nobody has been heard.** On 2026-12-06 the three counts [ADR-0045](../adr/0045-a-doula-is-heard-before-she-is-chosen.md) keeps apart are all zero: nobody interviewed, no Practice on real Clients, no Credit bought. The calls on [#994](https://github.com/markgoho/doula-cloud/issues/994) are deferred with no date. [ADR-0066](../adr/0066-positioning-proceeds-before-the-calls-and-no-primary-buyer-is-named.md) is the decision to write this file anyway.

So every line below is one of two kinds, and each is marked.

- **Fact.** What the product does, what it costs, or what a record on trunk says. The founder's knowledge of how the work is done counts here (ADR-0045).
- **Unheard.** A claim about the market: what a doula uses today, what she values, which segment buys, what words she uses. No doula has said it and no Practice has acted on it. Each one carries the signal that would show it wrong.

The ten personas are hypotheses and are never cited as research ([`docs/personas/README.md`](../personas/README.md)). Where a persona is named below, the claim is unheard.

The five parts are the ones #999 asks for, from April Dunford's *Obviously Awesome*. The read-back at [`docs/research/books/obviously-awesome.md`](../research/books/obviously-awesome.md) is the evidence for what each part means. The book is the reason for nothing here ([ADR-0041](../adr/0041-a-book-enters-the-repo-as-evidence-and-becomes-a-rule-only-through-a-decision.md)). The read-back records the book's own limit: its process assumes customers who already love the product, and without them the positioning is kept loose (Step 1, pp. 61–62). This file is loose for that reason.

The surveys behind [#173](https://github.com/markgoho/doula-cloud/issues/173), [#995](https://github.com/markgoho/doula-cloud/issues/995) and [#993](https://github.com/markgoho/doula-cloud/issues/993) are on `research/` branches and are not on trunk. This file cites their findings as the issues and [ADR-0048](../adr/0048-nothing-holds-a-practice-here-but-the-next-family.md) record them, and links none of the survey files. Each is a reading on one day: #173 on 2026-08-19, #995 on 2026-09-08.

## 1. Competitive alternatives

*Accepted by the founder on 2026-12-06 as the four groups this file works from. All of it is unheard.*

What a Practice would use if DoulaCloud did not exist. Four groups. Their order is not a ranking: which is most common is a call's to say.

| | The alternative | Where it comes from | Standing |
|---|---|---|---|
| A | No practice software: paper, a spreadsheet, a shared drive, a calendar and a group text | #999 names "a spreadsheet and a group text". Two personas are written this way ([solo birth doula](../personas/solo-birth-doula.md), [evaluator doula](../personas/evaluator-doula.md)) | Unheard. #999's fourth criterion: the non-software alternatives are recorded as unheard until a call is held |
| B | A general tool for any small client business (contracts, invoices, forms), with care notes kept somewhere else | #173: the three general tools it read have no staff note on a Client at all | Unheard |
| C | A tool made for doulas, on a monthly subscription | #173 found four live. #995 found every tool it read is a monthly per-seat subscription | Unheard |
| D | A clinical practice tool made for another profession | #173: the established tools hold claims, superbills, telehealth and payroll, and no tool holds both those and the doula-specific features | Unheard |

Vendor names are on #173 and are left out of this file. The founder names the competition when asked and never says there is none (ADR-0048).

**Signals that would show this wrong.**

- A call on #994's guide in which a doula names what she used for her last Client, and it is none of the four.
- What a Practice writes at "What are you moving to?" when it starts deletion (ADR-0048).
- What a Practice says when the founder is already talking with it ([ADR-0046](../adr/0046-the-product-counts-what-a-practice-did-and-never-who-she-is.md)).

## 2. What DoulaCloud has that the alternatives do not

*The first two columns are facts. The third is a reading of #173 and #995 on the days they were made, and a tool may have changed since.*

| What the product does | The record | Which alternatives lack it, on record |
|---|---|---|
| A Practice pays one Credit, $20.00, for each Engagement. No subscription, no seat price, no minimum. Every feature is included | [ADR-0042](../adr/0042-a-practice-pays-per-engagement-and-doula-cloud-is-paid-when-the-doula-is.md) | B, C, D: #995 found no tool prices per Engagement. A costs nothing |
| A Practice starts with three free Credits and no card is taken until the first purchase | ADR-0042 | Not on record: #995 found ten tools lead with "start free" |
| The Engagement is the record: one Client and one birth, from intake to the end of care, with the Contract, the plans and the Invoice inside it | `GLOSSARY.md`, **Engagement**; ADR-0042 | All of them: #173 found no first-class Engagement in any tool |
| A birth Engagement has an on-call window. A primary and a backup Doula split it, and the roster names the days with nobody on call | `GLOSSARY.md`; [#1093](https://github.com/markgoho/doula-cloud/issues/1093) | A, B, D. **Not C**: #173 found no tool assigns coverage for a birth window, but #1093, written later, records that one doula-specific tool has on-call windows |
| A Practice offers an Engagement to a Doula, who accepts or declines. A contractor reaches only the Engagements offered to her | `GLOSSARY.md`, **Offer**, **Attachment**; [ADR-0008](../adr/0008-employment-type-gates-the-practice-attachment-gates-the-engagement.md) | Not on record. No survey on trunk asked |
| The Birth Plan is made to hand to a third party: a print layout and a PDF the Client downloads | `GLOSSARY.md`, **Birth Plan** | All of them: #173 found two tools store a birth plan and none produces a document for a person who is not a user |
| The Care Plan is staff-only notes on an Engagement, in fields the Practice defines | `GLOSSARY.md`, **Care Plan** | B only. #173 found a staff note on every doula-specific and clinical tool |
| An Owner downloads everything as one ZIP, with signed Contracts and Message files in it, and deletes the Practice without a call | [#288](https://github.com/markgoho/doula-cloud/issues/288); [ADR-0031](../adr/0031-practice-deletion-is-a-thirty-day-window-then-the-erasure-cascade.md) | Not on record |
| A paying Practice is never chased, and no named person's use is read | [ADR-0043](../adr/0043-a-date-is-a-trigger-only-when-someone-set-it.md); ADR-0046 | Not on record |

**Decided and not yet built:** each further Doula brings three more free Credits the first time she acts on one of the Practice's Engagements ([ADR-0067](../adr/0067-credits-arrive-with-each-doula-who-takes-an-engagement-and-beta-has-no-end-date.md)). The product is Beta from January 2027, and no date ends it.

**The attribute that is not a feature.** ADR-0048 holds that what a rival cannot copy without undoing its own business is the model, "DoulaCloud paid when the doula is", and that the feature list follows from the Engagement. This file follows that: the first row of the table is the one the positioning leans on, and the rest are what the model produces.

**What the table may never become.** No surface says "the first" or "unlike every other tool" (ADR-0048). "The only" is said of one fact with the day it was checked, and "one place" of the things in it ([ADR-0088](../adr/0088-a-site-page-starts-with-the-readers-problem-in-words-doulas-share.md)). The third column is for choosing what to say, and none of it is said in those words.

**Not checked here.** #173 lists what nearly every tool has: a Client record, scheduling with a booking page, intake forms, invoicing by card, document templates, a Client portal, a mobile app and messaging. A category brings those expectations with it (part 5). This draft did not check each against trunk.

**Signals that would show this wrong.**

- A tool in C prices per Engagement. ADR-0048 already says what happens then: it is welcomed, and no position changes.
- A second reading of the same tools finds a row above on one of them. The #1093 row is the case that already happened.

## 3. The value those attributes produce

*Each line pairs a fact with an unheard claim about what it is worth to a doula. [ADR-0047](../adr/0047-a-doula-sees-what-moves-her-and-her-own-words-do-the-moving.md) binds how any of it is said: facts in verbs, no adjective about the product, and no words put in a doula's mouth.*

| The fact | The unheard claim | The signal that would show it wrong |
|---|---|---|
| In a month with no new Engagement a Practice pays nothing (ADR-0042) | A doula whose work is paced by births would sooner pay per birth than per month | Practices spend their free Credits and do not buy. A Practice asked what it did when the free Credits ran out names the price ([#243](https://github.com/markgoho/doula-cloud/issues/243), ADR-0045) |
| The Contract, the plans, the Visits and the Invoice for one family are on one Engagement | A doula on call wants the record of the family in front of her without looking in several places (solo birth doula persona) | A call in which she describes her last birth and looking for the record is no part of it |
| The On call screen shows who is on call for each birth, and the days nobody is | An agency owner's first worry is coverage (practice owner persona; #1093's stated reason) | A call in which an agency owner describes her last double booking, or says she has never had one |
| Three families run through the product before a card is taken, and an Owner leaves with everything | A doula deciding between tools asks first whether it is made for her work and whether she can get out (evaluator doula persona) | Practices are created and no Credit is spent: the Credits spent column stays at zero on rows that exist (ADR-0046) |

**Proof.** None beyond founding facts: when it opened and where it was built, with no testimonial, no count and no trusted-by row ([ADR-0044](../adr/0044-the-founder-goes-where-doulas-already-gather-and-the-site-is-arrived-at.md)). ADR-0047's reason: "easy" from the seller is an opinion of its own value.

**No stakes.** What a doula loses without the product is hers to say, in a call. None has been held, so `message.md` has no stakes part and the January site has no stakes section (ADR-0047, ADR-0066).

## 4. Who cares most

*Two candidates. Neither is primary (ADR-0066). Since 2026-12-25 the site's pages are written to one reader each, a solo birth doula first ([ADR-0088](../adr/0088-a-site-page-starts-with-the-readers-problem-in-words-doulas-share.md)). That is an order of writing and names no primary.*

| | Solo doula | Practice owner |
|---|---|---|
| What she is (fact, `GLOSSARY.md`) | One person who is Owner, Admin and Doula of her own Practice | The Owner of a Practice with several Staff: employed Doulas, contractor Doulas, and sometimes an Admin who is not a Doula |
| Why she might care most (unheard) | The price follows her births. She has no roster to justify a monthly fee | Coverage, Offers and one view of every Engagement. None of it matters to a Practice of one |
| What argues against (fact) | The on-call roster, Offers and the Practice-wide view do nothing for a Practice of one | ADR-0048: "a busy agency pays per birth what a subscription charges per month and more" |

The two rows of that table pull in opposite directions: the price shape favors the solo doula and the roster favors the agency. That is the reason neither can be named from the desk.

**What the two share,** and what this file is written for: running one Engagement from intake to care ended (ADR-0066). The brand sheet already holds the same rule for copy: "Name work that a solo doula and an agency both do" ([`brand.md`](brand.md)).

**One market or two.** ADR-0045 left this to #999, with the five questions from *Lean Marketing* (Chapter 2, pp. 39–40, as its [read-back](../research/books/lean-marketing.md) gives them). Answered from the records, as facts about the plan and not about doulas:

| Question | Same for both? | The record |
|---|---|---|
| Message | Yes | ADR-0066: written for what the two share |
| Media | Yes | ADR-0044: the same rooms in Rochester and one online doula-business community |
| Nurturing | Yes: there is none | ADR-0048: the product may not nurture a list |
| Sales process | Yes | ADR-0044: the site's one ask is "start". ADR-0042: no sales call exists |
| Onboarding | Nearly | ADR-0048: add a Client, start the Engagement. An agency also invites its Staff |

So the plan treats them as two segments of one market. **Unheard:** that one message reaches both. The signal that would show it wrong is a call in which an agency owner and a solo doula describe the same work in words the other would not use.

**The ceiling.** When calls are held, they are with people the founder knows in Rochester, and ADR-0045 records that as the limit on what this file may claim from them.

### The signal that names one primary

ADR-0045 allows two sources: a doula's words in a call, and a Practice's act on the product. ADR-0066 adds that the first acts are January's and leaves the way the two candidates are told apart to this file, inside ADR-0046.

**What ADR-0046 allows.** The founder's monthly page has nine columns and no other: people interviewed, Practices on real Clients, Practices who bought a Credit, Credits bought, Credits spent, Practices who bought again, revenue, cost, the pool's remainder. The read behind it is one row per Practice per month. Bought again is "the kept signal". Below fifty, every figure is a count with its denominator, never a rate. No figure is a target. No named person's use is read.

**What that means here.** The page says that a Practice bought, and bought again. It has no column for a Practice's shape, and this file adds none. So the page by itself cannot name a primary. The shape has to come from somewhere else.

**Decided by the founder on 2026-12-06.** A segment is named primary by two facts about a Practice, read together:

1. **The act:** the Practice has bought a Credit. It is on the page as a Practice who bought.
2. **Its size:** the Staff count the operator's Practices list in ops already shows for it, kept there for running the service. One Staff member is a solo doula. More than one is the other candidate.

The founder reads this when five Practices have bought a Credit. If all five are one shape, that segment is named primary and #999 reopens to say so. If they are mixed, none is named, and the finding is that the product sells to both. Until then both stay candidates. It is written as a count beside its denominator: "of N Practices who bought a Credit: X with one Staff member, Y with more than one".

**Why this and not the slower signal.** The signal first put to him was a Practice who bought again and told him its size in a conversation. A solo doula reaches a second purchase only after three free Engagements and a first lot, which may be many months, and a paying Practice is never chased (ADR-0043), so some would never say. The Staff count needs no conversation and is known at the first purchase.

**How it sits with ADR-0046.** ADR-0046 neither names the Staff count as a measure nor forbids it. Its rule is that no named person's use is read, and a Practice's Staff count is a fact about the Practice and not about what any person did. The founder took that reading on 2026-12-06. No column is added to the monthly page: the count is read from the Practices list, by hand, at the five.

**Its limits, stated plainly.**

- **Five is not from a record.** It was put to the founder and he took it. By ADR-0046 it is a point at which he reads, never a goal.
- **A first purchase is weaker than a second.** It says a Practice paid once. Bought again stays "the kept signal" (ADR-0046), and this file is looked at again when five have bought again.
- **A Staff count is not a doula count.** An Admin who is not a Doula counts as Staff, so a solo doula with an office manager reads as more than one.

**A call still counts.** A call on #994's guide, when one is held, is the other source, and #999 reopens when it says something this file did not (ADR-0066).

## 5. Market category

*Accepted by the founder on 2026-12-06. That a doula uses these words is unheard.*

**Decided: keep the category a doula already knows, and say it in plain words: software for running a doula practice.** No new category is made up.

**Why (facts).** #173 found four live tools made for doulas, so the category exists and DoulaCloud is not first. ADR-0048 forbids "the only" and "the first", which is what a new category would need to say. There is no outside investment ([#375](https://github.com/markgoho/doula-cloud/issues/375)) and one pool of about $2,500 (#991), and the read-back records the book's own limit that making a new category suits companies with patient investors (Step 8, p. 115).

**What the category makes a doula assume, and which of it is false here.** The read-back gives the mechanism: naming a category brings assumptions about rivals, features and price with it (Components, pp. 49–50).

| She assumes | True here? |
|---|---|
| A monthly price for each seat (#995: every tool read) | No. One Credit for each Engagement. ADR-0042 publishes the price, in the home page's first screen after the message #1001 settles |
| The features nearly every tool has (#173's list) | Not checked in this draft (part 2) |
| It is the same kind of thing as the tools she has seen | Yes, and that is wanted: she needs no lesson to know what it is |

So the position is: inside the known category, with one of its assumptions refused out loud as a fact, the price. This is the shape ADR-0048 already took: "the product's better-by is the shape, paid when she is".

**Refused.**

- **A new category**, for the reasons above.
- **"CRM", "EHR" or "practice management" as the word on the page.** Unheard either way. The evaluator doula persona expects the words "doula" and "birth plan" before anything else, and that is a hypothesis.
- **"All in one".** ADR-0048: no claim on any surface. "One place" is open since ADR-0088.

**Signals that would show this wrong.**

- A call in which a doula names what kind of thing she was looking for, in other words.
- The `utm_source` on a Practice's signup and what she says when asked how she heard (ADR-0046) show doulas arriving with another frame.

## What the founder decided on 2026-12-06

1. **The category** in part 5 and the four alternatives in part 1, as written.
2. **The naming signal** in part 4: the Staff count on the operator's Practices list, read when five Practices have bought a Credit.
3. **Leaving is said before a doula signs up.** That an Owner downloads everything and deletes the Practice without a call is a fact, and a surface may state it. The read-back records the book's rule that positioning leads with what a buyer weighs before buying and not with what keeps her (Step 5, pp. 82–83), and ADR-0048 left that rule to #999. That a doula weighs it before she signs up rests on the evaluator doula persona and is unheard. The signal that would show it wrong is a call in which a doula choosing a tool says what she checked first and getting out is no part of it.

**Not taken.** Reading the Credit ledger's rows for each further Doula's grant, once ADR-0067 is built, to tell the candidates apart. ADR-0046's read counts only Credits bought and Credits spent, so it would be a change to that ADR.

**Still to do, on #1001.** #173's list of what nearly every tool has is checked against trunk before `message.md` or the site names the category.

## When this file changes

#999 reopens when a call on #994, or a Practice's act from January, says something this file did not (ADR-0066). Each change is dated here, and the three counts are restated on the day.
