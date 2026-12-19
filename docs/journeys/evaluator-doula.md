# Tasha Bell — evaluate and decide

- **Persona**: [evaluator-doula.md](../personas/evaluator-doula.md)
- **Goal**: answer one question fast — is this built for what I actually do, and can I get out again if it is not?
- **Entry point**: a search result or a doula Facebook group, landing on a marketing site that does not exist yet
- **Done looks like**: a Practice with one test Client in it and an intention to come back — **or** a clear reason she left. Both close the journey.

Tasha is the only Persona who may legitimately abandon. Every stage therefore names its **abandon point**: what makes her close the tab there.

## Moment of truth

**Stage 4 — the first screen after she creates a Practice.** She has spent her fifteen minutes to get here. This screen is the product's one chance to say "doula" and "birth plan" back to her. It now does (TB-G4, closed): the old seven-link menu is gone, replaced by a role-scoped top bar and a **Settings** hub, and this screen names the birth plan, the visits and the contract a first Client will bring.

## Words

Tasha is not yet a domain expert. She is the Persona furthest from `GLOSSARY.md`.

| Domain term | What Tasha says | Note |
| --- | --- | --- |
| Practice | "my business", "us two" | Signup asks for a "Practice name" in her first 15 seconds |
| Engagement | "a client" | She has never heard the word and never will unless we teach it |
| Client | "my clients", "the mom" | `GLOSSARY.md` avoids "mom" deliberately |
| Plan Template | "the form" | `GLOSSARY.md` avoids "form" deliberately — the two agree on nothing |
| Birth Plan | "birth plan" | The one term that matches. It is also the term she is shopping for |

The divergence is the finding: the terms she arrives with are the terms `GLOSSARY.md` explicitly rejects. This is not a naming quibble at the top of the funnel — it is the vocabulary of the page that has to sell her.

## Stages

### Stage 1 — Find it and judge it in thirty seconds

**Thinking**: "Is this another clinic tool wearing a doula costume?" **Pain points**: she has been burned by medical software before. Three other tabs are open. She wants to see "doula" and "birth plan" before she gives anyone an email address.

**Budget**:

* **Screens**: 1 (Hick's Law, Flow)
* **Cold**: yes (Paradox of the Active User)
* **320px**: yes (ADR-0024)

- **1.1** — Follow a link from a search result or a Facebook group.
- **1.2** — Read what the product is for.

**Abandon point**: she never arrives at all. There is no marketing site (TB-G1).

### Stage 2 — Find the price

**Thinking**: "What does this cost, per month, for two doulas?" **Pain points**: pricing is the second question she asks, and an unanswered one reads as expensive.

**Budget**:

* **Screens**: 1 (Hick's Law, Flow)
* **Cold**: yes (Paradox of the Active User)
* **320px**: yes (ADR-0024)

- **2.1** — Look for a pricing page.

**Abandon point**: no price is published on the marketing site. That half of TB-G2 moved to [#868](https://github.com/markgoho/doula-cloud/issues/868) (what the site says) and [#284](https://github.com/markgoho/doula-cloud/issues/284) (building it). The in-product half is closed: once signed up, **Billing** states `One Credit covers one piece of work with a Client, birth or postpartum, from intake to the end of care.`, `One Credit costs $20.00`, and runs every ledger row through a label instead of printing the raw enum (TB-G2's in-product half and TB-G3, both closed).

### Stage 3 — Sign up

**Thinking**: "Fine, I will spend one minute." **Pain points**: she has none of Maya's motivation. Every field costs her. Signup is four short pages and not one form, by decision ([#2049](https://github.com/markgoho/doula-cloud/issues/2049)): the brief's Hick's Law row asks for a form "in sequence, not as a wall", and its tension with Tesler's Law lets Hick win "on what is shown at once", not on how many screens a journey crosses. So the stage crosses five screens, and no page asks more than six decisions of her at once, where the one form asked eight (TB-G8).

**Budget**:

* **Screens**: 5 (Hick's Law, Flow)
* **Decisions**: 6 (Hick's Law, Miller's Law)
* **Memory**: yes (Working Memory)
* **Confirmation**: yes (Peak-End Rule)
* **Cold**: yes (Paradox of the Active User)
* **320px**: yes (ADR-0024)

- **3.1** — Open `/signup`.
- **3.2** — Answer three question pages ([#2049](https://github.com/markgoho/doula-cloud/issues/2049)): First name, Last name, Email, Password; then the Practice name (optional); then the state she works from and Timezone.
- **3.3** — Press **Create your Practice** on "Check your answers" (`POST /api/staff/signup`). The Practice, the Staff record, and a membership holding Owner + Admin + Doula are created in one statement (`signup.go:152`).

This stage is genuinely cheap and is the strongest leg of her journey. Four short pages, each saying why it asks, and no email confirmation step before she is in.

- **3.3-a** — Look for anything telling her roles exist. Signup itself no longer says; the first screen after it does: "You hold every role — Owner, Admin and Doula. Anyone you invite holds only the roles you choose." (moved there by #2049). The role-scoped **Staff** nav item leads to the roster (TB-G7, closed).

**Abandon point**: "Practice name" asks her to name a business she may not think of as one. Lower risk since #1536: the field says "(optional)", comes after her own name, and its hint says an empty field gives the Practice her own name. Worth watching.

### Stage 4 — The first screen — moment of truth

**Thinking**: "Show me the thing I came for." **Pain points**: none remaining. The old seven-link menu is gone ([#452](https://github.com/markgoho/doula-cloud/issues/452), closed): Clients, Billing and Staff moved into the shell's persistent, role-scoped top bar, Plan Templates, Contract Template and Payments moved under **Settings**, and this screen is now `OverviewHub`'s zero-Client state, which names the work rather than the filing cabinet and offers one action. Until her first Client, the bar holds only the four sections that have something in them before one (TB-G10, [#2183](https://github.com/markgoho/doula-cloud/issues/2183)).

**Budget**:

* **Screens**: 1 (Hick's Law, Flow)
* **Decisions**: 5 (Hick's Law, Miller's Law)
* **Memory**: yes (Working Memory)
* **Time**: 400 ms, 100 ms (Doherty Threshold)
* **Confirmation**: yes (Peak-End Rule)
* **Cold**: yes (Paradox of the Active User)
* **320px**: yes (ADR-0024)

- **4.1** — Land on `/practices/[practiceId]`.
- **4.2** — Read "Nothing is here yet, because no Client is. Add one and this becomes the Client's Birth Plan, the Visits with the Client, and the Contract and Invoices between the Client and your Practice." and follow **Add your first Client**.

**Abandon point**: none remaining (TB-G4, closed by [#287](https://github.com/markgoho/doula-cloud/issues/287)).

### Stage 5 — Kick the tires

**Thinking**: "Let me put a fake client in and see what happens." **Pain points**: she must invent a client to see any real screen. Then the Start work form asks three things in one act, by decision: the kind of work and the due date are the ask itself ([ADR-0017](../adr/0017-twelve-columns-a-practice-defined-layer-and-an-engagement-that-is-asked-for.md)), and "Who is the Doula?" was put on the same form as "one more press inside the act" ([#1515](https://github.com/markgoho/doula-cloud/issues/1515)), which rejected both leaving it out for the only Doula and asking it on a later screen. Beside them sit the optional Note ([#1512](https://github.com/markgoho/doula-cloud/issues/1512)) and a way to leave with the Client saved and nothing started ([#1611](https://github.com/markgoho/doula-cloud/issues/1611)). So the largest screen in the stage holds six decisions, a radio group counted as one, where the name question holds four (TB-G11).

**Budget**:

* **Screens**: 5 (Hick's Law, Flow)
* **Decisions**: 6 (Hick's Law, Miller's Law)
* **Memory**: yes (Working Memory)
* **Time**: 400 ms, 100 ms (Doherty Threshold)
* **Confirmation**: yes (Peak-End Rule)
* **Cold**: yes (Paradox of the Active User)
* **320px**: yes (ADR-0024)

- **5.1** — On her empty Practice, press **Add your first Client**. Intake is one question (ADR-0017): the name. The date of birth, email, phone, address and whatever the Practice put on its own Client Field Template are added later from the Client's record.
- **5.2** — Answer the name question and press **Save and continue**. The save is **free** and creates a Client and nothing else — no Engagement, no credit spent — and opens the Start work form for that Client.
- **5.2-b** — **Start work with {name}** on that form. This is the act that costs, and it says so before she commits: "Starting work with {name} uses 1 Credit. This Practice has 3 Welcome credits. After this, it has 2." ([#1612](https://github.com/markgoho/doula-cloud/issues/1612)). She holds Owner, so asking and approving collapse into one act, and the Engagement is created and the Credit locked there; she lands on the Engagement's page, which says "Work with {name} started." A trial still has a size — three Engagements, not three Clients — but it is now named on screen rather than discovered at a paywall.
- **5.3** — Open the Engagement from the Clients list.
- **5.4** — See On call, Birth outcome, Contract, Visits, Care Plan, Birth Plan, Invoices, Offers, Messages and Activity on one page. This is the first moment the product looks like doula work — three presses past the first screen.

### Stage 6 — Judge the exit

**Thinking**: "If I hate this in six months, do I get my clients back?" **Pain points**: both halves of her stated question are answered from **Settings**, and both need a second factor first, by decision. The export and starting deletion are two of the five acts that take every record out at once or cannot be undone ([#1532](https://github.com/markgoho/doula-cloud/issues/1532), ADR-0026's amendment for [#1492](https://github.com/markgoho/doula-cloud/issues/1492)), and since [#1531](https://github.com/markgoho/doula-cloud/issues/1531) a new Owner enters her Practice without one. So her answer is "yes, after you set up an authenticator app", and the detour's shape is set by records too: enrollment asks for her password again ([#606](https://github.com/markgoho/doula-cloud/issues/606)'s decision 2), verifies her email first when she has not ([#1504](https://github.com/markgoho/doula-cloud/issues/1504)), then shows the QR code, and sends her back to the screen she left (#1532). The longest path is deletion's: Settings, **Delete this Practice**, the password, "Verify your email address first", the QR code, and **Delete this Practice** again, six screens where an enrolled Owner crosses two. The export's return lands on its own group, **Security and data**, where **Download** now is ([#2185](https://github.com/markgoho/doula-cloud/issues/2185)). Both acts start on the Settings hub, whose shape is [#2028](https://github.com/markgoho/doula-cloud/issues/2028)'s: four headed groups of rows, with **Delete this Practice** set apart at the end. Counted one decision per headed group, the founder's decision on #2185, Settings was 5, so the Decisions budget was 5. [#3617](https://github.com/markgoho/doula-cloud/issues/3617) (closed) redrew Settings as a list under six short group headings, so it is now 7 and so is the budget (2026-12-19, #3747's walk; the export row is now **Download your data**, under **DoulaCloud account**).

**Budget**:

* **Screens**: 6 (Hick's Law, Flow)
* **Decisions**: 7 (Hick's Law, Miller's Law) — was 5; Settings now draws six headed groups and **Delete this Practice**, by [#3617](https://github.com/markgoho/doula-cloud/issues/3617) (changed 2026-12-19, #3747's walk)
* **Confirmation**: yes (Peak-End Rule)
* **Cold**: yes (Paradox of the Active User)
* **320px**: yes (ADR-0024)

- **6.1** — Look for an export.

**Abandon point**: none remaining. **Settings** offers a whole-Practice data export and **Delete this Practice**, a 30-day countdown before erasure (TB-G5, closed, split across [#288](https://github.com/markgoho/doula-cloud/issues/288) (export) and [#871](https://github.com/markgoho/doula-cloud/issues/871) (deletion)).

### Stage 7 — Judge the way in (migrating owner)

**Thinking**: "I have two years of clients in a spreadsheet and a Drive folder." **Pain points**: Tasha *is* the migrating owner. Her existing data is the reason switching is expensive.

**Budget**:

* **Screens**: 2 (Hick's Law, Flow)
* **Decisions**: 3 (Hick's Law, Miller's Law)
* **Confirmation**: yes (Peak-End Rule)
* **Cold**: yes (Paradox of the Active User)
* **320px**: yes (ADR-0024)

- **7.1** — Look for an import.

**Abandon point**: there is no import (TB-G6, ruled out of v1 on [#175](https://github.com/markgoho/doula-cloud/issues/175)). Every Client must be typed by hand. Each row can be reproduced now, one question at a time, with every column the Practice adds to its own Client Fields (MO-G3, closed), but two years of rows cannot arrive together.

## Gaps found

| ID | Stage | Layer | Gap | Issue |
| --- | --- | --- | --- | --- |
| TB-G1 | 1 | Both | No marketing site exists. Her journey starts on a page that has not been built. | [#284](https://github.com/markgoho/doula-cloud/issues/284) |
| TB-G2 | 2 | Experience | **Narrowed; the in-product half is closed** ([#285](https://github.com/markgoho/doula-cloud/issues/285)): **Billing** now states `One Credit costs $20.00` before purchase. No price is published on the marketing site — that remainder moved to [#868](https://github.com/markgoho/doula-cloud/issues/868) (what the site says) and [#284](https://github.com/markgoho/doula-cloud/issues/284) (building it). | [#285](https://github.com/markgoho/doula-cloud/issues/285) (in-product, closed), [#868](https://github.com/markgoho/doula-cloud/issues/868), [#284](https://github.com/markgoho/doula-cloud/issues/284) (marketing site) |
| TB-G3 | 2 | Interaction | **Closed.** The Billing screen now states what a Credit buys ("One Credit covers one piece of work with a Client, birth or postpartum, from intake to the end of care.") and its origin column runs every value through a label instead of printing the raw enum. | [#286](https://github.com/markgoho/doula-cloud/issues/286) |
| TB-G4 | 4 | Experience | **Closed.** The first screen is now `OverviewHub`'s zero-Client state: it names the birth plan, the visits, the contract and the invoices a first Client will bring, and offers one action, not a menu. | [#287](https://github.com/markgoho/doula-cloud/issues/287) |
| TB-G5 | 6 | Interaction | **Closed, split in two.** **Settings** offers a whole-Practice data export and **Delete this Practice**, a 30-day countdown before erasure. | [#288](https://github.com/markgoho/doula-cloud/issues/288) (export), [#871](https://github.com/markgoho/doula-cloud/issues/871) (deletion) |
| TB-G6 | 7 | Interaction | No data import for a migrating owner. **Closed without a build**: ruled out of v1 on [#175](https://github.com/markgoho/doula-cloud/issues/175), first priority after launch. A row can be retyped by hand since MO-G3 closed. | [#289](https://github.com/markgoho/doula-cloud/issues/289) |
| TB-G7 | 3 | Experience | **Closed.** Signup grants Owner + Admin + Doula, and the first screen after it says so ([#878](https://github.com/markgoho/doula-cloud/issues/878); moved off signup by [#2049](https://github.com/markgoho/doula-cloud/issues/2049)). The Staff screen speaks the team's words, `Owner, Admin, Doula`, not the schema's ([#262](https://github.com/markgoho/doula-cloud/issues/262), closed), and a role-scoped **Staff** nav item signposts the roster from every screen. | [#290](https://github.com/markgoho/doula-cloud/issues/290) |
| TB-G8 | 3 | Interaction | **Closed by a budget change.** Signup failed `**Screens**: 2 (Hick's Law, Flow)` — measured 5 (four question pages since [#2049](https://github.com/markgoho/doula-cloud/issues/2049), then Overview) — and `**Decisions**: 5 (Hick's Law, Miller's Law)` — measured 6 on "Check your answers", on the second walk, 2026-10-27. Both lines were set for the one-screen form that #2049 replaced. The founder's decision on #2049, and the brief's Hick's Law row it rests on, settled it: the budget is now 5 and 6, with the reason in stage 3's Pain points. Maya Okonkwo's stage 1 and Renata Alvarez's stage 0 moved with it. | [#2181](https://github.com/markgoho/doula-cloud/issues/2181) |
| TB-G9 | 3, 4 | Experience | **Closed.** Walked again 2026-11-01 on two fresh signups ([#2264](https://github.com/markgoho/doula-cloud/issues/2264)): "You created your Practice, Bell Birth Support." stood before the heading, focused, at 1280x800, and the same on a second signup at 320x640; a reload said nothing. 3.B-confirmation and 4.B-confirmation read yes. Overview now opens, on arrival from signup only, with "You created your Practice, *Practice name*." as a focused status before its heading, the same carrier a Client's save and the start of work use ([#1710](https://github.com/markgoho/doula-cloud/issues/1710)); a reload or a later visit says nothing. Was: nothing said her Practice was created. `**Confirmation**: yes (Peak-End Rule)` — measured no on stage 3 and on stage 4: Overview said what to do next, and only the Practice's name in the top bar implied it existed. Second walk, 2026-10-27. | [#2182](https://github.com/markgoho/doula-cloud/issues/2182) |
| TB-G10 | 4 | Experience | **Closed.** Walked again 2026-11-01 on a fresh signup ([#2264](https://github.com/markgoho/doula-cloud/issues/2264)): the bar held Overview, Credits, Staff and Settings, and with **Add your first Client** 4.B-decisions measured 5 at 1280x800, yes. Was: the top bar put ten destinations over an empty Practice. `**Decisions**: 5 (Hick's Law, Miller's Law)` — measured 13: ten destinations, the account menu, the pilot feedback link and **Add your first Client**. The body itself offers one action. Second walk, 2026-10-27. Until the Practice has a Client, the bar now offers only the sections that hold something before one: Overview, Credits, Staff and Settings for an Owner or Admin, Overview and Settings for a Doula. Clients, Schedule, On call, Invoices, Contracts and Offers appear with the first Client, and a section she is inside is drawn anyway, marked current. Counted the way 4.B-decisions' note counts (the bar's destinations and the one way forward), an Owner's first screen is 5. **Update 2026-12-19 ([#3747](https://github.com/markgoho/doula-cloud/issues/3747)'s walk)**: Credits left the bar by [#3617](https://github.com/markgoho/doula-cloud/issues/3617) ("Credits is reached from Settings and is no longer in the nav"), so the side nav is Overview, Staff and Settings and an Owner's first screen is 4. The Credits lists above are the stale side. | [#2183](https://github.com/markgoho/doula-cloud/issues/2183) |
| TB-G11 | 5 | Interaction | **Closed by a budget change.** Starting work with a first Client failed `**Decisions**: 3 (Hick's Law, Miller's Law)` — measured 8 on the Start work form and 4 on the name question, page body only, on the second walk, 2026-10-27. The line was set by [#1683](https://github.com/markgoho/doula-cloud/issues/1683) for the old intake, "one intake question per page", before [#1611](https://github.com/markgoho/doula-cloud/issues/1611) made the stage the name question and then the Start work form. Every control on that form is a recorded choice: the kind and the due date are the ask (ADR-0017), the founder's decision on [#1515](https://github.com/markgoho/doula-cloud/issues/1515) put "Who is the Doula?" there and refused to drop it for the only Doula, the Note stayed on [#1512](https://github.com/markgoho/doula-cloud/issues/1512), and the way out is #1611's. The brief says no field is deleted to make a form shorter, and the stage's Screens line of 5 leaves room for the form to be two pages, where holding each page to 3 takes a page for each of its four questions. So the budget is now 6, with the reason in stage 5's Pain points. Counted with a radio group, a select or a date as one decision, as the only budget note that states a rule for this form does (Renata Alvarez's 0.B-decisions, "A radio group is one decision"); counted per option the form is 8, over the cap of 7 that the Budget line sets for every stage. Maya Okonkwo's stage 3 and Dee Whitlock's stages 4 and 5 moved with it. Measured again 2026-11-01 ([#2264](https://github.com/markgoho/doula-cloud/issues/2264)): 6 on the Start work form, counted that way, and 4 on the name question, yes. Dee Whitlock's 4.B-decisions and 5.B-decisions, measured the same day on the same form at 1280x800: 6 and 6, yes. | [#2184](https://github.com/markgoho/doula-cloud/issues/2184) |
| TB-G12 | 6 | Both | **Closed by a budget change.** Both exit acts need a second factor first, and sit at the bottom of the Settings hub. `**Screens**: 2 (Hick's Law, Flow)` — measured at least 5 for a new Owner (Settings, three enrollment steps, Settings again); `**Decisions**: 2 (Hick's Law, Miller's Law)` — measured 14 on Settings. Second walk, 2026-10-27. **Screens: closed by a budget change.** The budget is now 6, deletion's path with the detour, because every screen on it is a recorded choice: the second factor (#1532), the password (#606), verification first (#1504) and the return to the screen she left (#1532); the reason is in stage 6's Pain points. The export's return now lands on **Security and data**, where **Download** is. **Decisions: closed by a budget change.** The hub's 14 controls are #2028's shape, and the README caps a Decisions budget at 7. The founder's decision on #2185 (2026-10-29) counts each headed group on a hub page as one decision, so Settings is 5: its four groups and **Delete this Practice**. The budget is now 5, the rule is in the README's Budget line, and nothing is rebuilt. Measured again 2026-11-01 ([#2264](https://github.com/markgoho/doula-cloud/issues/2264)) at 1280x800: Decisions 5 on Settings, the largest screen, yes. Screens: deletion's path was walked through Settings, **Delete this Practice**, the password and "Verify your email address first", and nothing else appeared on it; the local Auth emulator cannot enroll TOTP, so the QR code and the return were not walkable, and the return was confirmed under an enrolled Owner, with **Download** in view at **Security and data**. 6, yes. **Update 2026-12-19 ([#3747](https://github.com/markgoho/doula-cloud/issues/3747)'s walk)**: the Decisions budget is now 7, not 5. [#3617](https://github.com/markgoho/doula-cloud/issues/3617) redrew Settings with six headed groups plus **Delete this Practice**, which is 7 by #2185's rule and is the table's cap. The 5 above is the stale side. | [#2185](https://github.com/markgoho/doula-cloud/issues/2185) |

Also hit here, filed on their owning maps: **MO-G3** (Client takes name and email only — closed; it was why TB-G6 could not be worked around by hand).
