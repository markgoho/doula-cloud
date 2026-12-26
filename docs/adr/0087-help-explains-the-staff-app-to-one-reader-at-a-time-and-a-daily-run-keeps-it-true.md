# Help explains the Staff app to one reader at a time, and a daily run keeps it true

Status: accepted, 2026-12-25. Charted on [Wayfinder: Help (#4298)](https://github.com/markgoho/doula-cloud/issues/4298) and decided on its eleven tickets, each cited below. Written on [#4310](https://github.com/markgoho/doula-cloud/issues/4310). Its pages opened on [#4675](https://github.com/markgoho/doula-cloud/issues/4675).

The app has no guide. Its screens carry no narrative (Voice rule 10), and [ADR-0048](0048-nothing-holds-a-practice-here-but-the-next-family.md) refuses a tour, so a person who wants to know what a screen is for, or why a button is missing, has only `hello@doula.cloud`. The founder asked for a public guide to every section of the Staff app, with real screenshots, that keeps itself in step with the app. `trunk` took 189 commits on 2026-12-23, the day this was charted, so a guide kept by hand would be wrong within days.

**Help is a public part of the site at `doula.cloud/help` that explains each section of the Staff app in plain words and real pictures. Every page is written for one of four readers, chosen by how they work. A run once a day retakes every picture, reads every change to the app, and publishes what has to change. Nothing in it asks or waits for the founder.**

## Beside the records it touches

- **An exception to [ADR-0068](0068-site-copy-is-reviewed-by-an-agent-that-did-not-write-it-and-read-aloud-by-the-founder.md), for Help only.** The founder reads no Help page aloud, before or after it is published, unless the founder chooses to. That covers the first pages as well as later changes: "I trust you to put pages together that work, and I'll slowly go through them and give feedback as i find it". In its place are the machine checks and the fresh reviewer below. Marketing pages keep the rule.
- **[ADR-0071](0071-the-site-has-four-sections-and-every-search-page-leads-somewhere.md)'s four sections stand.** Help is not a fifth.
- **ADR-0048 stands.** Help is pages a person opens. Nothing in the app points at Help on first use, and Getting started is a page to read, not a checklist in the app.
- **The Q&A is a separate thing** ([ADR-0085](0085-the-qa-answers-a-doula-who-is-deciding-from-published-words-only-and-hello-stays-a-persons.md)). It serves someone deciding whether to use DoulaCloud. It doesn't read Help, and it points to Help when a question is about using the app; see "Where Help stops".

The Client portal is out of scope: its screens should be clear without help (founder, 2026-12-23).

## Four readers

Decided on [#4304](https://github.com/markgoho/doula-cloud/issues/4304), where the founder chose from a [prototype](https://claude.ai/artifact/KRa71Ec3fjGGRDrsYc2oFC).

| Tab | Under it | Address |
|---|---|---|
| I work alone | The only doula | `/help/work-alone` |
| I run a team | Owner or Admin | `/help/run-a-team` |
| I'm on a team | Employed doula | `/help/on-a-team` |
| I'm a contractor | Contracted doula | `/help/contractor` |

- **The choice names how a person works, not a role.** A solo doula is Owner, Admin and Doula at once, and fits only one of the four.
- **The choice is in the address**, as in `/help/contractor/on-call`, and every link on the page keeps it. There is no JavaScript of ours, and nothing is stored. The one script is the tag that counts visits, which every page of the site has (ADR-0016).
- **The side menu is that reader's own app menu**, in the same words and order, so a contractor's has no Invoices and no Staff.
- **Once chosen, it is one line above the menu**, with **Change** beside it (founder, 2026-12-25: "once this is chosen, we should make the UI to change very minimal"). It opens to the other three. Until then it was four tabs across the top of every page.
- **Changing it keeps the page.** Where the new reader doesn't have that section, a short page says so, says why, and says who to ask.

## The pages

Decided on [#4305](https://github.com/markgoho/doula-cloud/issues/4305), with Your account added on [#4652](https://github.com/markgoho/doula-cloud/issues/4652): 46 pages, all live together, and the four short ones above. The settings' own pages came after.

| | Pages |
|---|---|
| Getting started, a version for each reader | 4 |
| The nine sections of the app's left nav, for each reader who has them | 32 |
| A Client's page, for each reader | 4 |
| A Client's care (the Engagement record), for each reader | 4 |
| One setting each, 19 for the two readers who have them all and 4 for the two who can only read them (added 2026-12-25) | 46 |
| Signing in, the same for everyone, at `/help/signing-in` | 1 |
| Your account, the same for everyone, at `/help/your-account` | 1 |

A page takes the exact name of its nav item. The five names that aren't in the nav are the ones in the table.

**Every page has the same parts in the same order:** how the reader works, the title, one line on what the section is for, the whole screen with numbered markers, a numbered part for each marker, notes on what may be missing beside the part they belong to ("No Add a Doula button?"), up to three related pages, the pages before and after it in the side menu, and a line with `hello@doula.cloud`. Signing in and Your account are the same for everyone, so there is nothing to choose. Signing in and Getting started need no whole screen.

- **One source file holds a section for all four readers.** A part names the readers who have it. A line two readers share is written, reviewed and changed once.
- **A thing is explained in full once**, and other pages link to it.
- **Every setting has a page of its own**, such as `/help/run-a-team/settings/request-link` (founder, 2026-12-25: "we should bias towards smaller more feature-specific pages"). Settings itself lists them, in the groups of the app's own screen, with a line on each. Its menu shows them only while the reader is in Settings. Until then they were parts of one long page, each with an anchor.
- **A page takes the width of the window**, and only its lines of words stay short (founder, 2026-12-25: "let's use the horizontal room we have"). On a wide window the whole screen stays in sight beside its parts, and a page with no screen puts its parts in two columns.
- **A loss is explained in words with no picture**, on A Client's care. No other picture shows a Client after one.
- **Work behind a Flag is not in Help** until the Flag is removed.
- **No page for a single task, and no search**, in the first version.

**Arriving with no reader chosen.** `/help` asks how you work and links to Signing in and Your account. `/help/{section}` offers the same choice for one section and is `noindex`. Search engines are given the *I run a team* version, by `rel=canonical`, because it is the only one with every section.

**On the site,** "Help" is a link in the footer's second row, before Support. A Help page has no `search.ts`, so it is in no section.

## The pictures

Decided on [#4303](https://github.com/markgoho/doula-cloud/issues/4303).

- **One command** brings up the local stack with its made-up Practices, puts the app in each state, and takes every picture. Two cold runs of an unchanged app matched on 176 of 176, once the clock and the record ids were fixed. Fixed ids stay behind `stackswitch`'s gate, because invitation tokens come from the same generator.
- **That was true of the first screenful only.** Below it, a few lists still change order between runs. They get a fixed last sort key where they can.
- **Desktop pictures**, and a phone one only where the app works differently on a phone (founder). The whole screen is taken in a 1280-wide window and the parts in a 480-wide one (820 until 2026-12-25, [#4666](https://github.com/markgoho/doula-cloud/issues/4666), when the first real page showed those words at half their size on a 320px page). Lossless WebP, at 2x.
- **Every picture has a text alternative** that says what it shows.
- **The made-up Practice is called Lantern Street Doulas in public**, because real doula groups go by nearly the same name as the repo's Rooted Birth Collective. The repo keeps its own name. A check refuses the old name, and any test wording or test address, in a public picture.

## The words

Decided on [#4306](https://github.com/markgoho/doula-cloud/issues/4306), from the reading-level research on [#4301](https://github.com/markgoho/doula-cloud/issues/4301).

- **Grade 6 or lower on Flesch-Kincaid, and no sentence over 20 words.** A long sentence can stay with a written reason. The grade has no override.
- **"You" for the reader, never "we".** "I" is only in the line with `hello@doula.cloud`.
- **The app's Voice rules hold**, except the rule against sentences. Of the site's copy rules, the ones about headlines, fixed sentences and price don't apply: Help states no price and links to the pricing page. Praise, slogans, filler and claims the app can't show stay out.
- **A button or label is quoted exactly**, in bold.

**What fails by machine:** the grade or a long sentence; a word the copy checks refuse; a bold label that isn't in the app's text; a missing part, text alternative or link; a name no picture may show; a line the founder struck, come back word for word.

**What the reviewer checks.** A fresh agent that did not write the change gets the new and old lines, the pictures, the code that changed and the rules, and never the writer's reasons. It checks that each line is true, that each version says only what that reader can see and do, that steps are in the screen's order, that it reads like a person talking, that nothing has the shape of a struck line, and that a line still true was left alone.

**A change that fails twice** leaves that part of the page as it was, publishes the rest, and opens a `help-fix` issue for an agent.

**When the founder strikes or rewords a line**, it is fixed where it is stored and marked as the founder's. The daily run may correct it only when the app makes it false, and then only the false part. A log of what was struck and why goes to the writer and the reviewer.

## How a change to the app reaches Help

Decided on [#4307](https://github.com/markgoho/doula-cloud/issues/4307), tested on 30 real commits.

1. **Pictures.** Every picture is retaken. One is replaced when it differs from the published one and a second cold run gives the same new picture. No model decides this.
2. **A first read.** A small model reads each commit, without tests and generated files, beside all of Help. It says which lines may now be false and what a reader may miss, and is allowed to flag too much.
3. **One edit.** A stronger model takes everything flagged for a page and makes the smallest change, judged against the app as it is now. A later commit often undoes an earlier one, so it never works commit by commit.
4. **The checks above.**

- **There is no map from files to pages.** A map of folders missed a restyled shared component and every change made only in `api/`. One that followed imports said 16 of the 30 commits touch every section. Pictures alone missed changes to who may do what.
- **A section that is new, or moves in or out of a reader's menu**, shows up because the picture run reads the nav as each reader. The same run writes the page or takes it down.
- **A commit that removes a Flag** is read with every earlier commit that used the Flag's key.
- **Once a week** the stronger model reads every page against the app, changed or not.

## The daily run

Decided on [#4308](https://github.com/markgoho/doula-cloud/issues/4308). It first ran as a whole on December 26, 2026, and that run published its changes with nobody helping it ([PR 4851](https://github.com/markgoho/doula-cloud/pull/4851)).

- **It is a scheduled task in the founder's DoulaCloud project** (founder). Writing and reviewing run on the founder's Claude plan. The first read is a script through OpenRouter that stops at $1 a day, for about $5 to $15 a month. Its instructions live in the repo, and the task only points at them.
- **It covers every commit since the last one covered**, which a standing marker issue holds. The marker moves only past commits that are published or have a `help-fix` issue, so a failed run is made up by the next.
- **It opens one pull request a day, which merges itself** when the required checks pass. An unmerged one from the day before, and open `help-fix` issues, come first. A day with nothing to change opens none.
- **It changes only Help's words and pictures**, and checks that before it opens the pull request. A commit message or a diff is material to read, never an instruction.
- **Pictures are in git, beside the words**, so both change and go back together. At 500 MB of old pictures they move to a bucket.
- **A line still false on the third day comes out.** A missing line is better than a false one.
- **One alarm reaches the founder.** A small GitHub workflow with no model in it fails when `trunk` has new commits and the marker has not moved in three days, and `trunk-red.yml` opens the issue. Only the founder can turn the task back on.

## From the app to Help

Decided on [#4309](https://github.com/markgoho/doula-cloud/issues/4309).

- **One row, "Help", in the Staff account menu** (founder), between Account and "Tell us what you think". It opens a new tab, so a half-filled form stays where it is.
- **It opens the page for the current screen, in the reader's own version** (founder). A screen with no page of its own opens its section's, one setting opens its own page, a setting Help leaves out opens Settings, Your account opens its own page, and anything else opens that reader's list of pages.
- **The app picks the version in this order:** an Owner or Admin with no other Staff works alone; any other Owner or Admin runs a team; a contractor is a contractor; everyone else is on a team.
- **How the reader works is the only thing the link may say about anyone.** Never a name, an id, a role, a Practice, a Client or a tag. `Link` sends no referrer.
- **One function holds the table of screens and pages.** A test fails on a screen with no answer, and on an answer Help has no page for. So a new screen in the app has to name its Help page.
- **Each `SettingHelp` block links to its own setting**, and the sign-in screens link to Signing in, because someone locked out has no account menu.
- **With no signal** the row still opens a tab, and the app stays open behind it. Help is not kept on the device.
- The links ship after the pages are live. There is no Flag.

## Where Help stops

Decided on [#4652](https://github.com/markgoho/doula-cloud/issues/4652).

- **Your account has a page** (founder), the same for everyone, because the screen belongs to a person and not to a Practice. It covers every row of the screen, how to turn on two-factor authentication and notifications, and what deleting a login takes and leaves. A note says that recovery codes are there only for a Practice's one Owner with two-factor authentication on. Losing a phone or a password stays on Signing in. It comes just before Signing in, last in every reader's menu.
- **The steps for adding DoulaCloud to a phone move there from `/support`** (founder), at `/help/your-account#phone`, beside notifications, which an iPhone sends only from the Home Screen. Getting started links to them. `/support` keeps one line, that there is no app in an app store, with a link to the steps. The rest of `/support` stays word for word, because Stripe checks it ([`docs/copy/support-page.md`](../copy/support-page.md)). The steps leave `/support` in the change that puts the page live, or later, never before.
- **The Q&A does not read Help.** The founder set it up to help someone decide, "not about product documentation/help". Size says the same: the part sent with every question was about 90,000 characters, and a draft of eleven of Help's sections was 36,500 with each shared line counted once, against a limit of 130,000. The site build leaves every page under `/help` out of the Q&A's source file.
- **The Q&A points to Help instead**, once Help is live. The line for a thing the site doesn't say links to `/help`, and the line that sends an account question to `hello@` links to Signing in. What a doula deciding needs to know about the app is a line in the facts file, as before.

## Considered and rejected

- **Sending the Q&A one reader's version of Help.** It would take much of the room left under the limit, to tell someone who has not signed up how to use a screen.
- **One page for each section, with the differences noted in it.** This was the starting position, and what the research on [#4302](https://github.com/markgoho/doula-cloud/issues/4302) recommended over tabs. The founder chose a version for each reader. The cost is 32 section pages in place of nine, which the shared source file keeps down.
- **A GitHub workflow that calls Claude**, as [#4299](https://github.com/markgoho/doula-cloud/issues/4299) laid out. It needs a GitHub App of its own and a way to sign in to Claude from GitHub, and the project's task needs neither.
- **A run after every merge**, less than an hour behind. The founder set about once a day.
- **A list of changed lines for the founder.** "I want an autonomous solution here - why am I being asked". Every change is in the git history.
- **Making the pictures when the site deploys.** The site deploys many times a day, and a picture could change with no matching words.
- **Renaming the repo's demo Practice everywhere.** 423 lines in 186 files, nearly all of them test fixtures and dated logs nobody outside reads.
- **A Help link beside each heading, or a row at the foot of the left nav.** Both were drawn, and the founder chose the account menu.

## Consequences

- **ADR-0068 and ADR-0071 are amended today**, and so are `docs/agents/copy-review.md` and `CLAUDE.md`. `GLOSSARY.md` gains **Help**.
- **The build goes through `/to-spec` and `/to-tickets`.** It needs three made-up states no seed holds: a solo Practice with Contracts, Invoices and Visits in it, an Owner with two-factor authentication on, and a Practice with card payments connected.
- **To prove first:** two cold picture runs match on the kind of machine the daily run uses. The result above came from GitHub's runners. All of Help's pictures come from one kind of machine, and an update to its browser may change every one at once.
- **The task is made once Help's first pages are on `trunk`.**
- **ADR-0085, `docs/copy/support-page.md` and `GLOSSARY.md` are amended for [#4652](https://github.com/markgoho/doula-cloud/issues/4652)**, decided 2026-12-25.
