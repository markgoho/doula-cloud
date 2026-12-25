# `/ask` — the Q&A's own words

**Draft of 2026-12-25, written on [#4570](https://github.com/markgoho/doula-cloud/issues/4570), under [ADR-0085](../adr/0085-the-qa-answers-a-doula-who-is-deciding-from-published-words-only-and-hello-stays-a-persons.md).** This is every line of the Q&A that a model doesn't write. An answer comes from [`qa-facts.md`](qa-facts.md) and the site's pages, and is the one thing here that no person reads first.

**Pass two, the founder's read-aloud, is not yet done.** It is one sitting with `qa-facts.md`. The founder turned the Flag on first, on 2026-12-25.

## How this file is read

The site build reads the three tables below, one row to a line, so a line's words are written here and nowhere else. A name is in backticks, lowercase with hyphens, and is used once in this file. Text outside the tables is for the people building the page. The page fills in `{guide}` with the title of the guide it links to. In `unknown` the word "Help" links to `/help`, and in `person` the words "Signing in" link to `/help/signing-in`; `api/internal/question` holds both titles.

The line for a mixed question is the fixed line of the part that was turned away, added after the answer.

## The page

| Name | Line |
|---|---|
| `title` | Ask a question about DoulaCloud |
| `description` | Ask what DoulaCloud does or what it costs, and get an automated answer. |
| `heading` | Ask a question about DoulaCloud |
| `lead` | DoulaCloud is software for running a doula practice, built by Mark in Rochester, New York. |
| `notice` | The answer is automated and can be wrong. DoulaCloud keeps your question and the answer, so leave out names and health details. |
| `notice-link` | Privacy Policy |
| `starters` | Press a question |
| `more` | More questions |
| `asked` | You asked |
| `key-enter` | ask |
| `key-down` | choose a question |
| `key-down-name` | Down |
| `key-escape` | clear |
| `label` | Your question |
| `button` | Ask |
| `writing` | Writing the answer |
| `ready` | Answer ready |
| `source` | Automated answer, from |
| `ways-in` | Questions about DoulaCloud |
| `own-question` | Ask another question and get an answer now |
| `ask-needs` | Ask if DoulaCloud does what you need |
| `ask-counts` | Ask what counts as another birth |
| `footer-link` | Ask a question |
| `menu-link` | Ask |

Where each one goes: `heading` stands over the box, and a screen reader hears `label` as the box's name. Under them stand the questions to press, whose list a screen reader hears as `starters`. An answer takes the list's place, and `more` brings the list back. `asked` is the heading over the questions already asked, once there is more than one, or while the list is open over the only one. `key-enter`, `key-down` and `key-escape` stand under the box, each after a picture of its key (a screen reader hears the arrow as `key-down-name`), and are left out on a touch screen. `lead` stands at the foot until the first question, and `notice` stays there. `writing` is on the screen, and a screen reader hears `writing`, then `ready` and the answer. `source` stands under each answer, before the links to its pages, and is left out when the answer names no page. The character count is the app's own ("You have 99 characters remaining") and shows only within 100 characters of the limit. `ways-in` is the heading over the three questions near the foot of home, pricing, every guide, tool, comparison and legislation page, and each list of them, and `own-question` is the link under them. `ask-needs` ends the section that says what DoulaCloud doesn't do, on the home page and on each page that has one, and follows "start with your next client" on each comparison page. `ask-counts` ends "When it's another $20" on pricing. Each finishes "I want to", and stays a plain link so that the waitlist is still the one button on the page. `footer-link` is on every page, and `menu-link` is last in the top menu, which a Practice's own page doesn't have. The first screen of the home page and the page for an address that doesn't exist link here in their own words.

## Fixed lines

| Name | When | Line |
|---|---|---|
| `care` | The question is about care in pregnancy or birth | This page can't give advice about care in pregnancy, birth or after. Ask a midwife, doctor or nurse. If someone is in danger now, call 911. |
| `law` | It is about what the law means for the person asking, and no guide covers it | This page can't say what the law means for your practice. A lawyer in your state can. |
| `law-guide` | The same, and a guide on the site covers it | This page can't say what the law means for your practice. A lawyer in your state can. This guide may help: {guide} |
| `person` | It is for a person at hello@ | Email hello@doula.cloud. A person reads every email. If you can't sign in, read the Signing in page. |
| `else` | It is about anything else | You can ask here about DoulaCloud, what it costs, and the guides on this site. |
| `unknown` | The site doesn't say | This site doesn't say. Help shows how things are done in DoulaCloud. For anything else, email hello@doula.cloud. A person reads every email. |
| `failed` | A model failed, was too slow or failed the check, or the sorting was unsure | There's no answer to show for this question. Email hello@doula.cloud. A person reads every email. |
| `try-again` | No connection, or too many questions at once | Your question wasn't answered. Try again. |
| `empty` | Nothing was typed | Enter your question |
| `too-long` | Over 500 characters | Your question must be 500 characters or fewer |
| `limit-hour` | 10 questions in an hour from one address | You've asked 10 questions in the last hour. Try again in an hour, or email hello@doula.cloud. |
| `limit-day` | 30 questions in a day from one address | You've asked 30 questions today. Try again tomorrow, or email hello@doula.cloud. |
| `unavailable` | The site's 300 questions in a day are used, the $50 is spent, or the Flag is off | This page isn't answering questions right now. Email hello@doula.cloud. A person reads every email. |
| `no-script` | JavaScript is off | Turn on JavaScript to ask a question here, or email hello@doula.cloud. |

The box goes away at `limit-hour`, `limit-day`, `unavailable` and `no-script`, and stays at every other line. At `try-again`, `empty` and `too-long` the words stay in it.

## Questions to press

Three to a page. A page without three of its own in this table shows three that fit it, which `WAYS_IN` in `site/src/lib/ask.ts` names. `/ask` lists its own three, then `twins`, `book-visit` and `client-side`, which `site/src/lib/ask.ts` names. A link carries the name after `/ask#`, never the words. The page beside a question here answers it. The three on `/ask` are answered by `/pricing`, `/doula-on-call-schedule` and `/`.

| Name | Page | Question |
|---|---|---|
| `cost` | /ask | What does it cost? |
| `share-on-call` | /ask | Can my second doula and I share on-call days? |
| `data-out` | /ask | Can I get my data out if I leave? |
| `quiet-month` | / | What do I pay in a month when I don't take anyone on? |
| `client-side` | / | What does my client see? |
| `book-visit` | / | Can my client book a visit? |
| `twins` | /pricing | Do twins cost more than one baby? |
| `postpartum-only` | /pricing | What does postpartum care cost on its own? |
| `refund` | /pricing | Can I get a refund for Credits I bought and haven't used? |
| `contractor-sees` | /contractor-doulas | What can a contractor see? |
| `bill-medicaid` | /doula-medicaid-billing | Can I bill Medicaid with DoulaCloud? |
| `honeybook-year` | /compare/honeybook | What would six births a year cost me? |
| `honeybook-backup` | /compare/honeybook | What does my backup see? |
| `honeybook-team` | /compare/honeybook | Does adding a doula change the price? |
| `dubsado-year` | /compare/dubsado | What would six births a year cost me? |
| `dubsado-backup` | /compare/dubsado | What does my backup see? |
| `dubsado-team` | /compare/dubsado | Does adding a doula change the price? |
| `doulado-year` | /compare/doulado | What would six births a year cost me? |
| `doulado-team` | /compare/doulado | Does adding a doula change the price? |
| `doulado-backup` | /compare/doulado | What does my backup see? |
