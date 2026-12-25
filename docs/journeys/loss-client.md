# Nadia Haddad — the Engagement that ends without a living baby

- **Persona**: [loss-client.md](../personas/loss-client.md)
- **Goal**: leave, be supported, and not be spoken to as though the pregnancy is still happening
- **Entry point**: already signed in to `/portal`. Her journey turns mid-way, not at the start
- **Done looks like**: the record is accurate, Maya can still support her, and no screen, label, or notification addresses her as a pregnant person

Written first, before the two other client maps, because the method standard says to walk Nadia before any journey hers overlaps. Everything below was read from the code; none of it has been executed.

## Moment of truth

**Stage 4 — the first screen after three weeks away.** Every other stage is something the Practice does or fails to do. This is the one moment Nadia herself chooses to come back, and the screen she meets decides whether she ever opens the portal again. Today that screen greets her by name of Practice, shows her a status that has not moved since intake, and offers her a Birth Plan.

## The cruelty is static, not automated — today

The product **cannot yet be cruel by automation.** No email or push reaches a Client because a date arrived: a reminder about an Invoice goes only when an Owner or an Admin sends it (see Open decisions), and the only push that exists is content-free and fires on a new Message (ADR-0002). Nothing will email her "your baby is due in 3 weeks", because nothing can.

So every wound on this map is a **static** one: a word on a screen, a link that will not go away, a status that cannot move. That is a finding, not a reprieve: it means the requirement lands on work not yet done. **Every future gap that adds scheduling, reminders, due dates, or automated copy inherits this journey as a constraint.** See Open decisions.

## Words

| Domain term | What Nadia says | Note |
| --- | --- | --- |
| Engagement | "Maya", "the doula thing" | The register says **my care** / "Your care". She is unlikely to name it at all |
| Engagement status | — | She has no word for it, and the portal shows her the raw enum (`intake`) — [#212](https://github.com/markgoho/doula-cloud/issues/212) |
| Birth Plan | "the birth plan" | Unchanged, and that is the problem: the document is named for an event that produced no living baby |
| Visit | "when Maya came" | No client-facing surface (`GLOSSARY.md`), so nothing to name |
| Contract | "what I signed" | The portal shows her the word **voided** |
| Invoice | "what I still owe" | No client-facing surface at all — NH-G6 |

## Stages

### Stage 1 — A live Engagement, four months in

**Thinking**: nothing about the software. It works. **Pain points**: none she would name, but signing in and reading the thread crosses four screens, each one a recorded choice. The sign-in link spends its token on a POST behind **Continue**, never on the GET, so a mail scanner cannot burn her link before she reads it ([ADR-0026](../adr/0026-two-populations-two-sign-in-methods-and-one-token-table.md)). That page is a screen between the sign-in form and her Engagement. And the thread is on its own **Messages** page, behind a card on **Your care** that already quotes the newest message, since the hub ([#2007](https://github.com/markgoho/doula-cloud/issues/2007)). Reading the newest message needs only **Your care**, but replying needs the thread. The four are `/portal/login`, the sign-in link page, **Your care** and **Messages**. Her 30-day rolling session (ADR-0026) means she rarely crosses the first two. **Your care** holds five decisions at once, each one a recorded choice. Under the hub rule each headed group is one decision ([`README.md`](README.md#the-budget-line), "How Decisions are counted"). #2007 chose four of them, its cards for the Birth plan, the Contract, Messages and what she owes. The fifth is **Everything that has happened**, the Client's own Activity (`GLOSSARY.md`, Activity). Hannah Sorensen's stage 3 holds the same hub to 5 ([NH-G11](https://github.com/markgoho/doula-cloud/issues/2216)). This stage exists to fix what the record holds before the turn: a signed Contract, a filled Birth Plan Instance, eleven Visits, and a message thread.

**Budget**:

* **Screens**: 4 (Hick's Law, Flow)
* **Decisions**: 5 (Hick's Law, Miller's Law)
* **Time**: 400 ms, 100 ms (Doherty Threshold)
* **320px**: yes (ADR-0024)

- **1.1** — Sign in at `/portal/login`, land on `/portal/engagements/[engagementId]` (`GET /api/portal/session` → `decidePortalLanding`).
- **1.2** — Read and send messages in the one continuous thread.

### Stage 2 — The loss; the Practice tries to mark it

**Thinking**: none — she is not in the app. This stage is Maya's. **Pain points**: there is nothing to mark and no way to mark it. `engagements` is `(id, client_id, practice_id, status, created_at)` — the row can hold **what the Engagement is at**, and nothing about **what happened**. And of the four statuses, none is true: `active` says the pregnancy continues, `completed` says the work finished, `postpartum` is the nearest and still describes a birth with a baby at the end of it. Even had a truthful value existed, no code anywhere runs `UPDATE engagements` (**MO-G4**), so it could not be set.

- **2.1** — Maya looks for a way to record what happened. **No screen does this.**

### Stage 3 — Three weeks of not opening the portal

**Thinking**: "I can't." **Pain points**: none the product inflicts today — see the static-cruelty note above. Staff Messages still reach her as a content-free push that wakes a fetch, which is the correct transport for this moment: the push itself says nothing.

- **3.1** — Messages from Maya arrive in the thread. Her device is woken by a content-free push (ADR-0002); the content is fetched only if she opens it.
- **3.2** — She does not open it. Nothing escalates, because nothing can.

### Stage 4 — She opens the portal — moment of truth

**Thinking**: "Please do not ask me how far along I am." **Pain points**: three, all on one screen.

1. The `<h1>` is **"Welcome to Rooted Birth Collective"** — an unconditional greeting written for a first visit, rendered on every visit forever (NH-G4).
2. **Status: `intake`** — the raw enum ([#212](https://github.com/markgoho/doula-cloud/issues/212)), and still `intake` because status never moves (**MO-G4**). The screen tells her her care is just getting started.
3. The second link on the page is **Birth Plan** (NH-G2).

**Budget**:

* **Screens**: 1 (Hick's Law, Flow)
* **Decisions**: 5 (Hick's Law, Miller's Law)
* **Memory**: yes (Working Memory)
* **Time**: 400 ms, 100 ms (Doherty Threshold)
* **Confirmation**: yes (Peak-End Rule)
* **Cold**: yes (Paradox of the Active User)
* **320px**: yes (ADR-0024)

- **4.1** — Open `/portal/engagements/[engagementId]` (`GET /api/portal/engagements/{id}` → `practiceName`, `status`, `createdAt`).
- **4.2** — Read the heading, the status, and the created date. The created date is the only date the portal has — there is no due date anywhere (**MO-G3**), and after a loss the date her care began is a strange thing to be shown.
- **4.3** — See the **Birth Plan** and **Contract** links, then the message thread.

### Stage 5 — The Birth Plan will not go away

**Thinking**: "I don't want to see that." **Pain points**: the link is fixed in the page, second from the top, and nothing can retire it. The Plan Instance can be overwritten by Staff, never archived or hidden, and deletion is ruled out — the Engagement is a permanent record. Opening it renders the full document with a **Print** button.

**Budget**:

* **Screens**: 1 (Hick's Law, Flow)
* **Decisions**: 2 (Hick's Law, Miller's Law)
* **Confirmation**: yes (Peak-End Rule)
* **320px**: yes (ADR-0024)

- **5.1** — The link is present whether or not she taps it.
- **5.2** — If she taps it: the filled Birth Plan, read-only, with **Print** (`GET .../birth-plan`). If no Instance exists the page says "No Birth Plan has been created for this Engagement yet" — which is the friendlier of the two outcomes here, by accident.

### Stage 6 — Money, and the word "voided"

**Thinking**: "Am I still being charged for this?" **Pain points**: the portal has **no Invoice surface at all** (NH-G6), so the one question she is most likely to have has no answer on screen. And when Maya voids the Contract (Dee's stage 7), the portal shows her `Status: voided` plus "Voided — this Contract is no longer active." — the ledger's word, delivered with no human context, on the document she signed when she was pregnant (NH-G5).

**Budget**:

* **Screens**: 2 (Hick's Law, Flow)
* **Memory**: yes (Working Memory)
* **320px**: yes (ADR-0024)

- **6.1** — Open the Contract page (`GET .../contract`).
- **6.2** — Read the status. A `voided` Contract still renders in full; only the **Sign** form is withheld (`status === 'sent'`). The signed PDF endpoint exists (`main.go:226`) but is not linked from this page (HS-G3).

### Stage 7 — Postpartum support continues anyway

**Thinking**: "Maya is still coming. That's the only part that's right." **Pain points**: the thing that works is the thing the model records least. A bereavement Visit is a row with a Staff name and a creation timestamp — no type (**PR-G6**), no date (**MO-G1**), no notes (**MO-G2**) — and the Client never sees Visits at all. The support is real; the record of it is empty. The thread's form holds three decisions: Message, Attachment and **Send**. `GLOSSARY.md`'s Message entry lets a Message carry an image or PDF, and an optional field is still a field to fill ([#2197](https://github.com/markgoho/doula-cloud/issues/2197)). The portal thread has no opener and no **Cancel**, so 3 is its floor, the number Hannah Sorensen's stage 7 holds it to ([NH-G11](https://github.com/markgoho/doula-cloud/issues/2216)).

**Budget**:

* **Screens**: 1 (Hick's Law, Flow)
* **Decisions**: 3 (Hick's Law, Miller's Law)
* **Time**: 400 ms, 100 ms (Doherty Threshold)
* **Confirmation**: yes (Peak-End Rule)
* **320px**: yes (ADR-0024)

- **7.1** — Maya logs Visits after the loss. They are indistinguishable from the eleven prenatal ones.
- **7.2** — The message thread continues, unchanged and unchangeable — immutable by design (`GLOSSARY.md`, ADR-0002), which is correct, and with no way for either of them to mark that the thread's subject has changed.

### Stage 8 — The record closes without erasing her

**Thinking**: she stops opening the portal. **Pain points**: Maya's **Mark care complete** closes the care with a true reason, since the loss is the outcome, not the ending (ADR-0015; NH-G1 and **MO-G4** closed). **Your care** then leads with **Care ended** (NH-G12). A Visit still booked stays named under it, because completing care ends no Visit (ADR-0015). Walked 2026-11-01, she read the two lines together and asked "Which is it?" The record stays whole and she can still reach it.

**Budget**:

* **Screens**: 1 (Hick's Law, Flow)
* **Confirmation**: yes (Peak-End Rule)
* **320px**: yes (ADR-0024)

- **8.1** — No step. There is nothing to click.

## Gaps found

| ID | Stage | Layer | Gap | Issue |
| --- | --- | --- | --- | --- |
| NH-G1 | 2, 8 | Both | `engagement_status` has no value that is true after a loss. ADR-0005 binds one fixed Client label per status for every Client: `active` → Ongoing and `completed` → Care ended are both lies here, and no conditional label is permitted — so by the register's own rule the **status set is missing a value**. Distinct from **MO-G4**, which is the missing transition; this is the missing value. Both must be closed for her journey to work. | [#293](https://github.com/markgoho/doula-cloud/issues/293) |
| NH-G2 | 5 | Both | A Birth Plan cannot be retired. The portal link is unconditional and the Instance can only be overwritten by Staff — there is no archive, hide, or client-side dismiss, and deletion is correctly ruled out. | [#294](https://github.com/markgoho/doula-cloud/issues/294) |
| NH-G3 | 2 | Both | An Engagement records no **outcome**. `engagements` carries status and nothing else, so even with NH-G1 closed, what happened has nowhere to live except a message. | [#295](https://github.com/markgoho/doula-cloud/issues/295) |
| NH-G4 | 4 | Experience | The portal home `<h1>` is an unconditional "Welcome to {practiceName}" — a first-visit greeting shown on every visit for the life of the Engagement. Not a register word, so **not** covered by [#212](https://github.com/markgoho/doula-cloud/issues/212); it must be worked with it. | [#296](https://github.com/markgoho/doula-cloud/issues/296) |
| NH-G5 | 6 | Both | A voided Contract reaches the Client as the word `voided` and a bare terminal notice. The Client portal reuses the Staff `ContractStatus` component; nobody chose those words for a Client, let alone this one. | [#212](https://github.com/markgoho/doula-cloud/issues/212) |
| NH-G6 | 6 | Interaction | The portal has no Invoice, balance, or payment surface. "What do I still owe?" cannot be answered on screen by any Client, and after a loss it is the question that cannot be asked out loud. | [#297](https://github.com/markgoho/doula-cloud/issues/297) |
| NH-G7 | 3, 7 | Experience | The message thread is the only channel and has no controls: no way for her to pause push, and no way for Maya to signal that the thread's subject has changed. Push unregistration happens only at sign-out. | [#298](https://github.com/markgoho/doula-cloud/issues/298) |
| NH-G8 | 6 | Interaction | A voided Contract's signed PDF is unreachable, not merely unlinked. `serveSignedPDF` (`api/internal/contracts/signed_pdf.go:66-69`) queries `WHERE engagement_id = $1 AND status = $2::contract_status` bound to `statusSigned`, so once a Contract leaves `signed` — voided included — the query returns no row even though `signed_pdf_object_path` still points at a PDF that still exists in the store. Found walking 6.2-a ([#239](https://github.com/markgoho/doula-cloud/issues/239)): a direct `fetch()` of the routed URL 404s. Distinct root from **HS-G3**, which is the missing link on a Contract that is still `signed` — closing HS-G3 alone would not give Nadia her copy back. The same function backs the Staff-side route (`main.go:208`), so a Practice also loses its own copy of a voided Contract's PDF; that half is a fact for whichever map takes up voiding on the Staff side, not asserted as a finding of this one. | [#299](https://github.com/markgoho/doula-cloud/issues/299) |
| NH-G9 | 6 | Interaction | **Closed. Walked 2026-11-01 ([#2264](https://github.com/markgoho/doula-cloud/issues/2264)) on a Contract signed that day: the portal's and the Practice's downloads are the same file, and each reads "Signed electronically by: Nadia Haddad", "Signed on: Nov 1, 2026, 12:23pm EST" and the consent line, yes.** Below the prose, the signed PDF now reads "Signed electronically by: {the name she typed}", "Signed on: {day}, {time} {zone}" (the stored signed-at, in the Practice's zone) and "Confirmed: I have read this contract and I am signing it electronically". A PDF stored before the change keeps what it was stored with (#71: rendered once, never again). The signed Contract PDF carries no signature. Its text is the filled prose and nothing else: no typed name, no attestation, no date, nothing below "By signing below". `renderContractPDF` is passed only `fillProse(prose, values)`. Found walking 6.2-a on the second run ([#2173](https://github.com/markgoho/doula-cloud/issues/2173)): the copy of "what I signed" she keeps after the Contract is voided cannot show she signed it. | [#2214](https://github.com/markgoho/doula-cloud/issues/2214) |
| NH-G10 | 1 | Interaction | **Closed by a budget change, walked 2026-11-01 ([#2264](https://github.com/markgoho/doula-cloud/issues/2264)). Nadia's stage 1 read 4 at 390x844, and Camille Boyd's stage 5 read 3 at 390x844 (`/portal/login`, the sign-in link page, the root list), both yes.** `**Screens**: 2 (Hick's Law, Flow)` — measured 4 on the second run: `/portal/login`, the sign-in link page, **Your care**, **Messages**. The link page is there so a mail scanner cannot sign her in, and the thread moved to its own page with the hub (#2007); the budget predates both. Stage 1's Screens budget is now **4**, because recorded decisions chose both added screens: the link spent behind **Continue** ([ADR-0026](../adr/0026-two-populations-two-sign-in-methods-and-one-token-table.md)) and the thread on its own page behind the hub's Messages card ([#2007](https://github.com/markgoho/doula-cloud/issues/2007)). No build reaches 2 without undoing one of them. Camille Boyd's stage 5 crosses the same link page, so her Screens budget there is now 3. The reason is in stage 1's Pain points. | [#2215](https://github.com/markgoho/doula-cloud/issues/2215) |
| NH-G11 | 1, 7 | Interaction | **Closed by a budget change, walked 2026-11-01 ([#2264](https://github.com/markgoho/doula-cloud/issues/2264)). Nadia's stage 1 read 5 and stage 7 3 at 390x844, and Camille Boyd's stage 6 read 5 on her birth Engagement's **Your care** at 390x844 and 320x640, all yes.** `**Decisions**: 2 (Hick's Law, Miller's Law)` on both stages — measured 5 on **Your care** (stage 1) and 3 in the thread (stage 7: Message, Attachment, **Send**). The attachment question is the one MO-G16 (#2197) asks of the Practice side. Stage 1's Decisions budget is now **5** and stage 7's **3**, because recorded decisions chose every control counted. On **Your care** that is #2007's four cards and **Everything that has happened** (`GLOSSARY.md`, Activity), each headed group one decision under the hub rule. In the thread it is the Attachment (`GLOSSARY.md`, Message), which #2197 settled counts as a decision. These are the numbers Hannah Sorensen's stages 3 and 7 hold the same screens to. Camille Boyd's stage 6 crosses the same **Your care**, so her Decisions budget there is now 5. The reasons are in stages 1 and 7's Pain points. | [#2216](https://github.com/markgoho/doula-cloud/issues/2216) |
| NH-G12 | 8 | Experience | **Closed, walked 2026-11-01 ([#2264](https://github.com/markgoho/doula-cloud/issues/2264)). Nadia's half: yes at 320x640 and 1280x800. Camille Boyd's 6.2, after a live birth: yes. With a Visit booked, at 390x844, 320x640 and 1440x900, **Care ended** came first, then "Priya Raman is coming to you on Wed Nov 4, 4:00pm."; once the Visit was unscheduled, at 320x640 and 1280x800, **Care ended** stood alone; no due date at any width.** Once care is `completed`, **Your care**'s "What happens next" leads with the register's **Care ended**, above anything else. A Visit the Practice still holds booked stays named under it, because completion ends no Visit (ADR-0015). With nothing booked, **Care ended** stands alone. The due date cannot sit beside it, since a `completed` Engagement always carries a birth outcome (`00094`) and any outcome drops the due date (#2211). `**Confirmation**: yes (Peak-End Rule)` — measured no. Once Maya marks care complete, **Your care** reads as before, "Maya Okonkwo is coming to you on {day}.", and only a row inside the closed history says "Your care ended." The register's **Care ended** label is rendered nowhere on a single Engagement. | [#2217](https://github.com/markgoho/doula-cloud/issues/2217) |

Also hit here, filed on their owning maps: **MO-G4** (Engagement status never changes), **MO-G1**, **MO-G2** and **PR-G6** (Visits are dateless, note-less and typeless, so the bereavement Visit is unrecordable), **MO-G3** (no due date and no Client detail), and [#212](https://github.com/markgoho/doula-cloud/issues/212) (raw `engagement_status` and "Engagement" in portal copy). On the second run, stage 7's `**Confirmation**: yes (Peak-End Rule)` also failed on **HS-G10** ([#2210](https://github.com/markgoho/doula-cloud/issues/2210)), the portal's silent **Send**, filed on Hannah Sorensen's map first; built, and waiting on a walk ([#2264](https://github.com/markgoho/doula-cloud/issues/2264)). Its words name her Practice and say a message is not for anything urgent, and nothing in them assumes a pregnancy.

## Open decisions

Not gaps, and not `journey-gap` issues. Model questions here are out of scope for this effort and are parked on [#224](https://github.com/markgoho/doula-cloud/issues/224).

- **Every future scheduling, reminder, or automated-copy feature inherits this journey.** When a Visit gains a date, when an Invoice gains a reminder, when a due date becomes first-class — each one must state what it does on an Engagement in Nadia's state, and that requirement should be carried in the gap issue that introduces the capability, not discovered afterwards.
- **The Invoice due day, as a first-class due date ([#2836](https://github.com/markgoho/doula-cloud/issues/2836), ADR-0038's amendment of 2026-11-10).** On an Engagement in Nadia's state, an unpaid Invoice her Practice raised before it recorded the outcome shows no due day, and nothing stands in its place: her row reads "Not yet paid" and the amount, as it did before the day existed. A bill the Practice raises after recording the outcome shows its day, because raising it is the Practice saying what is owed. The BFF leaves the day out; the page does not hide it. "Overdue" and "late" never reach her, and no day is counted against her. This adds a fact to read on the Invoices screens and no choice, so no stage's budget moves.
- **An Invoice reminder ([#3299](https://github.com/markgoho/doula-cloud/issues/3299), ADR-0043's amendment of 2026-12-25).** Nothing reminds a Client by itself. An Owner or an Admin can send a reminder about an unpaid Invoice by hand, and that stays possible on an Engagement in Nadia's state: a person who knows what happened decides to, on that day. The email says "This is a reminder that you have an invoice to pay." and names no birth, baby, amount or day, and never says late. A reminder set ahead of time, when that is built, is dropped once any birth outcome is recorded after its Invoice was raised, on postpartum care too after a loss.
- **What the terminal state is called, and who may set it.** NH-G1 says a value is missing; it does not say what the value is, whether it is one value or a status-plus-outcome pair (NH-G3), or whether the Client may ever set it herself. Wants its own decision ticket.
