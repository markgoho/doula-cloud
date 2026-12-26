# Gwen Abara — from a price per hour to the last night

- **Persona**: [postpartum-doula.md](../personas/postpartum-doula.md)
- **Goal**: sell a family their hours, work the nights, and never be the only one who knows how many are left
- **Entry point**: cold signup at `/signup`
- **Done looks like**: the family's last night is behind her, and the hours they bought, the hours she worked and the money she was paid agree.

This map was drawn from the code on 2026-12-24 ([#4624](https://github.com/markgoho/doula-cloud/issues/4624)) and first walked on 2026-12-25 ([#4628](https://github.com/markgoho/doula-cloud/issues/4628)). She got from the signup page to the last night, and the hours read the same to her and to the Client each time.

## Moment of truth

**Stage 6 — six in the morning, at a stranger's kitchen counter.** The baby is down, the parents are asleep, and she has a drive ahead of her. She has about two minutes and one hand to say what kind of night it was and how long she was there. If she does it, the hours left are right for both sides and the Invoice writes itself. If she does not, she is back to the spreadsheet by Sunday, and the family is back to asking.

## Words

| Domain term | What Gwen says | Note |
| --- | --- | --- |
| Visit | "a night", "a shift" | She would call only the first meeting a visit |
| Engagement | "my Tuesday family", "the twins" | She names a family by its nights |
| Contract | "the agreement" | |
| Hours, bought and left | "their package", "what they have left" | |
| Care Plan | "the house notes" | How to get in, how the baby eats |
| Visit notes | "the night log" | Feeds, diapers, how long the baby slept |
| End care | "we're wrapping up" | |

Every word in the middle column is a hypothesis.

## Stages

### Stage 1 — Sign up

**Thinking**: "If the next question is my due date, I'm closing this." **Pain points**: none that are hers alone. This is the signup Maya Okonkwo walks ([solo-birth-doula.md](solo-birth-doula.md), stage 1), with the same five screens and the same reason for each.

**Budget**:

* **Screens**: 5 (Hick's Law, Flow)
* **Decisions**: 6 (Hick's Law, Miller's Law)
* **Cold**: yes (Paradox of the Active User)
* **320px**: yes (ADR-0024)

- **1.1** — Answer the signup pages and press **Create your Practice**. She lands on her own Practice, holding all three roles.

### Stage 2 — Say what an hour costs, and what the agreement says

**Thinking**: "Forty-five days, fifty-five nights. Where do I put that?" **Pain points**: the rate has a place, and it is a good one. The agreement has sections for the shortest shift, notice, hours not used, sickness and a baby who comes early or late, so she types her numbers and reads it through (GA-G1).

**Budget**:

* **Screens**: 3 (Hick's Law, Flow)
* **Decisions**: 7 (Hick's Law, Miller's Law)
* **Confirmation**: yes (Peak-End Rule)
* **Cold**: yes (Paradox of the Active User)
* **320px**: yes (ADR-0024)

- **2.1** — In Settings, open **Rates**. Under "Postpartum care on its own", tick **By the hour**, give the daytime and the overnight rate, and save. The birth rate stays empty.
- **2.2** — Open the Contract terms. "What care do you offer?" already has **Postpartum care**, from her Rates. Answer "What should your Contract cover?", type the numbers, and save.

### Stage 3 — Agree the hours with a family

**Thinking**: "Eighty hours, all nights. Let them see the number before they sign." **Pain points**: the baby is not born yet, so the family is buying hours with no dates on them. The Client has to be able to sign in before the Contract can be sent (MO-G6 on Maya's map).

**Budget**:

* **Screens**: 5 (Hick's Law, Flow)
* **Decisions**: 7 (Hick's Law, Miller's Law)
* **Memory**: yes (Working Memory)
* **Confirmation**: yes (Peak-End Rule)
* **320px**: yes (ADR-0024)

- **3.1** — Add the Client, then start work with **Postpartum** as the kind. The due date is optional.
- **3.2** — Invite the Client to sign in.
- **3.3** — Draft the Contract with 80 overnight hours. The price follows from the hours and the rate.
- **3.4** — Send it. The Client reads the hours, the rate and the price in the portal, and signs.

### Stage 4 — Put the nights in the calendar

**Thinking**: "Monday, Wednesday, Friday, ten to six, starting the week they get home." **Pain points**: the baby picks the date. Nights booked before the birth are moved one at a time when the baby comes early, so she books them afterward, in a hurry, with the family waiting to hear.

**Budget**:

* **Screens**: 2 (Hick's Law, Flow)
* **Decisions**: 6 (Hick's Law, Miller's Law)
* **Memory**: yes (Working Memory)
* **Confirmation**: yes (Peak-End Rule)
* **320px**: yes (ADR-0024)

- **4.1** — Record the birth and its day under **Birth outcome**. Nothing asks for it.
- **4.2** — From the Visits section, open **Add several Visits**: three days of the week, 10:00 PM to 6:00 AM, a first and a last day.
- **4.3** — Check the list, take out the night she cannot do, and add the rest in one save.
- **4.4** — Move one night to the next evening when the family asks.

### Stage 5 — Walk in at ten at night

**Thinking**: "Side door. Bottles are on the left. Don't wake the toddler." **Pain points**: she is on the step, on a phone, in the dark. The Care Plan a new Practice starts with asks how baby is fed and where the bottles are, who wakes, where baby sleeps, and about older children, allergies and pets (GA-G2). From the second night on she wants the last night's note first, and her own notes are what she wrote at six in the morning.

**Budget**:

* **Screens**: 2 (Hick's Law, Flow)
* **Decisions**: 7 (Hick's Law, Miller's Law)
* **Time**: 400 ms, 100 ms (Doherty Threshold)
* **320px**: yes (ADR-0024)

- **5.1** — On the first night, open the Engagement on the phone and fill the Care Plan with the family.
- **5.2** — On a later night, open **Handoff**: the Client's number, the last Visit's note, new Messages and the Care Plan on one screen.

### Stage 6 — Close the night — moment of truth

**Thinking**: "Three feeds, one bad hour at four, eight hours. Done. Home." **Pain points**: she writes the night twice, because the note is for her and the family's own account of it is a Message. **Change the Visit** shows seven decisions at once, each there for a reason of its own: when it started, how long it lasted, the type, the place, the notes, **Save changes** and **Cancel**. Only two of them are hers at this hour.

**Budget**:

* **Screens**: 1 (Hick's Law, Flow)
* **Decisions**: 7 (Hick's Law, Miller's Law)
* **Memory**: yes (Working Memory)
* **Time**: 400 ms, 100 ms (Doherty Threshold)
* **Confirmation**: yes (Peak-End Rule)
* **Cold**: yes (Paradox of the Active User)
* **320px**: yes (ADR-0024)

- **6.1** — On the Engagement, press **Change** on tonight's Visit, give how long it lasted and the notes, and save.
- **6.2** — Read the hours left. They have gone down by the night, on the overnight side.
- **6.3** — Send the family a Message with what they need for the day.

### Stage 7 — The hours run low

**Thinking**: "They've got two nights left and they're not ready. Neither am I." **Pain points**: she has to notice, and then ask a tired family for more money. She would like them to have seen the number first.

**Budget**:

* **Screens**: 1 (Hick's Law, Flow)
* **Decisions**: 4 (Hick's Law, Miller's Law)
* **Confirmation**: yes (Peak-End Rule)
* **320px**: yes (ADR-0024)

- **7.1** — The Client sees the hours left in the portal, under **Your hours**.
- **7.2** — She presses **Add hours**, gives the overnight hours, reads the new Contract price, and sends it.
- **7.3** — The Client agrees and signs in the portal. The hours and the price rise then, and not before.

### Stage 8 — Be paid, and wrap up

**Thinking**: "I'm not doing sums at the end. It should already know." **Pain points**: a night with no length recorded is a night she is not paid for, so the bill has to say so before she sends it. Hours left over are a conversation, and the product leaves it to the two of them.

**Budget**:

* **Screens**: 1 (Hick's Law, Flow)
* **Decisions**: 5 (Hick's Law, Miller's Law)
* **Memory**: yes (Working Memory)
* **Confirmation**: yes (Peak-End Rule)
* **320px**: yes (ADR-0024)

- **8.1** — In Invoices, press **Bill hours worked**. The nights no Invoice has billed are listed with their hours and what they come to, and a night with no length is named first.
- **8.2** — Send the Invoice.
- **8.3** — After the last night, end care. The Hours section shows what was left and what it was worth, and refunds nothing by itself.

## Gaps found

GA-G1 to GA-G4 were found by reading the code. The rest were found on the first walk ([the test plan's Run log](../test-plans/postpartum-doula.md#run-log)).

| ID | Stage | Layer | Gap | Issue |
| --- | --- | --- | --- | --- |
| GA-G1 | 2 | Both | **Closed.** A Practice says what care it offers, and its Contract sections follow (`app/src/lib/contractTopics.ts`, ADR-0084). Before: every section offered was written for a birth, with prenatal visits, weeks pregnant and on call, and none covered a shift. | [#4625](https://github.com/markgoho/doula-cloud/issues/4625) |
| GA-G2 | 5 | Experience | **Closed.** A new Practice's Care Plan has a **Once Baby Is Home** group (`defaultCarePlanFields`, `api/internal/staffauth/signup.go`). Before: it asked nothing about how the baby is fed, who wakes, where anybody sleeps, or older children, and postpartum work is offered no Birth Plan to hold it. | [#4626](https://github.com/markgoho/doula-cloud/issues/4626) |
| GA-G3 | 6 | Interaction | **Closed.** Both places now ask in hours and minutes. Before: how long a Visit lasted was typed in minutes in **Change the Visit** (`VisitsPane.svelte`) and in hours in the Hours section (`MissingLength.svelte`). Typing 10 for a ten-hour night saved ten minutes, and the hours left and the Invoice followed. | [#4627](https://github.com/markgoho/doula-cloud/issues/4627) |
| GA-G4 | 4 | Interaction | **Closed.** Every Visit on postpartum work is now postpartum (ADR-0015). Before: a Visit's type was derived from the day the pregnancy ended and never from the kind of work, so on postpartum work with no such day recorded every night read "Prenatal" (`DeriveType`, `api/internal/visit/type.go`). | [#4629](https://github.com/markgoho/doula-cloud/issues/4629) |
| GA-G5 | 8 | Interaction | **Closed.** The **End care** question names what is still open, each with its value and a link: Visits booked, unused hours, what is not billed yet and what is not paid. Before: **End care** said nothing of what is still open: a night booked for tomorrow, 64 unused hours, an Invoice not paid. `**Confirmation**: yes (Peak-End Rule)`, measured no. First walk, 2026-12-25. | [#4756](https://github.com/markgoho/doula-cloud/issues/4756) |
| GA-G6 | 4 | Interaction | **Closed.** The Client gets one email when a Visit is added, moved or loses its day. Before: nothing told the Client when a Visit is moved. Adding six nights sent one email, and moving one sent none. First walk, 2026-12-25. | [#4757](https://github.com/markgoho/doula-cloud/issues/4757) |
| GA-G7 | 8 | Interaction | **Closed.** The button is **Send Invoice** and says who is emailed, or **Create Invoice** and why nobody is. Before: **Create Invoice** sent the Invoice at once and did not say so. First walk, 2026-12-25. | [#4758](https://github.com/markgoho/doula-cloud/issues/4758) |
| GA-G8 | 3 | Interaction | **Closed.** What follows **Make a Contract** asks only for what is still blank, with the hours, the rates and both names shown beside a way to change them. Before: on hourly care, **Change the Draft Contract** asked for the hours and rates given one press before, and for two names already known. `**Decisions**: 7 (Hick's Law, Miller's Law)`, measured 10. First walk, 2026-12-25. | [#4759](https://github.com/markgoho/doula-cloud/issues/4759) |
| GA-G9 | 5 | Interaction | **Closed.** The record's first phone screen is a due date and one list of sections. Before: it held ten things to choose from, and stages 3, 4, 6 and 8 cross it too. `**Decisions**: 7 (Hick's Law, Miller's Law)`, measured 10. First walk, 2026-12-25. | [#4760](https://github.com/markgoho/doula-cloud/issues/4760) |
| GA-G10 | 8 | Interaction | **Closed.** It opens on the hours, with the dates in one line to change. Before: **Bill hours worked** put two dates and a button ahead of the nights it had already added up. `**Decisions**: 5 (Hick's Law, Miller's Law)`, measured 8, and 7 once the Practice had said how it bills. First walk, 2026-12-25. | [#4761](https://github.com/markgoho/doula-cloud/issues/4761) |
| GA-G11 | 5 | Interaction | **Closed.** **Handoff** opens at once with what the record holds. Before: **Handoff** waits for its own read before anything on the screen changes. `**Time**: 400 ms, 100 ms (Doherty Threshold)`, measured 847 ms with nothing shown for 624 ms, under `Slow 4G`. First walk, 2026-12-25. | [#4762](https://github.com/markgoho/doula-cloud/issues/4762) |
| GA-G12 | 6 | Interaction | **Closed.** A save past 200 ms is kept on the device and reads "Not sent yet" until the service has it. Before: saving a night's notes or its length waits on the service. `**Time**: 400 ms, 100 ms (Doherty Threshold)`, measured 1,336 ms and acknowledged within 5 ms, under `Slow 4G`. First walk, 2026-12-25. | [#4763](https://github.com/markgoho/doula-cloud/issues/4763) |

Also hit here, filed elsewhere: **MO-G6** (a Contract cannot be signed until the Client can sign in), and [#1933](https://github.com/markgoho/doula-cloud/issues/1933) (a note written with no signal).

## Open decisions

- **Whether the family can read the night.** A Visit's notes are staff-only by decision ([#251](https://github.com/markgoho/doula-cloud/issues/251), [ADR-0006](../adr/0006-read-follows-the-role.md)). Published postpartum agreements say the doula keeps notes, and leaving the family a log is common in this work, which is Claude's general knowledge and not a source. Whether the product should carry one, or a Message is enough, wants a postpartum doula's answer first.
