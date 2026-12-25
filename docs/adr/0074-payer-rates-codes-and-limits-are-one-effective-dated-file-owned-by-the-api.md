# Payer rates, codes and limits are one effective-dated file owned by the API

Status: accepted, 2026-12-13. Decided on [One source for state Medicaid doula rates, codes and limits across site, app and API (#3380)](https://github.com/markgoho/doula-cloud/issues/3380), a ticket of the [Medicaid billing map (#335)](https://github.com/markgoho/doula-cloud/issues/335).

The state-by-state Medicaid doula rates live only in `site/src/lib/medicaidFeeStates.ts` (about 1,850 lines), built for the Medicaid fees tool ([#3326](https://github.com/markgoho/doula-cloud/issues/3326)). Three later uses need the same facts inside the product:

- claims: the codes on a claim, a check against visit and unit limits before it goes out, and the amount expected back ([#809](https://github.com/markgoho/doula-cloud/issues/809), [#3381](https://github.com/markgoho/doula-cloud/issues/3381), [#3383](https://github.com/markgoho/doula-cloud/issues/3383));
- superbills: the codes on each line ([#3374](https://github.com/markgoho/doula-cloud/issues/3374));
- TRICARE's locality rates ([`doula-reimbursement-beyond-medicaid.md`](../research/doula-reimbursement-beyond-medicaid.md)).

The limit check is a refusal, so it belongs to the BFF, the boundary that can enforce it. The founder's standing rule is to decide the architecture now rather than revisit it later.

**The facts about what a payer pays a doula for (the payer, its codes and modifiers, rates by region and by effective date, limits, and sources with check dates) live in one data file under `api/`, which the BFF embeds. `site/` and `app/` read generated copies, and a parity spec fails the build when a copy differs. The site's copy, meaning its sentences and captions, stays in `site/`. Rates are never edited in place: a change adds a dated row.**

## The decision

### What is shared, and what is not

**Shared:** the payer and the jurisdiction; each billable service's code, its modifiers as their own field (today `'T1033 HD'` fuses the two), its unit, its rate in cents by region, its limits, and its sources with the date each was read.

**Not shared:** the intro paragraphs, the labels, the `detail` sentences, the captions, and the UTM tagging of source links. Those are site copy, reviewed and read aloud under [ADR-0068](0068-site-copy-is-reviewed-by-an-agent-that-did-not-write-it-and-read-aloud-by-the-founder.md), and they stay in `site/src/lib/`, keyed to the shared records by jurisdiction and service id. The site joins the two at build time.

### Where it lives, and why there

The canonical file is JSON under an `api/internal/` package, read with `go:embed`. A generator script writes a byte-identical copy into `app/src/lib/` and `site/src/lib/`. A spec in each consumer fails when its copy differs from `api/`'s. This is the shape the common-password list already uses ([#1539](https://github.com/markgoho/doula-cloud/issues/1539), `app/src/lib/commonPasswords.spec.ts`), for the same reason: `go:embed` cannot reach outside `api/`, and the API image's build context is `api/` alone (`api/Dockerfile` copies `.`).

Each copy lives inside its consumer's own tree, so a change to the canonical file and its regenerated copies lands in one PR that touches `api/`, `app/` and `site/`. That runs all three CI jobs under the path filters of [#3355](https://github.com/markgoho/doula-cloud/issues/3355) and redeploys each. A shared top-level directory would run no job and trigger no deploy unless the filters were taught to name it.

The app needs its own copy because DoulaCloud is offline-maybe ([ADR-0059](0059-going-offline-is-adopted-for-its-principles-and-the-app-is-offline-maybe-by-launch.md)): a doula logging a Visit with no signal still sees "visit 8 of 8" from the bundled data. The BFF still decides. The app's copy only warns early.

### Effective dates, and history kept

Every rate carries `effectiveFrom` and, once superseded, `effectiveTo`. A superseded rate stays in the file; today the site drops it (Colorado's 2025 rates). A claim's amount comes from the row in force on its date of service, never from "the current rate". A claim line also stores the code, rate and limits it was checked against, so it never depends on the file staying unchanged. That stored record is the audit trail for "why was this billed at this amount" (CLAUDE.md's audit-trail expectation), and git history is the audit trail for the file itself: who changed a rate, when, and in which PR.

### Limits as data, not prose

`max` is a bare count today, and every other limit lives in `detail` sentences or in [`medicaid-doula-fees.md`](../research/medicaid-doula-fees.md). The file models each limit the research has found:

| Limit | Example |
|---|---|
| Units per visit, per day, per pregnancy or per year | Utah: T1032, 32 units a year |
| Visits per pregnancy | New York: 8 |
| Once per period | Kansas: T1033 once in 280 days |
| A dollar cap across services | Massachusetts: visits up to $800 a perinatal period; South Dakota: $1,800 a pregnancy |
| Alternative codes, one of which is billed | California and DC: the birth codes |
| A count that depends on the member | New Jersey: 8 or 12 visits by age |
| A limit that prior authorization lifts | Arizona, Ohio |

A limit the model cannot express yet is recorded as unmodeled, with its source. The check then warns and never refuses on it, so a missing rule never blocks a real claim. Each one says in `because` why it is not counted, and a fact that is not a limit goes in `notes`, which no Claim shows ([#4534](https://github.com/markgoho/doula-cloud/issues/4534)).

### Payers beyond fee-for-service Medicaid

A Managed Care plan usually publishes no rate. Its record names the state program it follows, and may carry its own rate or say "rate not published". TRICARE is one payer whose rates vary by locality, which is the same region field New York City's differential uses. A commercial payer for superbills (#3374) carries codes and no rates.

### How a change lands, and who rechecks it

A rate change is a PR that adds a dated row, cites the source with the date it was read, and regenerates the copies. It goes through the same primary-source rule as [`medicaid-doula-fees.md`](../research/medicaid-doula-fees.md). The research doc's "What to do next" list becomes a recheck schedule in the file itself: each jurisdiction carries a `recheckBy` date, set from its rate's known expiry or else a year from its check date. A spec lists the jurisdictions past their `recheckBy`, as a list that fails the build, in line with the founder's block-over-warn rule. DC's CY2026 rates, which expire 2026-12-31, are the first case.

The move from `medicaidFeeStates.ts` lands with the first consumer outside `site/`, most likely the superbill build of #3374, not before. Until then the site keeps reading its module unchanged.

## Why the others lose

- **A database table the BFF owns, read by the site at build time.** [#3341](https://github.com/markgoho/doula-cloud/issues/3341) (PR #3357, 2026-12-13) has just removed the database from the site build, so this shape would reverse that. A rate change would also be a goose migration, which is a deploy anyway and buries the diff in SQL. The table would need its own change history for the audit trail, where git already keeps one.
- **The TypeScript module as canonical, with Go generated from it.** The boundary that refuses a claim would be downstream of the marketing site, and Go codegen from TypeScript needs a TypeScript runtime in the API's build or a committed generated file that is as good as a copy. Prose and facts are mixed in that module today, too.
- **One file in a shared top-level directory.** `go:embed` cannot reach it, the API image cannot see it, and no CI job or deploy would run on a change to it without new filters.
- **Each consumer keeps its own facts.** This is the status quo, and it lets the site's calculator and the BFF's limit check disagree about a rate with nothing to catch it.

## Consequences

- Superbill export (#3374) and the claims grillings (#3381, #3383) read codes and limits from this file. Their specs name the record shape rather than invent one.
- The first PR that moves the data also rewrites the site's types to read it. That PR must keep the Medicaid fees tool's rendered output identical, with the existing site specs as the check.
- The data file gains no copy that has to pass ADR-0068's read-aloud, since nothing in it is read on screen.
