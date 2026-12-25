# Camille Boyd — coming back to the same Practice, for different work

- **Persona**: [returning-postpartum-client.md](../personas/returning-postpartum-client.md)
- **Goal**: a second Engagement at a Practice that already knows her, doing postpartum work only, without starting from scratch
- **Entry point**: she calls Priya. In the product, she arrives as a second Engagement on the Client the Practice already holds — not as a second invitation, which is what her old path assumed
- **Done looks like**: two Engagements at one Practice — one closed and still readable, one live and postpartum — reachable from one portal account

Her persona file calls `clients` having no `practice_id` a sign the schema supports her. It does, and since [#309](https://github.com/markgoho/doula-cloud/issues/309) so does the login: one Portal Account reaches many Clients, at most one per Practice (ADR-0015), and every Engagement it reaches is listed together. Stages 5 and 6 below are written against that.

## Moment of truth

**Stage 6 — both of her Engagements, in one list, under the login she already has.** The portal root lists every Engagement her Portal Account reaches, and names each one **"{Practice}, started {date}"** (`engagementLabel`) — so her 2024 birth and this postpartum work sit side by side at Rooted Birth Collective and are told apart by the one fact that is true for every Client. What used to be her moment of truth was the opposite of this: a `409` at the accept, refusing her for being a returning customer. Stage 5 is where that refusal used to land, and it is now the stage where the product recognizes her instead.

## Words

| Domain term | What Camille says | Note |
| --- | --- | --- |
| Engagement | "this time", "last time" | The register says **my care** / "Your care". She is the one Client who needs the word in the plural, and the portal root list is where it has one: one line per Engagement, each labeled by Practice and start date |
| Engagement status | "we're done" / "we're going" | She needs `completed` on the old one and `kind: postpartum` on the new one. Both can be set now: `TransitionHandler` moves status to `completed` with an ending reason, and the Engagement Request that creates her second Engagement names its `kind` directly (**MO-G4**, **CB-G2**, both closed) |
| Client | "you have all this already" | One `clients` row, one person, with as many Engagements as she comes back for (CB-G1, closed) |
| Postpartum | "just the nights" | The product now has a `postpartum` **kind**, not just a status. Her whole Engagement is that word, and `kind` is where it goes (CB-G2, closed) |
| Birth Plan | "not this time" | Left out of her nav entirely, and not offered by URL either (CB-G5, closed) |

## Stages

### Stage 1 — Two years ago, the first Engagement ends

**Thinking**: nothing — it is over and it went well. **Pain points**: none. `TransitionHandler` (`PATCH .../engagements/{id}/status`) runs `UPDATE engagements SET status = 'completed', ending_reason = $2, ending_note = $3 ...`, and records both sides of the move as an `engagement_completed` entry in `activity` (**MO-G4**, closed; `engagement_events` folded into `activity` on [#1423](https://github.com/markgoho/doula-cloud/issues/1423)). A birth Engagement is refused at `completed` until its birth outcome is recorded first (#940's `engagements_completed_is_explained`), so the record cannot simply stop updating — it has to say what happened.

- **1.1** — Priya marks her first Engagement `completed`, naming an ending reason. It stops reading `intake` two years after the fact.

### Stage 2 — She calls Priya

**Thinking**: "They know me." **Pain points**: outside the product entirely — and that is the finding. Every fact she is relying on (who she is, who her doula was, how her first birth went) lives in a message thread and in Priya's memory, not in a field.

- **2.1** — No step. The product is not involved.

### Stage 3 — The Practice types her in again

**Thinking**: "You have all this already." **Pain points**: none. Intake begins at a search, so Priya finds her before there is anything to type. If Priya types her in anyway, `client.CreateHandler` looks before it inserts: `FindCollisions` matches the name, date of birth, email or phone, and the save is refused with the matching records, so the screen can ask whether this is her or a different person (**CB-G1**, closed). A second Engagement is asked for on the Client she already is, through its own Engagement Request, and everything the Practice holds about her is on that one record, so nothing is carried over by hand (**MO-G3**, closed). Saving a Client is free. The Credit locks when the request is approved, one for this Engagement (**MO-G9**, closed; ADR-0017).

- **3.1** — Priya searches for her, opens her existing record, and starts the ask for a second Engagement from it.
- **3.2** — If Priya types in a new Client with the same name and email, the save stops and shows the record that is already there. Saying it is her leads back to 3.1; no second `clients` row is made.

### Stage 4 — Declaring it postpartum-only

**Thinking**: "They know it's not a birth this time, right?" **Pain points**: none. `engagements.kind` (`engagement_kind`: `birth`/`postpartum`, `00042_client_intake_schema.sql`) is exactly the fact `GLOSSARY.md`'s "deliberately generic" claim needed and did not have (**CB-G2**, closed). The Engagement Request Priya raises from Camille's Client detail hub asks "Select whether this is birth or postpartum work" before it can be approved, and the Engagement it creates carries that answer as `kind` from the start — not a status borrowed to say it. Moving `status` itself to anything but `active`/`completed` stays refused (`TransitionHandler`'s own 400), but that refusal no longer matters: `kind` is where the fact belongs, and it is no longer silent.

- **4.1** — Priya raises an Engagement Request for Camille naming `kind: postpartum`. Approving it creates the Engagement already declared as postpartum work.

### Stage 5 — The second invitation, and the login she already has

**Thinking**: "I already have a login for this." **Pain points**: none she meets, though signing in crosses three screens: `/portal/login`, the sign-in link page, then the portal root list. The link page is a recorded choice. The token is spent on a POST behind **Continue**, never on the GET, so a mail scanner cannot burn her link ([ADR-0026](../adr/0026-two-populations-two-sign-in-methods-and-one-token-table.md), NH-G10, [#2215](https://github.com/markgoho/doula-cloud/issues/2215)). The refusal this stage was named for is gone: [#309](https://github.com/markgoho/doula-cloud/issues/309) dropped the table-wide `UNIQUE` on `client_portal_users.identity_uid` that `00006` gave it, and [#819](https://github.com/markgoho/doula-cloud/issues/819) put a narrower rule in its place in `00107_portal_account_client_pair_unique.sql` — one row per Portal Account per Client. ADR-0015's other half, at most one Client per Practice per Portal Account, crosses two tables and so is `acceptInvite`'s own check rather than a constraint. What she meets instead is that **Priya is stopped first, and correctly**: an invitation is raised per Client, not per Engagement (`invite()` reads `client_portal_users` by `client_id`), and after ADR-0017 Camille is one Client with a second Engagement, so `POST .../portal-invite` answers **409 "this client already has portal access"**. There is nothing to accept because she can already get in. The accept-side refusal that remains — **"you already have portal access at this practice -- sign in instead of accepting a new invitation"**, raised when the sign-in address's Portal Account already reaches a Client at this Practice — is reachable only down the branch where the Practice answered ADR-0017's duplicate screen with *a different person* and saved a second Client record for her (CB-G3, closed).

**Budget**:

* **Screens**: 3 (Hick's Law, Flow)
* **Decisions**: 2 (Hick's Law, Miller's Law)
* **Confirmation**: yes (Peak-End Rule)
* **320px**: yes (ADR-0024)

- **5.1** — Priya calls `POST .../portal-invite` on the new Engagement and is told Camille already has portal access. The Notification email carrying the link is the product's own now, not a hand-delivered copy (**RA-G1**, closed).
- **5.2** — Camille signs in the way she always does — a sign-in link to the address she already uses — and reaches both Engagements. Accepting an invitation is one **Continue** button on `/portal/accept-invite#token=…` (ADR-0026: the invitation is the first sign-in link, and a Client has no password), so there is no "I already have an account" fork to choose any more.
- **5.3** — Down the duplicate-Client branch only: she presses **Continue** on the second invitation and is refused with the one refusal left, told to sign in rather than accept.

### Stage 6 — One account, two Engagements — moment of truth

**Thinking**: "Which one has the new thing in it?" **Pain points**: none. Her Portal Account reaches her Client, `engagements_identity_visibility` (`00082`) makes every Engagement that Client holds readable before any one of them is chosen, and `decidePortalLanding` sends a person with more than one to the portal root list rather than into one of them. The list names each Engagement with `engagementLabel` — **"{Practice}, started {date}"** — so two at Rooted Birth Collective are two distinguishable lines rather than two identical ones (CB-G4, closed with [#310](https://github.com/markgoho/doula-cloud/issues/310)). The chrome's own way back to that list carries the same label as its accessible name, and shows the Practice's name alone on screen. Inside either Engagement, the line under **Your care** reads the root list's label, "{Practice}, started {date}", whenever her Client record at that Practice holds another Engagement, so the two read apart once she is inside one (CB-G7, [#2276](https://github.com/markgoho/doula-cloud/issues/2276)). Inside the birth Engagement, **Your care** holds five decisions at once, each one a recorded choice. Under the hub rule each headed group is one decision ([`README.md`](README.md#the-budget-line), "How Decisions are counted"). #2007 chose four of them, its cards for the Birth plan, the Contract, Messages and what she owes. The fifth is **Everything that has happened**, the Client's own Activity (`GLOSSARY.md`, Activity). Hannah Sorensen's stage 3 holds the same hub to 5 ([NH-G11](https://github.com/markgoho/doula-cloud/issues/2216)).

**Budget**:

* **Screens**: 3 (Hick's Law, Flow)
* **Decisions**: 5 (Hick's Law, Miller's Law)
* **Memory**: yes (Working Memory)
* **Time**: 400 ms, 100 ms (Doherty Threshold)
* **Confirmation**: yes (Peak-End Rule)
* **Cold**: yes (Paradox of the Active User)
* **320px**: yes (ADR-0024)

- **6.1** — Sign in → the root list, holding her 2024 birth Engagement and her postpartum one.
- **6.2** — Open one, then use the chrome's way back to the list and open the other. No sign-out, and no second account.

### Stage 7 — No Birth Plan offered, because none applies

**Thinking**: nothing — there is no link there to notice. **Pain points**: none. `OffersBirthPlan` (`engagement/kind.go`, #311/#294) answers `kind == birth && HasLivingOrExpectedBaby`, and Camille's Engagement carries `kind: postpartum`, so the authenticated portal layout leaves the **Birth plan** nav item out entirely rather than rendering it and hoping the page explains itself (**CB-G5**, closed). Navigating to the URL directly meets the portal's ordinary not-found page, not a "No Birth Plan has been created … yet" promise that one is coming — `GLOSSARY.md`'s rule that where a Birth Plan does not apply, she meets no mention of it at all.

**Budget**:

* **Screens**: 1 (Hick's Law, Flow)
* **Decisions**: 4 (Hick's Law, Miller's Law)
* **320px**: yes (ADR-0024)

- **7.1** — Open the portal home → **Contract** link only; no **Birth plan** item in the nav.
- **7.2** — Navigate to the Birth Plan URL directly → the portal's ordinary "not found" page, with a way back to her care.

### Stage 8 — What came with her is the record, not a fresh start

**Thinking**: "I'm explaining all of this again" — true of the message thread, false of the record itself. **Pain points**: none on "have I cared for this person before". Messages stay one continuous thread **per Engagement** (`GLOSSARY.md`) and Plan Instances stay per Engagement (ADR-0001's snapshot rule) — that scoping is correct and unchanged, so a fresh Message thread is still what she meets on the new Engagement. But the question above it now has an answer on both sides: Priya's Client detail hub lists every Engagement Camille's Client record holds — kind, status, started — beside a merged History table of Engagement Requests and Client edits (**CB-G6**, closed, #494), and Camille's own portal root list is the same fact from her side (stage 6).

**Budget**:

* **Screens**: 1 (Hick's Law, Flow)
* **Memory**: yes (Working Memory)
* **320px**: yes (ADR-0024)

- **8.1** — Read her new, empty message thread. Still empty — that scoping did not change.
- **8.2** — Priya opens Camille's Client detail hub → the Work section lists both pieces of work, by kind, and History shows both Engagement Requests.

## Gaps found

| ID | Stage | Layer | Gap | Issue |
| --- | --- | --- | --- | --- |
| CB-G1 | 3 | Interaction | **Closed 2026-09-20, [#1236](https://github.com/markgoho/doula-cloud/issues/1236).** A returning Client is found before one is added: intake begins at a search, `client.CreateHandler` runs lookup-before-insert (`FindCollisions`) and refuses with the matching records rather than inserting blind, and asking for a second Engagement against the Client she already is is its own act, the Engagement Request — whose approval, not the Client save, is what locks a Credit (ADR-0017). One person is one `clients` row with as many Engagements as she returns for; the credit never doubles. | [#307](https://github.com/markgoho/doula-cloud/issues/307) |
| CB-G2 | 4, 7 | Both | **Closed.** `engagements.kind` (`engagement_kind`: `birth`/`postpartum`, `00042_client_intake_schema.sql`) declares what kind of work an Engagement is, set from the Engagement Request that creates it. `GLOSSARY.md`'s claim that Engagement "fits both birth-doula and postpartum-doula work" now holds because the product knows which it is, not because nobody asks. | [#308](https://github.com/markgoho/doula-cloud/issues/308) |
| CB-G3 | 5 | Interaction | **Closed.** A person who already holds a Portal Account now accepts a further invitation through it: `00081_portal_account_reuse.sql` dropped the table-wide `UNIQUE` on `client_portal_users.identity_uid`, and [#819](https://github.com/markgoho/doula-cloud/issues/819) replaced it with `UNIQUE (identity_uid, client_id)` in `00107_portal_account_client_pair_unique.sql`, the one half of ADR-0015's rule a single table can hold. What is left is not a gap but a deliberate refusal, in a different place and different words: a second Client record for her at the *same* Practice is refused at the accept with "you already have portal access at this practice -- sign in instead of accepting a new invitation", and a second invitation on her existing Client is refused at the invite with "this client already has portal access". | [#309](https://github.com/markgoho/doula-cloud/issues/309) |
| CB-G4 | 6 | Interaction | **Closed.** The portal root lists every Engagement a Portal Account reaches, the authenticated chrome carries a persistent way back to that list, and both label an Engagement with `engagementLabel` — "{Practice}, started {date}" — so two at one Practice are told apart by when each began. | [#310](https://github.com/markgoho/doula-cloud/issues/310) |
| CB-G5 | 7 | Both | **Closed.** `OffersBirthPlan` (`engagement/kind.go`) derives whether a Birth Plan applies from `kind` and the recorded birth outcome, on every read. The authenticated portal layout leaves the **Birth plan** nav item out entirely where it answers false, and the route itself renders the portal's ordinary not-found page rather than a Birth-Plan-shaped promise. | [#311](https://github.com/markgoho/doula-cloud/issues/311) |
| CB-G6 | 8 | Both | **Closed.** A Practice can see a Client's Engagements over time on the Client detail hub — a Work section (kind, status, started) beside a merged History of Engagement Requests and Client edits (#494) — and a Client sees her own on the portal root list (stage 6, `engagements_identity_visibility`, `00082`). | [#312](https://github.com/markgoho/doula-cloud/issues/312) |
| CB-G7 | 6 | Experience | **Closed, walked 2026-11-01 ([#2264](https://github.com/markgoho/doula-cloud/issues/2264)): yes at 390x844 and 320x640.** Under **Your care**, the birth Engagement read "Rooted Birth Collective, started Mar 2, 2026" and the postpartum one "Rooted Birth Collective, started Nov 1, 2026"; Mira Castellanos, with one Engagement, read "Rooted Birth Collective" alone. Inside an Engagement, the line under **Your care** now reads the root list's label, "{Practice}, started {date}", wherever her Client record at that Practice holds another Engagement (`portal.Detail.isOneOfSeveral`); with one Engagement it stays the Practice's name. Kind stays unnamed: GLOSSARY.md gives it no Client word. Was: `**Confirmation**: yes (Peak-End Rule)`, measured no on the second run. The root list tells her two Engagements apart, but inside either one the page reads **Your care** over "Rooted Birth Collective". The top bar's link shows the Practice's name alone, `engagementLabel` is only its accessible name and the tab title, and nothing says postpartum. | [#2276](https://github.com/markgoho/doula-cloud/issues/2276) |
| CB-G8 | 7 | Both | **Closed, walked 2026-11-01 ([#2264](https://github.com/markgoho/doula-cloud/issues/2264)): yes at 1440x900.** Both Staff-side readings held, the started plan turned to "Not shown to Camille" on **Change to Postpartum** without a reload, and `POST .../plans/birth_plan` answered `409` on both. `engagement.OffersBirthPlanToStart` (ADR-0015's create side: `kind = birth` and no outcome) now gates the Staff page's **Start the Birth Plan** and `plans.PostInstanceHandler`, which refuses with `409`. The section reads "No Birth Plan. This is postpartum care."; a plan already started reads "Not shown to Camille", with no **Print for the hospital**. Was: A postpartum Engagement's Staff page offers **Start the Birth Plan**. A saved one reads "Camille has not read this yet" and offers **Print for the hospital**, though `OffersBirthPlan` keeps it out of her portal. Her portal history then lists "Your Birth Plan was started." Only the portal reads the derivation CB-G5 built. | [#2277](https://github.com/markgoho/doula-cloud/issues/2277) |
| CB-G9 | 5 | Experience | **Closed, walked 2026-11-01 ([#2264](https://github.com/markgoho/doula-cloud/issues/2264)): yes at 1440x900, 390x844 and 320x640, signed in and signed out; #2522 closed.** The status shows on the Engagement page and the Client hub; the Clients list shows no invite status for anyone (#2022). Down the duplicate-Client branch, the accept refusal ADR-0015 calls for used to print the API's own words to a Client already signed in, with no way on to her care, and **Continue** stayed. It now reads "You can already see your care at {Practice}." with **Go to your care** when she is signed in, **Sign in** when she is not, and no **Continue** (`PORTAL_ACCESS_ALREADY_HERE`). The refused accept is recorded on the invited Engagement's Activity, "Invite refused: the Client signs in through another record". The invite status, on the Engagement page and the Client hub, reads "Invite refused: signs in through another record" ([#2522](https://github.com/markgoho/doula-cloud/issues/2522)), with "Combine the two records: save this Client's details, and you will be asked whether the other record is the same person." under it on the Engagement page and no link to the other record; **Send Contract** is held back as for a Client never invited. | [#2279](https://github.com/markgoho/doula-cloud/issues/2279), [#2522](https://github.com/markgoho/doula-cloud/issues/2522) |

Also hit here, filed on their owning maps: **MO-G4** (closed — her first Engagement can now be marked `completed`, and `intake` → `active` moves automatically with the first Visit scheduled), **MO-G3** (closed — her record holds what the Practice asked, and the second Engagement hangs off that same record), **MO-G9** (narrowed — a Credit no longer locks per Client; sizing the founding grant is now [#243](https://github.com/markgoho/doula-cloud/issues/243)'s question), **RA-G1** (the invite arrives by hand), **NH-G4** (the unconditional "Welcome to {practiceName}" heading), and [#212](https://github.com/markgoho/doula-cloud/issues/212) (raw `engagement_status` and "Engagement" in portal copy).

## Open decisions

Not gaps, and not `journey-gap` issues. Model questions here are out of scope for this effort and are parked on [#224](https://github.com/markgoho/doula-cloud/issues/224).

- **Is "postpartum-only" a kind of Engagement, a Plan Template choice, or a Practice's own service list?** **Settled: a kind of Engagement.** CB-G2 (closed) landed `engagements.kind` (`birth`/`postpartum`), and CB-G5 (closed) reads it directly to decide which portal links show — neither a Plan Template choice nor a Practice's own service list was built or needed.
- **Does one identity hold many Clients, or does one Client hold many Engagements?** ~~CB-G1 and CB-G3 are the same problem seen from two tables.~~ **Settled: both.** ADR-0015 answers the first — a Portal Account reaches many Clients, at most one per Practice, which is what [#309](https://github.com/markgoho/doula-cloud/issues/309) built and [#819](https://github.com/markgoho/doula-cloud/issues/819) made the table's own rule. ADR-0017 answers the second — a Client is found before one is added, and a further Engagement is asked for against the record she already is. They were decided together, as this said they should be, and the CB-G1 row in the table above now agrees ([#1236](https://github.com/markgoho/doula-cloud/issues/1236)).
