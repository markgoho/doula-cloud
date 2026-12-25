# `/how-many-doulas`: a count from the public registers

**Draft of 2026-12-11, written on [#3093](https://github.com/markgoho/doula-cloud/issues/3093), under [ADR-0069](../adr/0069-search-pages-start-before-launch-and-each-is-rewritten-in-a-doulas-words.md).** It is a data page, one of the search pages: someone who searches for how many doulas there are, or how many doula organizations, lands here and can cite the number, the date and the method. The founder's read-aloud (pass two) is deferred by his standing instruction of 2026-12-11 to after the deploy, and has not happened.

The page is data, not a sales page. It carries one short line about DoulaCloud and no waitlist card, and no count of DoulaCloud users anywhere ([ADR-0044](../adr/0044-the-founder-goes-where-doulas-already-gather-and-the-site-is-arrived-at.md)).

## Why this address

`/how-many-doulas`. The question a person types is "how many doulas are there", so the address says it in those words. It is short, it names the question and not the register, and it is not taken by an existing route. A longer address such as `/data/doula-registers` was passed over because the scheme allows a free top-level slug and a data page needs no folder.

## Where the numbers come from

`scripts/doula-registers.ts` queries the NPPES NPI Registry API and writes `site/src/lib/data/doula-registers-<date>.json`. The page reads the newest dated file at build time and never calls the API. `scripts/doula-registers.test.ts` covers the deduplication, the split by ZIP prefix and the counting, with the network call replaced.

The run of 2026-12-25 (UTC), the one before launch, made 724 requests. Five searches reached the 1,200-record cap (people in California, Florida, Michigan, New York and Washington), and each was split by two-digit ZIP prefix. None was still capped after the split. Every record returned listed the doula code.

| Count, 2026-12-25 | Doula as primary taxonomy | Doula as any taxonomy |
|---|---|---|
| People (NPI-1), whole country | 20,295 | 22,346 |
| Organizations (NPI-2), whole country | 2,095 | 2,520 |
| People, New York | 1,411 | 1,518 |
| Organizations, New York | 113 | 125 |

The run of 2026-12-11 counted 22,183 people and 2,488 organizations with doula as any taxonomy, and its file stays. The run of 2026-12-11 is lower than the first-run notes on the issue (2,588 organizations nationally, 125 in New York, at least 1,505 people in New York). The first run summed per-state searches, and a record whose mailing address is in one state and whose practice location is in another matched both. The script counts a record once, in the state of its practice location, and the numbers also move day to day.

## Rerun cadence

Once a year, and again right before DoulaCloud opens in January 2027. Each run adds a new dated file and the older files stay.

## Sources

| Fact | Source | Checked |
|---|---|---|
| Code 374J00000X is "Doula", Individual section, new 7/1/2009 | NUCC taxonomy code set v26.1, <https://www.nucc.org/images/stories/CSV/nucc_taxonomy_261.csv> | 2026-12-11 (read from the file) |
| Counts | NPPES NPI Registry API, <https://npiregistry.cms.hhs.gov/api-page>, version 2.1, run by the script | 2026-12-25 |
| The monthly full file is the exact method | <https://download.cms.gov/nppes/NPI_Files.html> | 2026-12-11 (page loads; file not used) |
| 459 rows, 458 unique NPIs, "Revised: December 2026", self-reported, fee-for-service only | NYS Medicaid Fee-for-Service Doula Directory, <https://www.health.ny.gov/health_care/medicaid/program/doula/directory/directory.htm>, read in the founder's own browser | 2026-12-25 (463 rows and 460 unique NPIs on 2026-12-09) |

The directory refuses automated fetches (HTTP 403). The page says the counts come from a browser and gives the date, and the sources block on the page lists the directory as checked on 2026-12-25. The table holds one hidden row, "There are no providers in this county", which is not counted.

## The page's other strings

| Where | Words |
|---|---|
| `<title>` | How many doulas and doula organizations are in the public registers — DoulaCloud |
| Meta description | A count of the doulas and doula organizations that the national provider register (NPPES) lists, by state, with the exact query, the date it was run and what the count leaves out. |
| Last line | Last updated, then the run's date (the search page frame's own) |

## Claims to check in review

- "The register lists active NPIs only": the NPI Registry's search page says it "is a free directory of all active National Provider Identifier (NPI) records", and that the API supplies the same directory ([NPI Registry](https://npiregistry.cms.hhs.gov/search), read 2026-12-11). Every record in the run also had status "A" (active).
- "Holding an NPI doesn't mean a doula is practicing today, and a doula without one isn't counted": what the method shows, not a count. The Registry adds that an NPI "does not ensure or validate that the Health Care Provider is Licensed or Credentialed". An earlier line, that a doula who has never billed an insurer may not have an NPI, was cut on 2026-12-11 because no CMS page could be read to source it.
- No claim is made about how many of the listed doulas work today, which doulas are certified, or how DoulaCloud compares with anything.
