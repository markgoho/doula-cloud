# Readers of the website

Four invented doulas who have not signed up, one for each kind of work, each at four stages: feels the problem, looks at tools, weighs DoulaCloud, ready. They read a page of the site before it changes and say where they stopped, what they couldn't find, and whether they'd leave.

| File | Who | Work |
| --- | --- | --- |
| [birth.md](birth.md) | Corinne Hale | Birth, on her own |
| [postpartum.md](postpartum.md) | Joy Mendes | Postpartum, by the hour |
| [agency.md](agency.md) | Denise Walcott | Owns an agency |
| [medicaid.md](medicaid.md) | Yesenia Cruz | Birth, mostly New York Medicaid |

**They are not [personas](../personas/README.md).** The ten there use the app, and each has a journey map, a test plan and an agent that can look things up in this repository. These four know nothing but the page. An agent with this repository open can't stand in for them: it already knows what DoulaCloud does.

## Running a read

Serve the changed site, then:

```bash
bun run --cwd site read:cold http://localhost:5173 /pricing
```

It prints a read from each person who would land on that page, by the "Lands on" list at the end of each stage. A page on nobody's list is read by all four while they weigh DoulaCloud. It needs `OPENROUTER_API_KEY`, and a read costs about ten cents. Where it fits in a page's review is in [`copy-review.md`](../agents/copy-review.md).

## What a read is worth

- **It finds what a page leaves unsaid, contradicts or buries.** Check each point against the page and the app before changing anything.
- **It is not evidence of what doulas want.** Each person repeats the worries written into the description, so how many of them say a thing means nothing.
- **A real doula outranks all four.** Where one says something different, the description changes.

The people are written from problems and words many doulas share. As [ADR-0088](../adr/0088-a-site-page-starts-with-the-readers-problem-in-words-doulas-share.md) asks, no detail comes from one person, and nothing here says where it was read.
