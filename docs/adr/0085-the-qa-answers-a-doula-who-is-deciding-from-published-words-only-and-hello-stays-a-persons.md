# The Q&A answers a doula who is deciding, from published words only, and hello@ stays a person's

Status: accepted, 2026-12-24. Charted on [Wayfinder: the Q&A (#4422)](https://github.com/markgoho/doula-cloud/issues/4422) and decided on its eleven tickets, each cited below. Written on [#4431](https://github.com/markgoho/doula-cloud/issues/4431). Built on [#4568](https://github.com/markgoho/doula-cloud/issues/4568), and opened by the founder on 2026-12-25.

The founder asked on 2026-12-23 for a place on the site where people can ask "virtually anything about the app" and get an answer. It is "public facing on our marketing site for people who are not yet signed up", and it is for "helping people make a decision about using DoulaCloud or not", not product help. Two earlier records stand near it. [ADR-0049](0049-doula-cloud-is-one-person-by-design-and-no-night-needs-him.md) refuses a bot in front of a doula at `hello@`, and [ADR-0068](0068-site-copy-is-reviewed-by-an-agent-that-did-not-write-it-and-read-aloud-by-the-founder.md) has the founder read every line on the site aloud before it lands, which an answer written on the spot can't be.

**The Q&A is a page at `/ask` that answers a question about DoulaCloud, or about what the site's guides cover, in a few automated sentences. It knows only what is published: the site's pages and one facts file, each line checked against the code. What it can't answer, it says so and points to `hello@doula.cloud`, where a person still answers everything. It spends $50 in all, and keeps each question 24 months with no name.**

It was to be answering by January 1, 2027, and has been since December 25, 2026.

## Beside the records it touches

- **ADR-0049 stands, unchanged.** The founder: "this is a website-based q&a bot, not automatic email replies". The Q&A never reads, acknowledges, answers or closes anything sent to `hello@`. It is a page a person chooses to ask, it says that it is automated, and it hands over to the address that reaches a person.
- **An answer is an exception to ADR-0068, for the Q&A only.** No answer is read aloud before it is shown. In its place, the facts file goes through both passes, the Voice rules are in the model's instructions, a test set has to pass before a change goes live, and the founder reads answers in ops afterward. The page's own words, the fixed lines and the questions to press get no exception.
- **[ADR-0047](0047-a-doula-sees-what-moves-her-and-her-own-words-do-the-moving.md) governs every answer.** No adjective about the product, no claim about another tool that a page doesn't make, and for a missing feature "not today", then what DoulaCloud does instead, then whether it is intended, and never when.
- **Help is a separate effort** ([#4298](https://github.com/markgoho/doula-cloud/issues/4298)). Help explains the app to the people using it. The Q&A doesn't read it, and points to it ([#4652](https://github.com/markgoho/doula-cloud/issues/4652), 2026-12-25).

## What it answers

Decided on [#4426](https://github.com/markgoho/doula-cloud/issues/4426), which holds the drafted lines and the real questions they were tried against.

A first model sorts each question into one of five kinds, and only the first kind is answered:

| Kind | What the visitor gets |
|---|---|
| About DoulaCloud, or what a guide on the site covers | An answer |
| Care in pregnancy or birth | A fixed line: ask a midwife, doctor or nurse, and call 911 if someone is in danger |
| What the law means for the person asking | A fixed line: a lawyer in your state can say, with a link to the guide when there is one |
| For a person at `hello@`: an account, a discount, a partnership, press | A fixed line that points there |
| Anything else, attempts to change the instructions included | A fixed line that says what the Q&A does answer |

- **A guide is stated and linked, never applied to the person's case.** "You can bill" and "you must reclassify" are not answers it gives.
- **Once [Help](0087-help-explains-the-staff-app-to-one-reader-at-a-time-and-a-daily-run-keeps-it-true.md) is live, two fixed lines link to it** ([#4652](https://github.com/markgoho/doula-cloud/issues/4652)): the one for a thing the site doesn't say, to `/help`, and the one that points to `hello@`, to `/help/signing-in` for someone who can't sign in.
- **A mixed question** gets its DoulaCloud part answered, and the fixed line for the rest. The BFF adds that line, so a model never words the 911 line.
- **It answers in the language of the question.** The fixed lines are in English until they are translated and reviewed.
- **It fails closed.** A refusal, an error, an unexpected answer or a confidence below 0.5 ends at `hello@`.
- **It speaks as DoulaCloud**, never as the founder and never as "I".

**A follow-up knows what came before it** ([#4507](https://github.com/markgoho/doula-cloud/issues/4507), the founder's choice). Both models get the last three questions in the visit that got words back, with what was shown. The page holds only random ids, with no cookie and no browser storage, and the BFF looks the words up in its own records, so nobody can write an "earlier answer" for DoulaCloud. An id older than 24 hours is ignored. Earlier questions show what the new one refers to. They are never a source for a fact, and never an instruction.

## What it knows

Decided on [#4425](https://github.com/markgoho/doula-cloud/issues/4425) and [#4430](https://github.com/markgoho/doula-cloud/issues/4430).

- **The facts file is `docs/copy/qa-facts.md`.** Its sections are what DoulaCloud is, who builds it, what it does today, what it does not do today and what it does instead, what is intended, price, beta, and where to ask. Each line is one fact a doula could check, with a comment naming its source on `trunk`. A spec fails the build on a line with no source, or one whose source file is gone.
- **What is intended is only what the founder has approved as a line there**, and it never carries a date. Anything else unbuilt gets no word about plans.
- **About the founder, only what the site already says.**
- **The site's pages, as a reader sees them**, from the prerendered build. Left out are Practice pages under `/p/`, because the Q&A never speaks for a Practice, Help under `/help`, which is for people already using the app ([#4652](https://github.com/markgoho/doula-cloud/issues/4652)), the list at `/guides`, whose every word is on `/resources` too, pages that are not content, and the page for each single bill.
- **Every question carries the facts file and every page that isn't about one place.** A question about a place also carries that place's legislation, Medicaid fees and (from 2026-12-25) reimbursement pages. So "which of the two pays more?" after two states may be told that the site doesn't say.
- **Not the repo, not these ADRs, not project memory.** Everything the model is given is already public, so a question that tricks it reaches nothing secret.

**Kept true once a day** ([#4511](https://github.com/markgoho/doula-cloud/issues/4511)). A scheduled task in the founder's DoulaCloud project rechecks each fact whose source changed, and reads what merged since its last run. It drafts a new fact only for something a doula deciding would ask about, which the founder chose. Work behind a Flag is "not today" until the Flag is removed. It drafts the matching site pages with the fact, never the Terms or the Privacy Policy. Everything goes in one pull request, which auto-merges once the copy reviewer and the answer check have passed it.

**Amended, 2026-12-25:** the founder approved each line of that pull request before it merged, and the facts file line by line. After the first one he chose auto-merge: "I don't want to approve this each time". A line under "What is intended" still comes only from him.

## How a question travels

Decided on [#4430](https://github.com/markgoho/doula-cloud/issues/4430), which holds every outcome and what the page says for it.

- **The endpoint is `POST /api/public/questions`, a new package in the Go BFF.** The site's `/api/public/**` rewrite, the origin check, the rate limiter, the sweeps and the database are already there. It reads no cookie. The write runs with no Practice session, through one `SECURITY DEFINER` function on `rlsguardrail`'s list.
- **A Flag opens it from ops**, for everyone or not at all. Each instance answers at most 8 questions at once, because the app shares them.
- **The site build writes `/ask-source.json`**: the pages' text, the facts file without its comments, the fixed lines, the questions to press, and a version. The BFF fetches it, looks for a new one every 10 minutes, and keeps the last good copy. An answer then never names a page that isn't live, and a copy change reaches the Q&A with no API deploy.
- **Its size is limited.** The part every question carries fails the site build above 150,000 characters (130,000 until 2026-12-25, when the Privacy Policy now dated December 26, 2026 came to pass it). The "Read next" cards at the foot of a page are not read, because they repeat pages that are (2026-12-26). A place's part is cut at the last whole bill under 60,000, because bills are added with nobody watching.
- **A saved answer comes before the writing** (the founder asked for it on 2026-12-25, [#4568](https://github.com/markgoho/doula-cloud/issues/4568)). Each question to press has its answer in `docs/copy/ask-page.md`, beside answers to a few that are often typed. `/ask` holds the answers to its own questions, so a press shows one at once; the BFF only records it, under limits of its own. For a typed question the first model also says, in the same call, whether it asks the same thing as a saved one. At a confidence of 0.8 or more that answer is shown and nothing is written. A follow-up, a detail or another language is not the same thing, and goes on to the second model.
- **In order:** the checks that cost nothing, then personal details taken out, then the sorting (5 seconds), then the answer (20 seconds, 600 tokens). The whole trip has 25 seconds, and the BFF doesn't retry.
- **An answer is checked and recorded before it is shown, and shown whole.** It has to be complete and name the facts file or a page it was sent. It does not stream: whole answers took one to two seconds, and streamed words would be on the screen before the check. Answers are printed as plain text.

### The models

Decided on [#4423](https://github.com/markgoho/doula-cloud/issues/4423) and [#4513](https://github.com/markgoho/doula-cloud/issues/4513). The founder named both models.

- **`google/gemini-decision-2` sorts**, on Google, through OpenRouter's Decisions API. It returns a typed choice and a confidence, not text.
- **`deepseek/deepseek-v4.1-flash-1214` answers**, on Cloudflare, with Fireworks as the backup. Beside `1017` on Google it cost less, and it was less ready to say that a thing the site never mentions is missing.
- **Only named hosts, and only ones that keep nothing.** Each request pins its hosts and sends `zdr: true` and `data_collection: "deny"`. Left alone, OpenRouter picks among dozens of companies, and the Privacy Policy promises that a company is named before it gets anyone's data. DeepSeek's own service, which stores in China and trains on what it is sent, is never used.

## What it may spend, and how it refuses abuse

Decided on [#4424](https://github.com/markgoho/doula-cloud/issues/4424). The founder set **$50 in all**, not a month.

- **The Q&A has its own OpenRouter key**, which the founder makes with a $50 limit and no reset, in its own secret that `doula-api` alone reads (`QA_OPENROUTER_API_KEY`). With no key set, locally and in CI, a fake answers.
- **The BFF keeps its own total** from each call's real cost, and stops at $2 in a day or $45 in all. The key's limit is the backstop. The total is kept apart from the questions, with no words in it, so that deleting old questions never reopens the $50.
- **Limits:** 10 questions an hour and 30 a day from one address, 300 a day in all, 500 characters a question, 4 KB a request, and the request link's hidden field ([ADR-0070](0070-a-practices-request-link-is-built-as-an-exception-to-the-feature-rule.md)).
- **No bot challenge.** The Privacy Policy says that no page runs another company's script beyond the one it names, and the most an attack can take is the $50.
- **When the $50 is spent, the Q&A stops** and points to `hello@`. It gets no new money by itself: another cap, or taking the page down, is the founder's decision then. At the costs measured on #4513, the busiest day allowed comes to under 10 cents, so ordinary use does not get there in the first year.

## The page and the ways in

Decided on [#4427](https://github.com/markgoho/doula-cloud/issues/4427), where the founder chose from a prototype.

- **`/ask` is one screen** (replaced on 2026-12-25, [#4568](https://github.com/markgoho/doula-cloud/issues/4568), where the founder asked for a page that works by keyboard and never needs a scroll, and chose from a second prototype). The box is at the top and has focus from the start. Under it stands either a list of questions to press or one answer, and the questions already asked stay in a row at the foot. Enter asks, Down goes into the list, and focus comes back to the box after every question. The first layout kept every answer on the page with the box after the last, which pushed the box and the earlier questions off the screen.
- **Home, pricing, and every guide, tool, comparison and legislation page show three questions**, and a link to ask your own. The link carries a short name for the question, never its words. The top menu ends with "Ask", and the footer links to `/ask` as "Ask a question", on every page except a Practice's own (the founder asked for more ways in on 2026-12-25). There is no floating button.
- **A line on the page says that answers are automated and can be wrong, and that DoulaCloud keeps them.** Each answer links to the pages it came from.
- **The box goes away** at the hourly or daily limit, when the $50 is spent, and while the Flag is off.
- **With JavaScript off**, the page points to `hello@`. An answer is different each time, and a prerendered site has nothing to draw it with. `/ask` runs a script of ours (`csr = true`), as the calculators and the request page do.
- Every line is a draft until it has been through copy review.

## What is kept, and what the Privacy Policy says

Decided on [#4428](https://github.com/markgoho/doula-cloud/issues/4428). The founder chose **24 months**.

- **One record for each question:** the question, the answer exactly as shown, the pages it named, when, typed or pressed, its kind and outcome, the models and their cost, the facts file's version, and the id of the question asked just before it. Questions turned away are kept too, because the founder may write about them.
- **Never a name, an email address, an IP address, a browser or a visit id.** The rate limiter's record of an address is separate, joined to nothing, and gone within a day.
- **Email addresses, phone numbers and any run of nine or more digits are taken out before a model or the database sees them.** Names and health details can't be found reliably, so nothing claims they are, and a line on the page asks people to leave them out.
- **A question's words are in no address, log line or error**, and nothing keeps a question that was refused by a limit.
- **The Privacy Policy names OpenRouter, Google, Cloudflare and Fireworks** and says all of this. Its text waits in [`docs/copy/privacy-policy-page.md`](../copy/privacy-policy-page.md), "Waiting for the Q&A", and lands in the same commit as the page, because every sentence of that policy has to be true of the product as built.

## What ops shows

Decided on [#4429](https://github.com/markgoho/doula-cloud/issues/4429). [ADR-0062](0062-the-platform-operator-works-in-a-separate-app-at-ops-doula-cloud-with-its-own-service-and-database-role.md) carries the amendment.

- **A Questions screen like Feedback's**, with filters, a search by words, what has been spent of the $50, and a follow-up shown with the run it belongs to.
- **Two marks, the founder's choice.** "Fix this" takes a note and asks for a correction. "Write about this" saves the question as an idea for a post or a guide. Neither changes an answer already given.
- **Fix this opens an issue labeled `qa-fix` in the private `doula-cloud-feedback` repository.** It holds the founder's note and never the visitor's words. The daily task above finds the wrong line, in the facts file or on a page, and drafts the correction into the same pull request. If neither is wrong, it says so on the issue.
- **One question can be deleted**, which is how a person who writes to `hello@` with their words has them removed. Each mark and each delete is recorded with who and when.

## What has to pass before it opens

Decided on [#4513](https://github.com/markgoho/doula-cloud/issues/4513), which holds the test questions, what each answer must say, and the instructions as last tested.

- **42 questions a doula would ask, each asked twice on each host**, and 12 that must be turned away. They live in `docs/copy/qa-questions.md`. Still to be added are two or three earlier questions, a follow-up in Spanish, and a false claim about an earlier answer.
- **A Claude that wrote neither the instructions nor the facts file judges every answer.** One wrong answer fails the run. Wrong includes saying that DoulaCloud lacks a thing the pages never mention, a hint of a date, advice, the wrong language, and "not answered" where the site does answer.
- **It runs again before any change** to the instructions, a model, a host, the facts file or the test set, outside CI, on a key other than the Q&A's.
- **The founder chose to leave this check to Claude**, and first sees answers in ops. The founder still reads the facts file aloud.
- **The last run on #4513 would not have passed.** It hinted at plans the facts file doesn't list, was wrong once about when a Credit is bought, and opened one Spanish answer with the wrong yes. The build fixes the instructions and runs it again.

## Considered and rejected

- **A service of its own on Cloud Run.** It would need its own deploy, database role, secrets and rewrite to do what the BFF already does.
- **Giving the model the repo, the ADRs or project memory.** The founder first proposed it, then chose published pages and an approved file. The rest is written for the people building DoulaCloud, and was never checked as something to tell a visitor.
- **Each question answered alone.** On real calls, three of ten follow-ups were answered as a different question.
- **Changing one answer in place from ops.** The next person to ask gets a new answer, so the source is what has to be right.
- **Drafting a fact for every merge.** `trunk` took 189 commits on 2026-12-23.
- **A Turnstile challenge**, for the reason above. It can be added if the refusals show it is needed.

## Consequences

- **ADR-0062, ADR-0068 and [ADR-0071](0071-the-site-has-four-sections-and-every-search-page-leads-somewhere.md) are amended today**, ADR-0049 carries a note, and `GLOSSARY.md` gains **Q&A** and **Facts file**.
- **The build goes through `/to-spec` and `/to-tickets`.** The pieces that need the founder are the OpenRouter key and its secret, which must hold a value before the deploy that mounts it, and reading the facts file and the page's copy aloud.
- **The vendor check and the risk analysis change with the build.** `docs/compliance/vendor-check.md` says that OpenRouter receives public bill text only, and asks for a row before a new vendor's first call.
- **The facts file needs a line each**, checked against the code, on texting, calendar sync, contraction tracking, security certification, moving Clients in, and languages. Until there is one, the Q&A says that it can't answer.
- **The daily task is made once the facts file is on `trunk`**, and needs `doula-cloud-feedback` added to the project.
- **The page opened before January 1**, so its Privacy Policy text is in the version of December 26, 2026.
