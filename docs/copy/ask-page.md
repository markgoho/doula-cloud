# `/ask` — the Q&A's own words

**Draft of 2026-12-25, written on [#4570](https://github.com/markgoho/doula-cloud/issues/4570), under [ADR-0085](../adr/0085-the-qa-answers-a-doula-who-is-deciding-from-published-words-only-and-hello-stays-a-persons.md).** This is every line of the Q&A that a model doesn't write as it is asked. Any other answer comes from [`qa-facts.md`](qa-facts.md) and the site's pages, and is the one thing here that no person reads first.

**Pass two, the founder's read-aloud, is not yet done.** It is one sitting with `qa-facts.md`. The founder turned the Flag on first, on 2026-12-25.

## How this file is read

The site build reads the four tables below, one row to a line, so a line's words are written here and nowhere else. A name is in backticks, lowercase with hyphens, and is used once in this file. Text outside the tables is for the people building the page. The page fills in `{guide}` with the title of the guide it links to. In `unknown` the word "Help" links to `/help`, and in `person` the words "Signing in" link to `/help/signing-in`; `api/internal/question` holds both titles.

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

## Saved answers

Each question to press has its answer here, found by the question's exact words, and `/ask` shows it at once, with no model. The rest are for typed questions: the model that sorts a question also says whether it asks the same thing as one of these, and if so this answer is shown. Only a question that none of these answers goes to the model that writes. The founder asked for both on 2026-12-25.

A line here is true or it is changed: the daily check (`docs/agents/qa-daily-check.md`) reads these with the Facts file. "Pages" is where to read more, each by its page's own title. A detail that is only in the Facts file is on none of them. The build fails when a question to press has no answer, or a page or its title is gone.

| Name | Question | Pages | Answer |
|---|---|---|---|
| `saved-cost` | What does it cost? | [What DoulaCloud costs](/pricing) | It's $20 for each birth you take on, and your first three are free. There's no monthly fee, and adding another doula doesn't change the price. Sales tax is added where it applies. |
| `saved-share-on-call` | Can my second doula and I share on-call days? | [On-call schedules and backup for doulas](/doula-on-call-schedule) | Yes. When you're both on a birth, you can set which days each of you is on call, or alternate nights or weeks. You can each see who's on call tonight and whose days come next. |
| `saved-data-out` | Can I get my data out if I leave? | [Software for running a doula practice](/), [DoulaCloud or a spreadsheet for doulas](/compare/spreadsheets) | Yes. If you own the practice, you can download its records as one ZIP file, without a call. It has spreadsheets, your signed contracts as PDFs, and the files attached to messages. |
| `saved-quiet-month` | What do I pay in a month when I don't take anyone on? | [What DoulaCloud costs](/pricing) | You won't be charged. There's no monthly fee. You buy a Credit, which is $20 and covers one birth, only when you want one, and Credits don't expire. |
| `saved-client-side` | What does my client see? | [Software for running a doula practice](/) | Your client signs in from a link in an email and sees the contract, birth plan, visits, messages and invoices. Your client can sign the contract, pay an invoice and write to you there. |
| `saved-book-visit` | Can my client book a visit? | [Software for running a doula practice](/) | No. Your client can ask for a visit, and you add it to the schedule. |
| `saved-twins` | Do twins cost more than one baby? | [What DoulaCloud costs](/pricing) | No. Twins are one birth, so they're $20. |
| `saved-postpartum-only` | What does postpartum care cost on its own? | [What DoulaCloud costs](/pricing), [Tracking hours as a postpartum doula](/postpartum-doula-hours) | Postpartum care you sell on its own is $20, however many weeks or hours it runs, and it can be one of your first three free. If you took on the birth too, keep the postpartum visits on that birth and there's nothing more to pay. |
| `saved-refund` | Can I get a refund for Credits I bought and haven't used? | [Support and billing](/support), [What DoulaCloud costs](/pricing) | Yes. A Credit pays for one birth, and you can get the price you paid for it back for up to three years after the day you bought it. Just email hello@doula.cloud. You don't need a reason. Free Credits and used Credits can't be refunded. If you're deleting your practice, ask for the refund first. |
| `saved-contractor-sees` | What can a contractor see? | [Software for agencies with contractor doulas](/contractor-doulas) | A contractor sees only the births that contractor has said yes to: the client, the visits, the messages and the birth plan. A contractor sees the fee you agreed on, but not the price on the contract or the amounts on the invoices. A contractor who is also an owner or an admin sees everything. |
| `saved-bill-medicaid` | Can I bill Medicaid with DoulaCloud? | [Medicaid billing software for doulas in New York](/doula-medicaid-billing) | In New York you can, once it's turned on for your practice. It isn't on yet. Mark, who built DoulaCloud, will turn it on for one practice at a time after DoulaCloud opens, and you can email hello@doula.cloud to ask for it. You'll start a claim from the visits you've already written down, and see whether it was paid. It's included in the $20 for a birth. Each doula has to be enrolled in New York Medicaid. DoulaCloud doesn't send claims to Medicaid in another state. |
| `saved-six-births` | What would six births a year cost me? | [What DoulaCloud costs](/pricing) | Your first year is $60, because your first three births are free. After that, six births a year is $120. Sales tax is added where it applies. |
| `saved-backup` | What does my backup see? | [On-call schedules and backup for doulas](/doula-on-call-schedule) | On a phone, your backup sees your client's phone number, new messages, your notes from the last visit, and the birth plan. A backup from outside your practice sees only the births you've both agreed on. |
| `saved-team` | Does adding a doula change the price? | [What DoulaCloud costs](/pricing) | No. It's $20 for each birth, however many doulas are in your practice. |
| `saved-trial` | Is there a free trial? | [What DoulaCloud costs](/pricing) | Your first three births are free, and you don't need a card for them. There's no time limit on using them. |
| `saved-contracts` | Can clients sign contracts in it? | [Software for running a doula practice](/) | Yes. You write your contract once, and each client signs it online. |
| `saved-app` | Is there an app for my phone? | [Software for running a doula practice](/), [Support and billing](/support) | There's no app in an app store. DoulaCloud runs in the browser on your phone or computer, and you can add it to your phone's Home Screen. |
| `saved-texts` | Does it send text messages? | [Software for running a doula practice](/) | No. Your client gets emails, and can turn on browser notifications for new messages. |
| `saved-calendar` | Does it sync with Google Calendar? | [Software for running a doula practice](/) | No, and it doesn't sync with any other calendar. Your visits are on DoulaCloud's own Schedule screen. |
| `saved-import` | Can I import my clients from another tool or a spreadsheet? | [DoulaCloud or a spreadsheet for doulas](/compare/spreadsheets) | No. You add each client yourself. You can start with your next client, and keep the births you have now in the tool you use today. |
