# Gwen Abara — test plan

- **Journey**: [postpartum-doula.md](../journeys/postpartum-doula.md)
- **Persona**: [postpartum-doula.md](../personas/postpartum-doula.md)
- **A pass means**: one family's hours were sold, worked, added to and billed, and the hours left read the same to Gwen and to the Client at every step.

**Never walked.** Every expected result below was read out of the code on 2026-12-24 ([#4624](https://github.com/markgoho/doula-cloud/issues/4624)). [#4628](https://github.com/markgoho/doula-cloud/issues/4628) holds the first walk.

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
| 6.3 | Press **Write a message**, say how the night went, and send | The Message is in the thread, and in the portal. The Visit's notes are not in the portal anywhere | `manual` |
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
| 8.1 | In Invoices, press **Bill hours worked** | The unbilled nights, their hours and what they come to at the Contract's rates. A night with no length is named above them, with **Record the length** | `manual` |
| 8.2 | Press **Create Invoice** | On a Practice with Stripe connected, the Invoice stands at the amount shown, and the same nights are not offered again. The Client's Invoice says nothing of hours or nights | `manual` |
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

GA-G1 and GA-G2 are closed. Steps 2.2 and 5.1 say what replaced them.

## Run log

### 2026-12-25 — Offline step added and walked ([#1937](https://github.com/markgoho/doula-cloud/issues/1937))

6.O-offline is the plan's one step with no signal ([The Offline step](README.md#the-offline-step)). Walked by script in Chromium on the local stack, with a Practice made for it and the browser's own offline switch: **6.O-offline passed**. At 390x844. The app opened on the Clients list, and the Client and the Visit were there. A Message, and the length and notes of the Visit, read "3 not sent yet", **Hours** said the connection was lost, and with the signal back the service held each once. No other step was walked.

No whole run yet.
