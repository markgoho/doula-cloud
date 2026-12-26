# Gwen Abara — test plan

- **Journey**: [postpartum-doula.md](../journeys/postpartum-doula.md)
- **Persona**: [postpartum-doula.md](../personas/postpartum-doula.md)
- **A pass means**: one family's hours were sold, worked, added to and billed, and the hours left read the same to Gwen and to the Client at every step.

Every expected result below was read out of the code on 2026-12-24 ([#4624](https://github.com/markgoho/doula-cloud/issues/4624)), and walked for the first time on 2026-12-25 ([#4628](https://github.com/markgoho/doula-cloud/issues/4628), [the Run log](#run-log)).

## Preconditions

- An empty product: her journey starts at a cold `/signup`, so start `dev:full` with `SEED_DEMO=0`.
- A phone, or a 390x844 viewport, for stages 5 and 6. Stage 6 is the moment of truth, and it happens one-handed.
- Nights that have already happened, for stages 6 and 8. Give the Visits in stage 4 days in the past, or move the clock the way a simulation run does.
- For 8.2, a connected Stripe account ([connect-onboarding.md](connect-onboarding.md)).

## Steps

### Stage 1 — Sign up

| Step | Action | Expected result | Mark |
| --- | --- | --- | --- |
| 1.1 | Answer the signup pages and press **Create your Practice** | `About you`, the Practice's name, `Where do you work?`, then `Check your answers`. She lands on `/practices/[practiceId]`, headed `Overview` | `automated (signup-form.e2e.ts)` |
| 1.B-screens | Count the screens from the stage's entry to its end | **Screens**: 5 (Hick's Law, Flow) | `manual` |
| 1.B-decisions | On each screen, count the decisions visible at once; record the largest | **Decisions**: 6 (Hick's Law, Miller's Law) | `manual` |
| 1.B-cold | Walk the stage in a fresh browser profile, with nothing explained first | **Cold**: yes (Paradox of the Active User) | `manual` |
| 1.B-320px | Sweep the stage's screens from 320px up | **320px**: yes (ADR-0024) | `automated (route-continuum.svelte.spec.ts)` |

### Stage 2 — Say what an hour costs, and what the agreement says

| Step | Action | Expected result | Mark |
| --- | --- | --- | --- |
| 2.1 | **Settings** → **Rates**: tick **By the hour** under "Postpartum care on its own (optional)", give $45 and $55, press **Save** | The first box reads "Daytime rate, per hour" once the overnight one is filled. "Rates saved", and the boxes hold what was stored. The empty birth rate is accepted | `manual` |
| 2.2 | Open the Contract terms, answer "What care do you offer?" and "What should your Contract cover?", type the numbers, and save | **Postpartum care** is already picked, from her Rates. Twelve sections offered, ten ticked, among them **Shifts**, **Changing a shift**, **Hours not used**, **If your baby comes early or late** and **If someone is sick**. None speaks of a prenatal visit, a birth or weeks pregnant. With each number typed, the terms save with no sentence written | `manual` |
| 2.B-screens | Count the screens from the stage's entry to its end | **Screens**: 3 (Hick's Law, Flow) | `manual` |
| 2.B-decisions | On each screen, count the decisions visible at once; record the largest | **Decisions**: 7 (Hick's Law, Miller's Law) | `manual` |
| 2.B-confirmation | Read the screen the stage ends on | **Confirmation**: yes (Peak-End Rule) | `manual` |
| 2.B-cold | Walk the stage in a fresh browser profile, with nothing explained first | **Cold**: yes (Paradox of the Active User) | `manual` |
| 2.B-320px | Sweep the stage's screens from 320px up | **320px**: yes (ADR-0024) | `automated (route-continuum.svelte.spec.ts)` |

### Stage 3 — Agree the hours with a family

| Step | Action | Expected result | Mark |
| --- | --- | --- | --- |
| 3.1 | Add the Client; on **Start work with {name}**, choose **Postpartum** and leave the due date empty | The due date reads "Needed for birth work. Optional for postpartum work." One Credit is used, whatever the hours will be. The Engagement opens | `manual` |
| 3.1-a | Look for what a birth would have here | No Birth Plan is offered to start, and there are no on-call days: "Postpartum care has no on-call days." | `manual` |
| 3.2 | Press **Invite to sign in** | The Client's email reaches the sandbox mailbox, and the link in it signs the Client in | `manual` |
| 3.3 | Draft the Contract: 80 in "Hours, overnight", nothing in "Hours, daytime" | The rates come from Rates. The price reads $4,400.00 as she types, and the BFF saves the same price. "How is this care sold?" is not asked, because she sells it one way | `manual` |
| 3.4 | Send it, and sign as the Client | The portal shows the hours, the rates and the price above the terms. Once signed, the Engagement has an **Hours** section holding 80 hours left overnight | `manual` |
| 3.B-screens | Count the screens from the stage's entry to its end | **Screens**: 5 (Hick's Law, Flow) | `manual` |
| 3.B-decisions | On each screen, count the decisions visible at once; record the largest | **Decisions**: 7 (Hick's Law, Miller's Law) | `manual` |
| 3.B-memory | Note every later step that needs an earlier answer | **Memory**: yes (Working Memory) | `manual` |
| 3.B-confirmation | Read the screen the stage ends on | **Confirmation**: yes (Peak-End Rule) | `manual` |
| 3.B-320px | Sweep the stage's screens from 320px up | **320px**: yes (ADR-0024) | `automated (route-continuum.svelte.spec.ts)` |

### Stage 4 — Put the nights in the calendar

| Step | Action | Expected result | Mark |
| --- | --- | --- | --- |
| 4.1 | Open **Birth outcome** and record the birth and its day | Recorded, with who and when in the Activity. A Visit added here reads "Postpartum" before the day is recorded and after it | `manual` |
| 4.2 | In Visits, open **Add several Visits**: Monday, Wednesday, Friday, 10:00 PM to 6:00 AM, a first and a last day two weeks apart | The end time says "The next day". No Doula is asked for, because there is only one | `manual` |
| 4.3 | Press **Check the Visits**, remove one, and add the rest | The nights are listed by week. The page says what the Client gets. One save adds all of them, and the Client gets one email | `manual` |
| 4.4 | Press **Move** on one night and give the next evening | The Visit reads its new day in its place, and its Activity names the change. The hours left do not move, because a planned night counts for nothing | `manual` |
| 4.B-screens | Count the screens from the stage's entry to its end | **Screens**: 2 (Hick's Law, Flow) | `manual` |
| 4.B-decisions | On each screen, count the decisions visible at once; record the largest | **Decisions**: 6 (Hick's Law, Miller's Law) | `manual` |
| 4.B-memory | Note every later step that needs an earlier answer | **Memory**: yes (Working Memory) | `manual` |
| 4.B-confirmation | Read the screen the stage ends on | **Confirmation**: yes (Peak-End Rule) | `manual` |
| 4.B-320px | Sweep the stage's screens from 320px up | **320px**: yes (ADR-0024) | `automated (route-continuum.svelte.spec.ts)` |

### Stage 5 — Walk in at ten at night

| Step | Action | Expected result | Mark |
| --- | --- | --- | --- |
| 5.1 | On the phone, open the Engagement and fill the Care Plan | The starting questions are support people, special requests, a backup doula, getting in, allergies and pets, then **Once Baby Is Home**: feeding and bottles, who wakes, where baby sleeps, and older children | `manual` |
| 5.2 | On a later night, press **Handoff** | One screen: the Client's number, handoff notes, the last Visit's note, new Messages, and the Care Plan's answers | `manual` |
| 5.B-screens | Count the screens from the stage's entry to its end | **Screens**: 2 (Hick's Law, Flow) | `manual` |
| 5.B-decisions | On each screen, count the decisions visible at once; record the largest | **Decisions**: 7 (Hick's Law, Miller's Law) | `manual` |
| 5.B-time | Time each routine act, on the phone | **Time**: 400 ms, 100 ms (Doherty Threshold) | `manual` |
| 5.B-320px | Sweep the stage's screens from 320px up | **320px**: yes (ADR-0024) | `automated (route-continuum.svelte.spec.ts)` |

### Stage 6 — Close the night — moment of truth

| Step | Action | Expected result | Mark |
| --- | --- | --- | --- |
| 6.1 | Press **Change** on tonight's Visit, give the length and the notes, and save | "How long it lasted" takes hours and minutes, so a ten-hour night is 10 hours. The Visit then shows "10 hours" and its notes | `manual` |
| 6.1-a | On another night, leave the length out and open **Hours** | The night is listed as "No length recorded", and the same question is asked the same way, in hours and minutes. "Length saved: 10 hours" | `manual` |
| 6.2 | Read the hours left | Down by the night, on the overnight side, since the Visit was still going on at 3:00 AM. The Visit is listed under "Visits that used hours" | `manual` |
| 6.3 | In Messages, say how the night went, and send | The Message is in the thread, and in the portal. The Visit's notes are not in the portal anywhere | `manual` |
| 6.B-screens | Count the screens from the stage's entry to its end | **Screens**: 1 (Hick's Law, Flow) | `manual` |
| 6.B-decisions | On each screen, count the decisions visible at once; record the largest | **Decisions**: 7 (Hick's Law, Miller's Law) | `manual` |
| 6.B-memory | Note every later step that needs an earlier answer | **Memory**: yes (Working Memory) | `manual` |
| 6.B-time | Time each routine act, on the phone | **Time**: 400 ms, 100 ms (Doherty Threshold) | `manual` |
| 6.B-confirmation | Read the screen the stage ends on | **Confirmation**: yes (Peak-End Rule) | `manual` |
| 6.B-cold | Walk the stage in a fresh browser profile, with nothing explained first | **Cold**: yes (Paradox of the Active User) | `manual` |
| 6.B-320px | Sweep the stage's screens from 320px up | **320px**: yes (ADR-0024) | `automated (route-continuum.svelte.spec.ts)` |
| 6.O-offline | On the phone, with the family opened once, set the browser to `Offline` and open the app at its address. Read the Client and tonight's Visit; press **Change** on it and give the length and the notes; send a Message; open **Hours**; then set it back to `No throttling` | The app opens to its own screens, on the Clients list, under "No signal" and the time the page was saved. The Client and the Visit read as they did. The length, the notes and the Message each say "Not sent yet". **Hours** says "We couldn't reach the service. Check your connection and try again." With the signal back, each is sent once and **Hours** counts the night | `manual` |

### Stage 7 — The hours run low

| Step | Action | Expected result | Mark |
| --- | --- | --- | --- |
| 7.1 | As the Client, open the portal | **Your hours** shows the hours left, the same number Gwen sees, and never the word "postpartum" | `manual` |
| 7.2 | In Hours, press **Add hours**, give 24 overnight, and send | The drawer shows the rate, the Contract price now, what these hours cost and the new price. After sending: "Waiting for {client}", with **Withdraw**. The hours left have not changed | `manual` |
| 7.3 | As the Client, agree and sign | The hours left and the Contract's price rise together. The Contract's own signed PDF is unchanged, and the added hours have their own | `manual` |
| 7.B-screens | Count the screens from the stage's entry to its end | **Screens**: 1 (Hick's Law, Flow) | `manual` |
| 7.B-decisions | On each screen, count the decisions visible at once; record the largest | **Decisions**: 4 (Hick's Law, Miller's Law) | `manual` |
| 7.B-confirmation | Read the screen the stage ends on | **Confirmation**: yes (Peak-End Rule) | `manual` |
| 7.B-320px | Sweep the stage's screens from 320px up | **320px**: yes (ADR-0024) | `automated (route-continuum.svelte.spec.ts)` |

### Stage 8 — Be paid, and wrap up

| Step | Action | Expected result | Mark |
| --- | --- | --- | --- |
| 8.1 | In Invoices, press **Bill hours worked** | It opens on the hours, with the days they cover in one line and a **Change** beside it. The unbilled nights, their hours and what they come to at the Contract's rates. A night with no length is named above them, with **Record the length** | `manual` |
| 8.2 | Press **Send Invoice** | It says who is emailed before the press, and that the Invoice was sent after it. Where the Client can't be emailed the button is **Create Invoice** and says why. On a Practice with Stripe connected, the Invoice stands at the amount shown, and the same nights are not offered again. The Client's Invoice says nothing of hours or nights | `manual` |
| 8.3 | Press **End care**, then read Hours | The hours unused and what they were worth, what was paid, and "No Refund". Nothing is refunded, billed or expired by itself | `manual` |
| 8.B-screens | Count the screens from the stage's entry to its end | **Screens**: 1 (Hick's Law, Flow) | `manual` |
| 8.B-decisions | On each screen, count the decisions visible at once; record the largest | **Decisions**: 5 (Hick's Law, Miller's Law) | `manual` |
| 8.B-memory | Note every later step that needs an earlier answer | **Memory**: yes (Working Memory) | `manual` |
| 8.B-confirmation | Read the screen the stage ends on | **Confirmation**: yes (Peak-End Rule) | `manual` |
| 8.B-320px | Sweep the stage's screens from 320px up | **320px**: yes (ADR-0024) | `automated (route-continuum.svelte.spec.ts)` |

## Marks

| Mark | Steps |
| --- | --- |
| `automated` | 9 (8 of them [budget steps](README.md#budget-steps)) |
| `manual` | 55 (31 of them [budget steps](README.md#budget-steps), and one the [Offline step](README.md#the-offline-step)) |
| `missing-feature` | 0 |

GA-G1 and GA-G2 are closed. Steps 2.2 and 5.1 say what replaced them. The first walk confirmed every mark.

## Run log

### 2026-12-25 — the first walk ([#4628](https://github.com/markgoho/doula-cloud/issues/4628))

**Stack**: `SEED_DEMO=0 bun run --cwd app dev:full` in a cloud container (the app at `http://localhost:5173`, the mail catcher at `http://127.0.0.1:19080`), on trunk at `32623a7`. The changed steps were walked again the same day on trunk at `379ed3d` with this log's own fixes on it.

**Accounts**: Gwen Abara signed up cold as `gwen.abara@sim.doula.cloud`, in Maryland, on Eastern time, and added Imani Brooks (`imani.brooks@sim.doula.cloud`). The second pass used a Practice made by `seed:scenario`, with a Client of the same name.

**How it was walked**: a blind agent, given only Gwen's persona and a goal for each stage, walked all eight stages as Gwen and as the Client: 139 acts, 137 of them with a picture and a timing. The laptop was 1280x900, the phone and the Client 390x844. **Departures from [`persona-walk.md`](../agents/persona-walk.md)**: Claude in Chrome cannot reach an app inside a cloud container, so the agent pressed through a small Playwright tool that gave back only what the page shows, and it was a general agent with the walker's brief and not `persona-walker` itself. The orchestrating agent wrote this log instead of `walk-evaluator`. The first four presses of **Save** at acts 92 to 95 failed because of the tool. The second pass was by script, not blind. Neither pass had Stripe, so 8.2 was walked with an Invoice paid by hand.

**The verdict**: her journey is completable end to end, and it passes its own test. The Client read the same hours as Gwen each time they were compared: 40 left, then 64, then 64 unused after care ended. The bill came out right by itself, five nights and 40 hours for $2,200.00.

**The numbered steps**

| Step | Outcome |
| --- | --- |
| 1.1, 2.1, 3.1, 3.1-a, 3.3, 3.4 | pass. 3.1 needs a verified email address first ([#4319](https://github.com/markgoho/doula-cloud/issues/4319)), and she had not been told so |
| 2.2 | pass on the second pass: **Postpartum care** already picked, the postpartum sections offered, five numbers asked. The first pass ran before [#4625](https://github.com/markgoho/doula-cloud/issues/4625) was on its trunk, met a birth doula's agreement, and rewrote three sections by hand |
| 3.2 | pass. A second invitation was offered under the same words as the first; it now reads **Send a new invite** |
| 4.1 to 4.4 | pass. The Client gets one email for the six nights and none when a night is moved: **GA-G6** ([#4757](https://github.com/markgoho/doula-cloud/issues/4757)) |
| 5.1 | failed, fixed: starting the Care Plan put her back on the record's front page. Later the same evening a saved Care Plan read "The Care Plan isn't started yet" |
| 5.2 | not found on the first pass, where she reached the door code in four presses through **Care**. By script: two presses from Overview. It read "No Doula" on postpartum care, and now names her |
| 6.1 | failed, fixed: **Change** opened on the notes with the length out of sight, and saving without a length said only "Visit saved". It now opens at the length, and says "No length recorded." when there is none |
| 6.1-a, 6.2, 6.3 | pass |
| 7.1, 7.2 | pass. The drawer now also shows the hours there would be with the new ones |
| 7.3 | failed, fixed: right after agreeing, the Client's page asked her to agree again |
| 8.1 | pass |
| 8.2 | pass by hand. **Create Invoice** sends at once and does not say so: **GA-G7** ([#4758](https://github.com/markgoho/doula-cloud/issues/4758)) |
| 8.3 | pass. **End care** says nothing of what is still open: **GA-G5** ([#4756](https://github.com/markgoho/doula-cloud/issues/4756)) |

**The budget steps**. Decisions are counted by [the README's rules](../journeys/README.md#the-budget-line), as what is in view at once, on the second pass's code. **Back**, the shell's own navigation and the record's section menu are not counted. The 320px steps are `automated` and were not measured again.

| Step | Budget | Measured | Met |
| --- | --- | --- | --- |
| 1.B-screens | 5 | 5: About you, the Practice's name, Where do you work?, Check your answers, Overview | yes |
| 1.B-decisions | 6 | 6 on Check your answers | yes |
| 1.B-cold | yes | yes | yes |
| 2.B-screens | 3 | 3: Settings, Rates, Contract | yes |
| 2.B-decisions | 7 | 7 on Settings, each headed group one. Rates 6, the Contract's two questions 4, its numbers 6 | yes |
| 2.B-confirmation | yes | yes: "Terms saved. New Contracts will use them." and **Next, add your first Client** | yes |
| 2.B-cold | yes | yes, no help needed | yes |
| 3.B-screens | 5 | 3: Add a Client, Add care, the Engagement. Verifying her address in the middle took her through four more | yes |
| 3.B-decisions | 7 | **10** on **Change the Draft Contract**: two hours, two rates, two names, two dates, **Save Contract**, **Cancel** | **no**, GA-G8 ([#4759](https://github.com/markgoho/doula-cloud/issues/4759)) |
| 3.B-memory | yes | yes: the rates are filled in from Rates | yes |
| 3.B-confirmation | yes | yes: "Contract sent." and "Waiting for Imani" | yes |
| 4.B-screens | 2 | 2: the Engagement, Add several Visits | yes |
| 4.B-decisions | 6 | 6 on Add several Visits. The record she comes from holds more, GA-G9 | yes on the stage's own screens |
| 4.B-memory | yes | yes | yes |
| 4.B-confirmation | yes | yes: "6 Visits added." and the nights under it | yes |
| 5.B-screens | 2 | 2: the Engagement, Handoff | yes |
| 5.B-decisions | 7 | **10** on the record's first phone screen: **Message**, **Handoff**, **Client record**, Care, Billing, the attachment, the message, **Send**, the Activity filter, the Activity list | **no**, GA-G9 ([#4760](https://github.com/markgoho/doula-cloud/issues/4760)) |
| 5.B-time | 400 ms, 100 ms | Opening the family from Overview 144 ms, first change at 92 ms. The Care Plan 60 ms. **Handoff** **847 ms**, first change at **624 ms** | **no**, GA-G11 ([#4762](https://github.com/markgoho/doula-cloud/issues/4762)) |
| 6.B-screens | 1 | 1, the Engagement | yes |
| 6.B-decisions | 7 | 7 on **Change the Visit**: when it started, how long, the type, the place, the notes, **Save changes**, **Cancel**. Visits 5. The record's first screen is GA-G9 | yes on the stage's own screens |
| 6.B-memory | yes | yes: each night waiting for a length is named with its day and times | yes |
| 6.B-time | 400 ms, 100 ms | **Change** 32 ms. **Save changes** **1,336 ms**, and a length saved in Hours **1,333 ms**, each busy within 5 ms | **no**, GA-G12 ([#4763](https://github.com/markgoho/doula-cloud/issues/4763)) |
| 6.B-confirmation | yes | yes, since the fix to 6.1 | yes |
| 6.B-cold | yes | yes, no help needed. On the first pass one night was saved with no length and she did not notice until she read Hours | yes |
| 7.B-screens | 1 | 1, the Engagement | yes |
| 7.B-decisions | 4 | 4 in the drawer: two hours, **Send to Imani**, **Cancel** | yes |
| 7.B-confirmation | yes | yes: "Waiting for Imani" to her, "Agreed" to the Client | yes |
| 8.B-screens | 1 | 1, the Engagement | yes |
| 8.B-decisions | 5 | **8** on **Bill hours worked**: From, To, **Show hours**, how the Practice bills (asked once), the amount, when it is due, **Create Invoice**, **Cancel**. **End care** 4 | **no**, GA-G10 ([#4761](https://github.com/markgoho/doula-cloud/issues/4761)) |
| 8.B-memory | yes | yes: the nights and the hours are added up for her | yes |
| 8.B-confirmation | yes | It says what happened ("Care is now Completed.") and not what is left to do, with a night still booked and an Invoice not paid | **no**, GA-G5 ([#4756](https://github.com/markgoho/doula-cloud/issues/4756)) |

**Timing**: at 390x844 in headless Chromium, with the values DevTools gives `Slow 4G` and no CPU throttling, on the development server, with each page's code loaded before the press.

**Seen on the way and already decided**: the emails name no Practice and no Client (ADR-0009). The Client's Invoice lists no hours (8.2). The Client's History says notes on a Visit were updated and never shows them (ADR-0006). "When did the pregnancy end?" is the settled wording ([#943](https://github.com/markgoho/doula-cloud/issues/943)).

### 2026-12-25 — Offline step added and walked ([#1937](https://github.com/markgoho/doula-cloud/issues/1937))

6.O-offline is the plan's one step with no signal ([The Offline step](README.md#the-offline-step)). Walked by script in Chromium on the local stack, with a Practice made for it and the browser's own offline switch: **6.O-offline passed**. At 390x844. The app opened on the Clients list, and the Client and the Visit were there. A Message, and the length and notes of the Visit, read "3 not sent yet", **Hours** said the connection was lost, and with the signal back the service held each once. No other step was walked.

### 2026-12-25 — two decision counts measured again

Counted on the built forms in their component tests, by [the README's rules](../journeys/README.md#the-budget-line), not on a walk of the app. No other step was measured.

| Step | Budget | Measured | Met |
| --- | --- | --- | --- |
| 3.B-decisions | 7 | **7** on **Make a Contract**, at a Practice that sells care both ways: how it is sold, two hours, two rates, **Make a Contract**, **Cancel**. **6** on the form that follows: **Change hours and rates**, **Change names**, two dates, **Save Contract**, **Cancel**. **7** with the hours and rates open there. A Contract whose own terms ask for more, such as a scope of service, adds one for each | yes, GA-G8 ([#4759](https://github.com/markgoho/doula-cloud/issues/4759)) |
| 8.B-decisions | 5 | **5** on **Bill hours worked**: **Change** beside the dates, the amount, when it is due, **Send Invoice**, **Cancel**. The first Invoice a Practice ever sends also asks how it bills, once | yes, GA-G10 ([#4761](https://github.com/markgoho/doula-cloud/issues/4761)) |

### 2026-12-25 — two times measured again

Measured by script on the local stack, on a Client of Rooted Birth Collective with hours to bill: at 390x844 in headless Chromium, with the values DevTools gives `Slow 4G` and no CPU throttling, on the development server, with each page's code loaded before the press. No other step was measured.

| Step | Budget | Measured | Met |
| --- | --- | --- | --- |
| 5.B-time | 400 ms, 100 ms | **Handoff** from the Engagement: the screen changes, with the Client's name on it, at **20 to 37 ms** over three presses | yes, GA-G11 ([#4762](https://github.com/markgoho/doula-cloud/issues/4762)) |
| 6.B-time | 400 ms, 100 ms | **Save changes** with new notes **217 ms**, twice, and a length saved in Hours **217 ms**. Each reads "Not sent yet" until the service answers, then saved | yes, GA-G12 ([#4763](https://github.com/markgoho/doula-cloud/issues/4763)) |

### 2026-12-26 — the record's first phone screen measured again

Counted on the local stack at 390x844 in headless Chromium, by [the README's rules](../journeys/README.md#the-budget-line), on two Clients of Rooted Birth Collective, each opened as an employed Doula and as the Owner. Both are birth work: the record opens on the same layout for postpartum care, which has no **Birth Plan** row. Only the record's first screen was counted, so each stage's own screens keep the numbers above. No other step was measured.

| Step | Budget | Measured | Met |
| --- | --- | --- | --- |
| 5.B-decisions | 7 | **2** on the record's first phone screen: the due date, and the list of sections (**Visits**, **Care Plan**, **Birth Plan**, **Messages**, **Contract**, **Invoices**). **7** with every row counted as its own. A Message is one press away | yes, GA-G9 ([#4760](https://github.com/markgoho/doula-cloud/issues/4760)) |
| 3.B, 4.B, 6.B and 8.B-decisions, where each crosses the record's first screen | 7, 6, 7, 5 | the same **2** | yes, GA-G9 ([#4760](https://github.com/markgoho/doula-cloud/issues/4760)) |
