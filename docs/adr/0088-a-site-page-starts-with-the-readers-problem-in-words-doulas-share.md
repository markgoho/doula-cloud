# A site page starts with the reader's problem, in words doulas share

The site's copy rules were made before anyone had read what doulas write, and they left every page saying what the product does and costs. [ADR-0045](0045-a-doula-is-heard-before-she-is-chosen.md) and [ADR-0066](0066-positioning-proceeds-before-the-calls-and-no-primary-buyer-is-named.md) allowed no problem and no primary buyer until a doula was interviewed. [ADR-0047](0047-a-doula-sees-what-moves-her-and-her-own-words-do-the-moving.md) kept the stakes off the site for the same reason. [ADR-0048](0048-nothing-holds-a-practice-here-but-the-next-family.md) barred "one place" and "the only". [ADR-0068](0068-site-copy-is-reviewed-by-an-agent-that-did-not-write-it-and-read-aloud-by-the-founder.md) asked that the headline name the thing sold, and declined copy about the customer and outcome before feature.

On 2026-12-25 the founder asked for "a ground-up rewrite of our approach to copy on the website, no sacred cows", built on Joanna Wiebe's *The Copyselling System* ([read-back](../research/books/the-copyselling-system.md)) and on what doulas have already said in public. A plan was put to him the same day with each rule it would change, and he approved it. This ADR records what changed. A book is evidence here and nowhere the reason ([ADR-0041](0041-a-book-enters-the-repo-as-evidence-and-becomes-a-rule-only-through-a-decision.md)); the reason is his approval.

**A page on the site is written to one reader and starts where that reader is: with the problem, if the reader has not come to compare software yet. The problem is one many doulas describe, told in words they share and in our own sentences. Everything the page says about the product is still true on trunk, and nothing on it is a quotation nobody gave us.**

## The decision

### One reader to a page, and the solo birth doula first

Each page names its reader in its copy document. The first pages are written to a birth doula who works alone or with a backup. Pages for an owner who offers births to contractors follow straight after, and then postpartum care sold by the hour. This is an order of writing, chosen by the founder. It is not a finding about who buys: `positioning.md`'s signal still decides that.

### A problem may be on the page before an interview

What many doulas write in public is evidence of the problems they have and the words they use for them. It joins a call and a Practice's act on the product as a source for the site's copy. Three limits come with it:

- **A problem, not a price.** It says what hurts. It does not say what anyone would pay for.
- **Shared words, never a person's sentence.** The site uses vocabulary many doulas share. It never prints a sentence one person wrote, a name, a place or a detail that would identify anyone, and never sets our words out as a quotation. A quotation still needs that person's yes (ADR-0047).
- **The source stays private.** No document in this repository names where it was read or who wrote it.

A doula's own words from a call, an email or a signup answer replace it as they arrive.

ADR-0047's other limits on stakes stand: no page blames or shames the reader, the thing at fault is never a person, and no family is shown as harmed.

### The page moves in order, and hands over

A page picks the reader up at one stage of awareness (feels the problem, looks at tools, weighs DoulaCloud, ready to try it), moves the reader on, and links to the page that comes next. The product is not named as the answer until the problem and the other ways of solving it have been said. The home page sorts readers toward the page that fits, and does not try to say everything.

### The headline carries the problem or the promise

It no longer has to name the thing sold. The page's `<title>` and the first screen say plainly that this is doula software, so a searcher and a skimmer both know. The founder is no longer the subject of the headline: his name, and that he built it, stay further down as the page's proof.

### "One place" and "only" are open, on conditions

"One place" may be said, because it is what the product is for and what doulas ask for. It is said of what is in it ("the contract, the birth plan, your visit notes"), never of everything a business needs. "The only" may be said of one checkable fact, as far as the founder knows, after a check whose date is in the copy document. "The first", "unlike" and "all in one" stay barred.

### A button finishes "I want to"

A button says what pressing it gets, such as "Take my first three births free". It is no brighter than before, and "Sign in" and form buttons are unchanged.

### Words

"Doula business" may be used to doulas beside "practice". "Practice" stays the word in the app and the legal texts. A page is as long as it needs to be while each line earns its place; the cut of each sentence stays a rule.

### The review asks new questions first

Pass one starts by asking whether the page meets its reader at the right point, does one job, leads somewhere and settles the reader's last worry. Then it reads for one thing at a time. [`copy-review.md`](../agents/copy-review.md) holds the list. The founder's read-aloud stands as it was.

## What does not change

Nothing untrue, and what is missing is said. No deadline, limit or scarcity. No testimonial, count or logo that was not earned (ADR-0044, ADR-0047). No adjective about the product. No pronoun for a doula or a Client. The price is printed from the Terms. No tracking pixel. The legal texts are not marketing and are not touched. The app's own copy keeps the Voice section of the design brief.

## What was considered instead

**Wait for interviews.** It is the better evidence, and it is still wanted. Not taken, because signup opens in January and a page with no problem on it gives a doula little reason to keep reading.

**Write to everyone, as before.** Rejected by the founder's choice of the solo birth doula first.

**Quote what doulas wrote, without names.** Rejected. A sentence can be searched, and nobody who wrote one agreed to sell software.

## Consequences

- `message.md`, `brand.md`, `positioning.md` and `copy-review.md` carry these rules, and each earlier ADR named above carries a note at its head.
- `/pay-per-birth` and `/` are rewritten first. Each other page changes when it is rewritten, and until then it keeps its words.
- A claim that DoulaCloud is the only software priced this way is checked again before each page that carries it changes, and at least every three months while it is on the site.
