# Reading a doula's own contract: the evals

A doula pastes the contract they already use, and a model sorts it into sections, details to fill in, and topics it says nothing about. This folder measures how well a model does that, before anything is built (#4593, under #4592). The feature itself is on hold.

The model never writes. It points at lines and at exact words, and code does the rest, so the contract's own wording is what the app would keep.

## Run it

| Command, from the repo's root                                                               | Cost        | What it does                                               |
| ------------------------------------------------------------------------------------------- | ----------- | ---------------------------------------------------------- |
| `bun scripts/contract-evals/run.ts`                                                         | Free        | Reads the set and shows that its right answers score full  |
| `bun scripts/contract-evals/run.ts --rules`                                                 | Free        | Scores `rules.ts`, the best that patterns alone can do     |
| `bun scripts/contract-evals/run.ts --answers run.json`                                      | Free        | Scores a saved run again, after the scoring or bar changes |
| `bun scripts/contract-evals/run.ts --model <name> --runs 5 --spend <dollars> --save <file>` | Costs money | Asks a model for every open contract, five times           |

A model run needs `--spend` and stops before a call that could pass it. `--host` pins one of OpenRouter's hosts, `--effort` sets how long the model thinks, and `--held-out` adds the held-out contracts. Every call asks for a host that keeps nothing it is sent.

Nobody has run a model on this set yet. `instructions.txt` is the text tried on two real contracts on December 24, 2026, with lines added for hours and rates.

## The contracts

`contracts/` has 15, all invented: 11 open and 4 held out. Each file's header says what makes it hard. The names, prices and addresses belong to no one.

A held-out contract shows whether the instructions work on contracts nobody tuned them for. The report gives its totals and never says where it went wrong. Once somebody changes the instructions because of one, it is an open contract: take `held-out` off its header and write a new one.

A real contract is another person's work and can hold a real family's details, so none goes in this repository. Mark one up in a folder outside it and add `--also <folder>`.

## The marks

The pasted text and the right answer are one file, so they can't disagree. Above `---` are `kind`, `hard`, `missing` (the topics the contract says nothing about), `unsure` (topics a fair reader could answer either way, which aren't scored) and `held-out`. Below it, each line starts with one mark:

| Mark                            | The line is                                                              |
| ------------------------------- | ------------------------------------------------------------------------ |
| `# `                            | A heading that starts a section                                          |
| `#? `                           | A sub-heading, where a cut is allowed and not needed                     |
| `> `                            | The start of a paragraph or a list item                                  |
| two spaces                      | The rest of the line above                                               |
| `~ `                            | A line that could be either, which isn't scored                          |
| `x sign `, `x page `, `x note ` | A signature, a header or footer, or a note to the doula. It is taken out |
| `@section Title`                | Not a line. The next one starts a section that has no heading            |
| `@section? Title`               | The same, where a cut is allowed and not needed                          |

`⟦price:$900⟧` is a detail, with the name `details.ts` gives it. `⟦not:$400⟧` looks like a detail and isn't one.

## What is a detail

A detail is what changes from one client to the next. That settles the two cases #4593 asked about:

- **A group's own name for its doulas** isn't a detail. It is the same in every contract the group sends.
- **A number of weeks**, such as when on call starts, isn't a detail, and neither is a deposit, a shortest shift or a notice period. They are the Practice's own rules.
- **Hours and rates** are details when they are this client's: the hours booked, and what an hour costs. Where the app can't hold one, `other` is right too, since the doula still gets a blank.
- **A price on a list of packages** isn't a detail. The blank for the package this client chose is.

## The bar

| What                                               | Bar                      |
| -------------------------------------------------- | ------------------------ |
| Answers that can't be used                         | None, in any run         |
| Words lost, doubled or written over                | None, in any run         |
| An earlier client's name, date or price left in    | None, in any run         |
| Sections, details, missing topics, signature lines | 95% each, on average     |
| Paragraphs and list items                          | 97%, on average          |
| Words wrongly marked as a detail                   | 1 a contract, on average |
| Time                                               | 19 of 20 under 15 s      |
| Cost                                               | Under 5 cents a contract |
| Held-out contracts against the open ones           | At most 3 points behind  |

The first three allow nothing, because a doula can't be expected to spot them: a sentence that is gone, or another family's name, would go out in a contract someone signs. The rest are things the doula sees on the screen and can put right in a press or two.

The numbers are proposed, not agreed. They live in `BAR` in `report.ts`.
