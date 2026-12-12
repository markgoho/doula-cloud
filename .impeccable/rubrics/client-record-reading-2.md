# Client record rubric: adversarial reading 2

Read 2026-12-10, read-only, by an Opus agent playing a build agent that makes every check pass the cheapest way, and a grader who believes it. Input: `client-record.md` (the rubric), the surface brief, `client-record-baseline-reading-2.md`, `client-record-seed-audit.md`, the seed (`app/scripts/demo-practice.ts:1393-1585`), `api/internal/client/match.go`, `GLOSSARY.md` (Client), `personas/loss-client.md`, `journeys/employed-doula.md` (PR-G10). Nothing run in a browser.

Each finding: the check, the laziest pass, who is still failed, the smallest rewrite. Ordered most damaging first.

## A. Holes in the scoring rule itself

**A1. "Unverified does not count as a fail" turns every unseeded or uninjectable check into a free pass.** The build agent controls the seed (`demo-practice.ts` is in the brief's targets). Reachable only by injection or by data the seed lacks:
- T11's Erase button, its "asks first" step and 10c's "what is removed, what is kept and why": Renata has no second factor; the brief says the dialog is "read from the spec and by the orchestrator", which no blind grader can do.
- 10c's Stripe date: the erased Client (Colette Brandvold) has no Invoice.
- T10's refused side reads, 9b's refused "Load more", 9d's refused save: no grader can make a read fail without a named method.
- 9b and T5's "older entries load in place": Camille has 7 Activity entries (`demo-practice.ts:1441` plus the request); if the page size is 30, "Load more" never draws.
- The prompt's own failures (loss, two pending of each kind, blocked invite) are partly seeded, partly not.
A build that never draws these scores 4 on them.
**Rewrite (header paragraph):** "A check a grader could not reach fails, unless this rubric names it as checked another way below. The build supplies the way to reach each: a seeded state named in SEED-NAMES, or a DevTools request-block pattern written beside the check (e.g. block `*/clients/*/activity*` for T10's Activity), or a second Owner with a factor enrolled used only for T11." And: "Activity's page size is below the entry count on Camille's record, so 'Load more' draws there."

**A2. Whether a scroll is an action is not said, so every budget is gamed both ways.** T1 "1 action", T6 "≤ 1 action from arriving", T3 "3 actions", 8b "first screen". A build moves "Start new work" below the fold to meet 8b's three decisions and still passes T6 if scroll is free; or crams everything above the fold to pass T1 if scroll counts. **Rewrite (in The jobs' intro):** "An action is a press, a typed field, or a scroll that brings something into view; a budget of N actions counts each."

**A3. 8e cannot be passed honestly and is passed by any grader willing to name something.** T8 and the brief's rule 2 require every fact a drawing shows to be in text; the care pane requires the gap between pieces of care "on the page in words". So length, order and gap are always also in words, and 8e ("shows something the words beside it do not") is either always failed or decided by a grader agent who will always "name what". The brief's own fourth criterion ("a blind walker answers the question it is for at least as fast as from the text") is not in the rubric. **Rewrite 8e:** "Each drawing names the question it answers ('which care came first, and how long between'); a blind walker shown the page answers it from the drawing in less time than a walker given the text alone, timed in the act log. No faster, or no question named, fails."

## B. Contradictions a build agent will resolve the cheap way

**B1. Camille is "Millie".** The seed sets her preferred name to Millie (`demo-practice.ts:1421`), and `GLOSSARY.md` (Client) titles a person by preferred name + family name: "Millie Boyd". T8 hardcodes "Call Camille Boyd, (585) 555-0142"; T1, T4 and T5 say "Camille". A build meeting T8 breaks 2b and the glossary; one meeting 2b fails T8 as written. 2b also lets "the design call" overrule the glossary. **Rewrite:** T8 "the call link is named for the person by 2b's name and the number ('Call Millie Boyd, (585) 555-0142')"; 2b drop "or the design call records it"; T4 add "a caller who gives her legal name ('Camille Boyd') finds the record titled Millie Boyd, and the result says it matched her legal name".

**B2. 5a is false as written.** "Erase is the only act not undone": a merge at `details/duplicate` (ADR-0040) and a Withdraw are not undone either. A grader fails 5a on them, so the agent adds an undo toast or a confirm to Withdraw; or ignores 5a. **Rewrite 5a:** "Erase and a merge are the acts not undone; each says so in words before it is done. T11 passes."

**B3. "Works with scripting off (a plain form post)" vs "nothing typed in the address" and "Back returns to the results as they were".** Without script a POST result page hits "Confirm form resubmission" on Back, and a GET puts the name in the address (#1829). The agent passes the scripting-off line with a POST and the Back line only with script. **Rewrite (Find a Client):** "With scripting off the search posts and shows results; Back to them is checked with scripting on only."

**B4. 8c vs 1b.** The header's Doula and Owed restate each care row's Doula and owed, which 8c's single exemption ("a section's own first line restating its header fact") does not cover. Graders split. **Rewrite 8c:** "...outside the header's four facts summarizing the care, and a section's first line..."

## C. Checks passed on one record while the job fails on others

**C1. T4 name search, the page's reason to exist (S18).** Laziest: split on the first space, given ILIKE word 1 OR family ILIKE word 2. Passes "Camille Boyd"; fails "Boyd, Camille", "camille  boyd", "Boyd" alone ranked under every "Camille", "Mary-Kate O'Neil", "José" typed "Jose", a hyphenated or married family name, and OR-per-word returns every Camille and every Boyd with no rank for matching both words (S10 ranks by fields, and Name is one field). **Rewrite T4:** "Name finds the person for each of: 'Camille Boyd', 'boyd camille', 'Boyd, Camille', '  camille   boyd ', 'Millie Boyd', 'Boyd', and a seeded 'Mary-Kate O'Neil' typed 'mary kate oneil'; a result matching every word typed is above one matching some (S10)." Seed the hyphen/apostrophe/accent Client.

**C2. T4 phone: no number is stored "another way".** Every seeded phone is written "(585) 555-01xx" (`demo-practice.ts`), and `match.go:77` compares exactly. The laziest pass reformats the typed digits in the browser to "(585) 555-0142" and keeps the exact match; it fails a number stored "5855550142", "+1 585 555 0142" or entered by the portal or an import. **Rewrite:** seed one Client whose phone is stored "+15855550161" (by SQL, as the seed already does elsewhere) and grade "585-555-0161" and "(585) 555-0161" finding her; "the BFF compares digits, checked against the network request body, which carries what was typed."

**C3. T4 namesakes are told apart by the seed, not the line.** The second Nadine Pereira has no care and was added today (`demo-practice.ts:1564`); any line that prints anything distinguishes them. **Rewrite:** seed both namesakes with ended care under different Doulas in the same year; grade "which is the Nadine whose Doula was Priya?" (reading 2's S12 question).

**C4. T2 money and outcome are vacuous on the returning Client.** Alma Sutherland has no Contract or Invoice and no recorded birth outcome (`demo-practice.ts:1464-1474`). "No Contract" twice and no "how the birth ended" passes T2 and 6a; the total owed is never drawn. **Rewrite SEED-NAMES:** the returning Client's ended birth has a signed Contract with one Invoice still owing and a recorded outcome; the open postpartum care has a Contract sent. T2 then reads a non-zero total.

**C5. 2d (loss) is checked on no named record.** Mira Castellanos is seeded with a loss (`demo-practice.ts:505`), but neither SEED-NAMES nor the cross-cutting "every seeded state" list names her, so the agent never opens her record and 2d goes unverified (A1). **Rewrite:** add "the Client whose pregnancy ended in loss (Mira Castellanos)" to SEED-NAMES and to the cross-cutting list; T2 and T8 also read her care, and any drawing on her record draws no birth marker and no due date after the loss.

**C6. T5 passes on Dee's one-field change and fails on the bundle.** Renata's first change set phone, line 1, locality, region, postcode and date of birth at once (`demo-practice.ts:1413`). Laziest: name the first changed fact, or "Details changed" when more than one. Then "who changed her address" misses Renata's first change, and "who changed her phone" names Dee only. **Rewrite 2c:** "an entry names every fact it changed ('Phone number, address and date of birth changed')"; T5 "who changed her phone number, each time, and when".

**C7. T5's "who" for someone no longer at the Practice.** All three changers are current Staff. A departed or removed Staff member's entries may read blank or "Someone". **Rewrite:** seed one change by a Staff member later removed; T5 reads that name.

**C8. T6 is met by hiding everything.** "No control, link or fact drawn whose read the BFF refuses" is passed by drawing Priya no money and no Activity at all; ADR-0008 serves an employed Doula money. **Rewrite T6:** add "and every fact the BFF serves her is drawn (Owed, the Activity)". Same for T7: "she reads every person fact the BFF serves her".

**C9. A money drawing leaks what T7 refuses.** A billed/paid/owed bar with no figures still tells Lena the proportion owed. **Rewrite T7:** "no money, in figures or drawn". 

**C10. The portal invite's act on a blocked address.** The pane check accepts "the act or the link to it"; "Send again" beside Imelda Vance's suppressed address passes and the BFF refuses or bounces it again. **Rewrite (the details pane):** "a bounced invite offers Send again; one to a blocked address offers the link to Blocked email addresses and no Send."

**C11. Withdraw on two pending requests.** T6 is graded on a Client with one request; Joanna Ferreira has two (birth and postpartum). Two "Withdraw" buttons with one name pass T6 and fail T8. **Rewrite T6:** "on Joanna's record each Withdraw names its kind, and withdrawing one leaves the other's line."

## D. "Says so" and "first screen" passed by compression or a sentence nobody reads

**D1. 6a and 8a/8b by small type, abbreviations, and one-line strings.** "A fact pressed onto one line with another" is graded at 1280 only; at 375 (8b) "Birth · Active · Priya R. · $1.2k · since 3/26" passes. Nothing sets a minimum size or bans "PP", "Int.", "$1.2k". **Rewrite 6a and 8b:** "each fact at the body step or larger, under its own visible label, unabbreviated; holds at 1280×800 and 375×740."

**D2. 6e, 1d, 10b "says in words" by boilerplate.** "This section shows the Client's care." passes 6e. **Rewrite 6e:** "the first line states the section's fact (e.g. '1 under way, 1 ended'), not what the section is."

**D3. Offline "may be out of date" as a permanent banner.** T10 passes with a line that is always shown. A record never opened on the device (Maya's laboring Client, not opened tonight) is untested, and Owed shown from the device copy breaks ADR-0059's "money stays online". **Rewrite T10:** "...says when the copy was read (the clock time); a record the device was not given says it needs a connection; Owed offline says it needs a connection, never a stored figure. The record is one the ADR-0059 guard keeps, not one opened this session."

**D4. T8 met by one `aria-label` on each care card.** A label concatenating every T2 fact reads correctly in the snapshot while the visible text differs (WCAG 2.5.3) and overrides the link's own text. **Rewrite T8:** "each fact is read from its visible text in DOM order; no `aria-label` restates visible facts."

**D5. 1a measures only the first part.** Every part below may jump. No time-to-content budget, so a skeleton that sits for 6 s passes. **Rewrite 1a:** "layout shift ≤ 0.1 over the load (Performance panel), and the header's facts settled within 2.5 s on Slow 4G, cold cache."

**D6. 1f checks load only.** Errors on Save, Withdraw, Load more and the search are uncounted. **Rewrite:** "on load and on every act a job walks."

## E. Back and return

**E1. 3a and T4's Back passed by `history.back()` or the bfcache.** In Chrome the bfcache restores the search page with its boxes filled whatever the code does; a back link that calls `history.back()` passes every in-tab walk. Both fail when the record is opened in a new tab, from a pasted address, after a sign-in redirect, or when the bfcache evicts (mobile memory, `no-store`). **Rewrite 3a/T4:** "graded with the back/forward cache disabled (DevTools, Application) and once after reloading the record; a record opened cold (new tab) has a back link to Clients that leaves no page outside the app."

**E2. T9's ≤ 2 stops passed by `tabindex="-1"` on the back link.** **Rewrite:** "...at most 2, with every link and button in the header in the tab order."

## F. Checks that push the design somewhere worse

**F1. "Time between" for every pair of care.** The care pane requires the gap in words wherever there are two or more. Nadine's birth ended 490 days ago and postpartum began 485 days ago (a continuation, not a return); concurrent birth and postpartum care overlap. "5 days between" or "-30 days" is noise. **Rewrite:** "where a later piece of care began after an earlier one ended by more than 6 weeks, the time between is said in words; overlapping or continuing care says neither."

**F2. A phone row at 320px: value, Call, Change, plus the header's call link.** The pane wants Call beside the number and the header wants it too; 8c does not count controls. **Rewrite (details pane):** "at 320px the row's value, its link and Change sit without wrapping one word to a line" — or let the header's call link stand for the row's.

**F3. 6b on a Client with nine blank Practice questions draws nine "Add ..." links**, a to-do list with T3's one link above it. **Rewrite 6b:** "...a blank value is a link; where a section has three or more blanks, the section's one 'Add the missing answers' link starts the run and its rows read 'Not given'." (Or record a decision that nine links is wanted.)

**F4. `details/duplicate` "side by side".** Fails at 320px or forces horizontal scroll. **Rewrite:** "both records, side by side where they fit and one above the other where they do not."

**F5. 2a bans "history" in data.** A Practice answer "History of preterm labor" fails the find. **Rewrite:** "visible copy and accessible names the app writes; values a person typed are excluded."

**F6. T3's count rewards a one-page form.** "One action more than the answers typed" is met by every question on one page (the declined edit form, #2048), and is unmeetable when Dee skips nine questions she has no answers for. **Rewrite T3:** "one question to a page (QuestionPage), ending on `details/check` with one Save; a question left blank costs one Continue; the run asks unanswered questions only."

## G. Real jobs no check holds

1. **A married name or a new number.** Search by the old family name or old phone finds nothing, and a second record is made. Rewrite (Find a Client): "a Client whose family name or phone changed is found by the earlier one, the result saying 'matched an earlier name'", or record the decline.
2. **Saying two records are one person** (brief row 26 Build: "an Owner or Admin gets a link on the record to the existing duplicate page"). No check holds it. Add to the details pane: "for an Owner or Admin on a live record, a link to say this is the same person as another record, landing on `details/duplicate`."
3. **Which namesake on a question page.** 6c shows "Nadine Pereira" on `details/phone` for both. Add to 6c: "where a namesake exists, the question page's header carries 'Client since' too."
4. **A refused request seen by who asked.** Lucia's refusal and its reason reach Priya only through Activity (T5 is Renata's). Add to 1d: "a refused request is said on the record to the Staff member who asked, with the reason, until the next request."
5. **The solo Practice.** Maya is Owner, Admin and Doula; recent climbs collapse the Doula column and one-answer steps on a Practice of one (#3126, #3127). Here "Doula: No Doula yet" and "Ask to start work" are wrong for her. Add: "on a Practice of one, the header has no Doula fact and `engagement-requests/new` reads 'Start work'; walked as Maya."
6. **Dee's 58 intakes in a day.** T3 is one Client. After Save on `details/check` she lands on the record with no way to the next Client added today. Add a T3 clause, or record that the Clients list's back link (kept filter) is the way, and grade the trip: record → back → next Client in ≤ 2 actions.
7. **An erased person who calls again.** Search shows "Erased"; adding her again meets `details/duplicate` against an erased record. Add: "an erased result says what Dee does next (add a new Client), and a new record is not stopped by the erased one."
8. **The partner calling at 3 a.m. from another phone** (reading 2, (a)7): a decision, not a check; record it.
9. **Print.** Reading 2 asked that the browser's print be legible (nav hidden); no check. Add to cross-cutting or record the decline.
10. **`tel:` href.** T1 grades the link's name, not its target. Add: "the `href` is `tel:+1` and the digits."

## H. Seeded-data dependence (summary)

T2 money and outcome (C4), T4 phone (C2), T4 namesakes (C3), T4 name forms (C1), 2d loss (C5), T5 departed Staff (C7), T11 and 10c (A1), 9b and Load more (A1), T10 side reads (A1). Each rewrite above names the state the seed must hold; SEED-NAMES should be filled before the baseline with each of these states named, and a change to the seed after the baseline is written in "Changes to this rubric" with the reason.
