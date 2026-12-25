# Site copy is reviewed by an agent that did not write it, and read aloud by the founder

> **Changed in part by [ADR-0088](0088-a-site-page-starts-with-the-readers-problem-in-words-doulas-share.md) on 2026-12-25.** The headline may carry the problem or the promise in place of the thing sold, a page is written to one reader, and pass one asks four questions about the page before it reads the lines. The two passes, and the founder's last word, stand.

The Voice section of [the design brief](../design/brief.md#voice) holds the rules for a line a person reads, and five `copy.*.usage.spec.ts` specs fail the build on the forms a machine can find in `app/`. [ADR-0047](0047-a-doula-sees-what-moves-her-and-her-own-words-do-the-moving.md) and [ADR-0048](0048-nothing-holds-a-practice-here-but-the-next-family.md) bar adjectives about the product and a list of phrases on every surface. [The experience review](../agents/experience-review.md) reads the Voice section for a changed screen. None of them is a review of the marketing site's copy as copy, and none names the habits that mark a line as written by a machine. Most of the site's copy is drafted by an agent, and every page is signed by the founder in the first person ([`brand.md`](../marketing/brand.md)).

On 2026-12-06, on the day [`message.md`](../marketing/message.md) landed, the founder said: "I want us to leverage our library of written guidance about copywriting to ensure all copy we put on the site has gone through a review process to 'De-AI-ify' it." Three objections were put to him: the books cover copywriting and not machine habits, so those need their own list; a book is no rule until he decides it is ([ADR-0041](0041-a-book-enters-the-repo-as-evidence-and-becomes-a-rule-only-through-a-decision.md)); and an agent that checks copy for machine habits catches the ones a list names and misses the rest, so the check that works is his own reading aloud. He was shown a two-pass review and twelve candidate rules drawn from the read-backs, eight recommended and four not, and answered "yes accept".

**Every line on the marketing site is checked by an agent that did not write it and then read aloud by the founder, and his word on a line is final. Eight rules from the library are adopted as checks.**

## The decision

### Two passes, and a record on the pull request

Every line a person reads under `site/src`, and the copy documents it is transcribed from, goes through two passes, the first before it merges and the second after ([amended 2026-12-24](#amendment-2026-12-24-the-merge-does-not-wait-for-the-read-aloud)). The first is a fresh agent that is given the copy and [`docs/agents/copy-review.md`](../agents/copy-review.md) and nothing else, because a reviewer that knows why a line was written reads the reason into it. The second is the founder reading every line aloud, which is Voice rule 6 applied to the site. He may keep a line the first pass flagged and strike one it passed. The pull request that lands the copy carries a "Copy review" section with the findings and the date he read it. The text of the Terms of Service, the Privacy Policy and the support page's refund section is left out, because those sentences do legal work.

### The tells are flags, and the founder rules on each

`copy-review.md` holds a list of habits that mark copy as generated: the line built to be quoted, "not this, but that", things in threes, a run of fragments, and others. The list comes from no book and no earlier decision; the agent that drafted the file wrote it. A tell is reported and never failed, because a true sentence can have one of those shapes. The list grows when the founder strikes a line for a reason it does not name.

### Eight rules adopted from the library

Each is a check the first pass makes. Pages are as the read-backs in `docs/research/books/` give them, each under its own page rule. A book is evidence here and nowhere the reason; the reason for all eight is the founder's "yes accept" to the recommendation put to him.

1. **Cut words, sentence by sentence.** *Building a StoryBrand 2.0*'s exercise of cutting half ([building-a-storybrand-2](../research/books/building-a-storybrand-2.md), ch. 14, PDF pp. 182–183); *Marketing Made Simple*'s too many words in the header ([marketing-made-simple](../research/books/marketing-made-simple.md), ch. 5, p. 57). It is a rule about a sentence and not about a page: the same book holds that no page is too long while it stays interesting (ch. 5, p. 100).
2. **The headline names the thing sold, in plain terms.** *Marketing Made Simple* (ch. 5, pp. 62–63); *Building a StoryBrand 2.0* (ch. 14, PDF pp. 176–178).
3. **No inside language.** *Marketing Made Simple* (ch. 4, p. 50); *Landing Page Hot Tips* ([landing-page-hot-tips](../research/books/landing-page-hot-tips.md), Tip #06, PDF p. 24). Here it means "Credit", "Engagement" and "Practice" have plain words beside them the first time they appear on a page.
4. **Short words, short sentences, active verbs.** *Lean Marketing* ([lean-marketing](../research/books/lean-marketing.md), Chapter 5, pp. 96–98); *Marketing Made Simple*, which states it for email (ch. 7, pp. 127–128).
5. **Specific, not vague: a thing that can be pictured or counted.** *Marketing Made Simple* (ch. 5, p. 79); *Lean Marketing* (Chapter 5, pp. 102–104). A number needs a source, and [ADR-0044](0044-the-founder-goes-where-doulas-already-gather-and-the-site-is-arrived-at.md) still allows no count of users.
6. **One idea to a section.** *Building a StoryBrand 2.0* (ch. 4, PDF pp. 62–63); *The 1-Page Marketing Plan* ([the-1-page-marketing-plan](../research/books/the-1-page-marketing-plan.md), Chapter 2, pp. 67–68).
7. **Clear, not clever.** *Marketing Made Simple* (ch. 3, p. 34); *Obviously Awesome* ([obviously-awesome](../research/books/obviously-awesome.md), Step 9, p. 121).
8. **Every section has a heading a person skimming could read alone.** *Marketing Made Simple* (ch. 5, pp. 80–81); *Lean Marketing* (Chapter 5, pp. 106–107).

Every result the books offer for these is the author's own practice, with no control, and none is the reason for a rule.

## What was considered instead

**The copy is about the customer and not the company.** *Building a StoryBrand 2.0* (Introduction, PDF p. 16); *Lean Marketing* (Chapter 9, pp. 151–152). Put to the founder as not recommended and not taken: the site is in his first person, and the same book lets the guide speak about itself where that shows care and competence (ch. 6, PDF p. 98).

**Lead with the outcome and not the feature.** *Marketing Made Simple* (ch. 2, p. 22); *Obviously Awesome* (Step 6, pp. 85–86). Not taken: ADR-0047 has the site state facts in verbs, and an outcome for a doula is a claim no doula has made ([ADR-0045](0045-a-doula-is-heard-before-she-is-chosen.md)).

**Say who it is for and who it is not for.** *Landing Page Hot Tips* (Tip #17, PDF pp. 45–46); *The 1-Page Marketing Plan* (Chapter 2, pp. 101–103). Not taken as a rule: ADR-0044 left that sentence to [#868](https://github.com/markgoho/doula-cloud/issues/868).

**Use the customer's own words.** *Forget the Funnel* ([forget-the-funnel](../research/books/forget-the-funnel.md), ch. 3, PDF pp. 41–42). Not taken as a new rule because it is already Voice rule 7.

**A review by an agent alone.** Rejected on the reasoning put to him: it finds the patterns a list names and cannot tell whether a line sounds like the founder.

**A spec that fails the build on a listed word in `site/src`.** Not built. It is possible later, and it would hold only the words a machine can find.

## Consequences

- `docs/agents/copy-review.md` is the procedure and the checklist, and `CLAUDE.md` points to it. This ADR is the record for the eight rules; a ninth, or the end of one, is a superseding ADR and an edit there.
- #868 writes the site's copy through both passes. The sentences fixed in `message.md` on 2026-12-06 go through them with the rest: three carry a tell, and the founder rules on each.
- The app's copy is unchanged. Its gates are the Voice section, the copy specs and the experience review.
- `GLOSSARY.md` and `docs/manifesto.md` are unchanged.

## Amendment, 2026-12-24: an answer the Q&A writes is not read aloud first

Decided by the founder on [#4422](https://github.com/markgoho/doula-cloud/issues/4422) and recorded in [ADR-0085](0085-the-qa-answers-a-doula-who-is-deciding-from-published-words-only-and-hello-stays-a-persons.md). An answer at `/ask` is written when a visitor asks, so neither pass can come before it. **The answers are exempt, for the Q&A only.** The facts file they draw on, `docs/copy/qa-facts.md`, goes through both passes, and so do the page's own words, the fixed lines and the questions to press. The founder reads the answers in ops after they are given.

## Amendment, 2026-12-24: the merge does not wait for the read-aloud

Decided by the founder on 2026-12-24. **Copy merges once pass one is done and the checks pass, and the founder reads it aloud afterward.** This replaces "before it lands" for the second pass, and the date of the read-aloud on the pull request that lands the copy: that pull request lists the lines he has not read yet instead. Pull requests with site copy had already been merging this way, and the rule as written told an agent to stop and ask him. Pass one still comes before the merge, his word on a line is still final, and what he strikes is changed in a new pull request.

Turning on the Q&A at `/ask` is a separate step from a merge. The founder still reads its facts file and the page's own words before its Flag is turned on.

## Amendment, 2026-12-25: Help is not read aloud

Decided by the founder on [#4298](https://github.com/markgoho/doula-cloud/issues/4298) on 2026-12-24 and recorded in [ADR-0087](0087-help-explains-the-staff-app-to-one-reader-at-a-time-and-a-daily-run-keeps-it-true.md). **Neither Help's first pages nor any later change to them waits for the founder to read it, before the merge or after, and no list of unread lines is kept.** This is for `doula.cloud/help` only. Pass one still happens, by a fresh agent, against Help's own rules, with the pictures and the code beside the words, and machine checks run before it. The founder may read any page at any time, and the founder's word on a line is still final.
