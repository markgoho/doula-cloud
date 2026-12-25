# Search pages start before launch, and each is rewritten in a doula's words

[ADR-0044](0044-the-founder-goes-where-doulas-already-gather-and-the-site-is-arrived-at.md)'s fifth position made the January site arrived at and findable by name: only the home and pricing pages opted into `index`, "Nothing content-shaped is written before launch", and awareness pages before January were rejected. That ADR's last Consequences line says a change to whether the site is found lands as a superseding ADR, not an edit there, so this is that ADR. The founder decided it on 2026-12-09 ([#3065](https://github.com/markgoho/doula-cloud/issues/3065)).

This ADR supersedes, in ADR-0044: in the fifth position, "every visitor comes from a link, a post or a person", "every other page keeps the layout's `noindex, nofollow` default", "Nothing content-shaped is written before launch", and the paragraph that deferred _Software as a Science_'s awareness and consideration keywords and _Company of One_'s teaching content to after launch and rejected awareness pages before January; under What was considered instead, the rejection of awareness pages before January; under Consequences, "two indexable pages". Each of those places in ADR-0044 carries a marker pointing here, and its text stays as it was written.

**Search pages start before launch: a page for each job DoulaCloud does, honest comparison pages, free calculators with no gate, and counts from public registers. Each is written in our words until an interview supplies a doula's, and then it is rewritten in hers.**

## The decision

### Four kinds of page, each indexed

Four kinds of page on `doula.cloud`, each indexed and listed in the sitemap:

1. **A page for each job DoulaCloud does**, named in the words a doula would search for the job, not for the product.
2. **Comparison pages that are honest**: what another tool does, what DoulaCloud does, and where the other tool is the better pick for a doula, said plainly on the page. [ADR-0048](0048-nothing-holds-a-practice-here-but-the-next-family.md)'s rule holds on every one: no "the only", "the first" or "unlike every other tool", and the copy review's R4 applies to them as to any page. The rule for naming a rival is under "A rival's name on a comparison page" below.
3. **Free calculators with no gate.** No email address, no account and no form stands between a doula and the answer. ADR-0044's sixth position, "no lead magnet and no second list", is the reason they are ungated.
4. **Counts from public registers**, each with its source and the date it was read. These are counts of the market, not of DoulaCloud's users. ADR-0044's "no count" and [ADR-0068](0068-site-copy-is-reviewed-by-an-agent-that-did-not-write-it-and-read-aloud-by-the-founder.md)'s "no count of users" are about how many use the product, and [ADR-0047](0047-a-doula-sees-what-moves-her-and-her-own-words-do-the-moving.md)'s "no statistic" sits in a sentence about what the site says of itself, so a sourced register count is outside all three.

### Each page is rewritten in a doula's own words

The first pages are written before any doula interview has been held ([ADR-0066](0066-positioning-proceeds-before-the-calls-and-no-primary-buyer-is-named.md)), so they use our words for the job and not a doula's. Each page is rewritten in a doula's own words once an interview supplies them for its job, and ADR-0044's "the words are a doula's own" is the standard each page is held to from then on. ADR-0047 holds on every page: no stakes written by the seller, no adjective about the product, and nothing that works only while unseen.

### The founder's reason

The doula software market is small. A search for the product's name currently returns a same-named product first. Search engines take months to index and rank a page, so pages started after launch would miss the first season of searches. He weighed the cost, first pages in our words rather than a doula's, and chose to start anyway under the rewrite rule above.

### The credit link

Decided the same day, on [#3068](https://github.com/markgoho/doula-cloud/issues/3068): each published Practice page and the Client portal carry a small link to `doula.cloud` whose text is the brand name, "DoulaCloud", and never a keyword. It is a credit a reader can see and whose reason the founder would state on the page, which is ADR-0047's test.

### What stands

- No bought links, no link networks, no mass submissions to directories, and no page that exists only to rank. Every page answers a question a doula has, and the bought links and directories _Start Small, Stay Small_ records as diminished or penalized, cited in ADR-0044's fifth position, stay refused.
- Findable by name: the name search is still the one the site has to win, and the home and pricing pages stay indexed.
- ADR-0044's third position, and "A product-name account before January" rejected under its What was considered instead: unchanged. A page on the product's own site is not an account on a platform. The handles stay held, and the first product-name post is still launch week's.
- ADR-0044's second position, two channels and two targets. Search adds no third channel with a cadence and an owner before January, and no target.
- ADR-0044's fourth position: the pool buys none of this. No advertising and no paid placement.
- ADR-0044's sixth position: the one ask is "start", there is no lead magnet, and proof is founding facts only.
- ADR-0044's rejection of `noindex` through launch.

## A rival's name on a comparison page

The founder decided it on 2026-12-09 ([#3070](https://github.com/markgoho/doula-cloud/issues/3070)). His rule of 2026-09-20 keeps work whose subject is a competitor out of the repository and the tracker, and keeps the competitor research private. No ADR records that rule. [ADR-0064](0064-the-repo-goes-private-on-pro-in-december-2026-and-ci-runs-on-our-own-machines-through-runner-up.md) plans to take the repository private to keep rivals from reading the roadmap; on 2026-12-09 it is still public, so a rival's name written in it can be read. A comparison page names another tool on the published page, its source lives in `site/src`, and its copy is drafted under `docs/copy/` (ADR-0068).

**A comparison page may name the tools it compares. Each fact on it comes from that tool's own public page and carries the date it was checked. The facts are rechecked each quarter. Every page has a section on where the other tool is the better pick. The private competitor research stays out of the repository and the tracker.**

- **The name may be written in the repository** in the page's source and in its copy document under `docs/copy/`, and nowhere else. The research behind the page, and any other work whose subject is a competitor, stays private as before. The page's facts never cite it.
- **A fact is sourced to the tool's own public page**, the page itself and not a review of it or a note of ours, with the date it was checked written beside the fact. A fact with no public page to point at is not on the comparison page.
- **Facts are rechecked each quarter.** A fact that has changed is corrected, and one that can no longer be found is taken off the page.
- **Every page has a section on where the other tool is the better pick**, said plainly, as item 2 above already requires.
- (Replaced by the amendment of 2026-12-25 below.) **A link from a comparison page to a page it cites carries no `utm_*` value and has `rel="noreferrer"`** (added 2026-12-23, [#4247](https://github.com/markgoho/doula-cloud/issues/4247)). A tag or a referrer would tell the other tool's analytics that DoulaCloud's comparison pages send it readers. Every other outbound link on the site keeps its referral tags; `site/src/lib/outboundLinks.usage.spec.ts` checks both rules.

This squares with [ADR-0048](0048-nothing-holds-a-practice-here-but-the-next-family.md)'s words, "says who else sells to doulas when asked". A comparison page is the answer to a question a doula typed into a search box, which is how the two tools differ, so it names the competition when asked and does not name it unasked. The rest of ADR-0048 holds on every page: no "the only", "the first" or "unlike every other tool".

## What was considered instead

**Holding to ADR-0044: nothing content-shaped before launch.** Not taken: pages started in January would miss the first season of searches, while the name search is already lost to a same-named product.

**Waiting for the interviews before writing any page.** Not taken: the interviews have not been held, and indexing takes months. The rewrite rule carries the cost instead.

**An amendment inside ADR-0044.** Not taken, because ADR-0044's last Consequences line sends a change to whether the site is found to a superseding ADR.

## Consequences

- ADR-0044 carries a dated pointer here and a marker at each superseded sentence; every other position in it stands.
- `docs/manifesto.md` gains no line, since this ADR changes how ADR-0044's value is carried out and decides no new value; its ADR-0044 line cites this ADR and no longer says a doula reaches the site only from a link, a post or a person.
- `docs/copy/home-page.md`'s home and pricing table is unchanged; each search page is its own page with its own copy document, and goes through ADR-0068's review.
- #3068 builds the credit link.
- A comparison page names the tools it compares under the rule above, and its copy document under `docs/copy/` carries each fact's public source and the date it was checked.

## Amendment, 2026-12-12: a fifth kind, the bills that mention doulas

The founder decided on 2026-12-12 ([#3242](https://github.com/markgoho/doula-cloud/issues/3242)), after reading New York's S8622, to keep a running record of the bills that affect doulas, so that a doula searching for a bill finds the site before any decision on it. He decided three things: the record covers every state and Congress, because DoulaCloud is built for doulas across the United States; it is filterable by state and federal; and a weekly job keeps it current.

The agent that built it chose the rest on the same ticket. The founder has not ruled on any of these:

- The data source is LegiScan's free API, which covers every state, DC and Congress with one key. Its public data is licensed CC BY 4.0, so every page credits it.
- A bill shows the legislature's own title and last action, our label for its stage, and a link to the legislature's page. Our own words appear only in a hand-written note, which goes through ADR-0068's review.
- The record takes no side on any bill.
- Each place with a bill about doulas gets its own indexed page. A place whose bills only mention doulas, such as in a budget, gets a page that is not indexed.
- The weekly snapshot is committed to a `data/legislation` branch, not through a pull request, and a failed week opens a trunk-red issue.

The rest of this ADR holds for these pages as it does for the other four kinds.

## Amendment, 2026-12-25: a comparison page links to no other tool

The founder read the comparison pages and asked for them to be overhauled: "I don't like how much we're sending our potential people to these other sites." Each fact had been printed with a link to the other tool's page, so one page carried up to eighteen links to a competitor.

- **A comparison page links to no other tool.** This replaces the bullet above about `utm_*` and `rel="noreferrer"`, which has nothing left to govern. `site/src/lib/outboundLinks.usage.spec.ts` and `compare.svelte.spec.ts` check it.
- **The page says once where its facts are from and the day they were checked**, in place of a date beside each. The address behind each fact stays in the page's document under `docs/copy/`, with its date.
- **The page makes one argument and uses only the facts that argument needs.** A list of what the other tool does is for that tool's own site.
- (Replaced by the second amendment of 2026-12-25 below.) **The section on where the other tool is the better pick stays, near the end and short.** It holds the count of births at which the other tool costs less and what it has that DoulaCloud doesn't.
- **A page that isn't a comparison names no other tool.** `/pricing` links to `/compare`.

The rest of "A rival's name on a comparison page" stands: a fact comes from the tool's own public page, is rechecked each quarter, and is true and fair.

## Second amendment, 2026-12-25: a comparison page gives no reason to pick the other tool

The founder read the rewritten pages the same day and ruled: "there shouldn't be anything feature or price based that leads people to our competitors, yes they'll pay more money at 18 births, but the value they get from our product is so much higher and we should really be selling medicaid billing HARD".

- **The section on where the other tool is the better pick is gone**, on every comparison page, and so is the count of births at which it costs less. This replaces what this ADR said of that section.
- **What the page says is still true and fair.** It never says that DoulaCloud is cheaper, it prints both prices, and it doesn't say that another tool lacks a thing when that tool's own pages show it.
- **What DoulaCloud doesn't do stays on the site**, on `/pay-per-birth`, and a comparison page links there in those words. The Q&A answers a direct question about price or a missing feature truthfully.
- **Medicaid billing is sold before it is on.** The section says that it is built for New York and turned on for one practice at a time, before it lists what it does ([`medicaid-billing.md`](../copy/medicaid-billing.md)).
- **The title names the search**, such as "HoneyBook alternative for doulas", and one sentence near the top says what DoulaCloud is.

## Third amendment, 2026-12-25: an address with a page under it has a page of its own

The founder saw `/doula-reimbursement/new-york` live with nothing written for `/doula-reimbursement`, and ruled: "whenever we have a nested url scheme like `/doula-reimbursement/new-york` we need to also think about the content that lives on `/doula-reimbursement`".

- **The parent page ships with the first page under it**, not once there are several. It answers the wider question on its own, and links to every page under it. A redirect to a page under it doesn't count.
- `site/src/lib/parentPages.usage.spec.ts` fails the build on a nested route whose parent has no page. It names the two parents that have none on purpose, `/p` and `/request`, with the reason for each.
