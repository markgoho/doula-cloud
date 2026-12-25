# Lena Vasquez — from an offered job to a finished, paid one

- **Persona**: [contractor-doula.md](../personas/contractor-doula.md)
- **Goal**: carry one Client for a Practice she does not belong to, see the money on that job, and see nothing else of the Practice
- **Entry point**: an emailed invitation to Rooted Birth Collective, accepted on an account Lena already holds at another agency — after which jobs are offered to her one at a time, and she takes them or refuses them
- **Done looks like**: the Engagement she took is finished, she can point to what she agreed and what she was paid, and she never saw a Client who was not hers

She is the second negative-permission Persona and the tighter one. Priya Raman is refused the money; Lena is refused the Practice.

> **Assign or invite?** [#211](https://github.com/markgoho/doula-cloud/issues/211) left it to this map. It is decided here as **offered — she accepts or declines** — see [Decided here](#decided-here-offered-not-assigned), below the stages. The stages are written to that decision.

> **Walked a third time (2026-11-01, [#2264](https://github.com/markgoho/doula-cloud/issues/2264)): the job reaches its end, paid.** On her phone she joined a second agency on the account she already had and landed there, told as what; the switcher said she was an employee at one and a contractor at the other; the Offer reached her by email and its link survived sign-in; declining asked first and said where the Practice sees it, and accepting named the Client and opened the birth; the Engagement carried her fee and the terms; and once Renata completed the care, the page said her work had ended and **Your offers** kept the fee, the terms and what she was paid, February's by check and March's by bank transfer (**LV-G10** to **LV-G15** are closed, and LV-G3's Fee Payment is walked again). What she could not do: tie the ended February job to Adaeze by name, which [#230](https://github.com/markgoho/doula-cloud/issues/230) and [#2383](https://github.com/markgoho/doula-cloud/issues/2383) chose.

## Moment of truth

**Stage 3 — the offer, before she has said yes.** This is the screen that decides whether DoulaCloud is worth anything to a contractor, and it is the hardest screen in her journey to get right: it must tell her enough to take or refuse the job — who the Client is, when, and for how much — while she is still an outsider with no claim on any of it. Too little and she goes back to the phone and the product is a notification service. Too much and the agency's book is open to someone who has not agreed to anything.

Her second-hardest moment is stage 5, reading back the fee months later; it is the durable-record half of the same need. Both are design findings, not priority signals.

## Words

| Domain term | What Lena says | Note |
| --- | --- | --- |
| Engagement | "a job", "the February birth" | Priya says "my client"; Lena says "a job". The same noun, two relationships to it |
| Offer | "what Renata sent me", "the February one" | New to the model as of this map. She has no special word for it and does not need one — but she does need to tell an offer she has not answered from one she has taken |
| Practice | "the agency", "Renata's" | She belongs to none of them |
| Staff | — she rejects the word | "I'm not staff, I just work with them." `GLOSSARY.md` calls every member Staff, and the roster screen will show her among the employees. The roster and the switcher say "as a contractor" beside it, which is the part she would say herself |
| Employment type | "I'm a contractor", "I'm 1099" | A term she uses about herself daily, and the one the Membership now records |
| Contract | "the terms", "my rate" | The Contract is between the Practice and the Client. Lena reads it as the description of *her* job — a second, unmodeled reading of the same row |
| Visit | "a prenatal", "the birth" | Same three kinds Priya names; the model still has one and it carries no type (MO-G1, MO-G2) |
| Client | "her", "the mom" | As Priya. `GLOSSARY.md` avoids "mom" deliberately |

## Stages

### Stage 1 — Join the agency, on an account she already has

Joining is not taking a job. She becomes a member of Rooted Birth Collective once; jobs are offered to her afterwards, one at a time, in stage 3. Renata phones her first, but nothing said in that call has to reach the product.

**Thinking**: "I already sign in to this thing for the other agency." **Pain points**: none left. `staffauth`'s accept path finds her existing `staff` row by `identity_uid` (`resolveStaff`, `api/internal/staffauth/accept.go`) and gives it a second `practice_memberships` row, with the roles and the employment type Renata's Invitation set, so she is a contractor at Rooted from the moment she joins (LV-G1, LV-G2 and LV-G8, closed). The Invitation reaches her by email ([RA-G1](https://github.com/markgoho/doula-cloud/issues/260), closed), and the screen it ends on names the agency she joined and what she is there (LV-G10, closed).

**Budget**:

* **Screens**: 2 (Hick's Law, Flow)
* **Decisions**: 2 (Hick's Law, Miller's Law)
* **Confirmation**: yes (Peak-End Rule)
* **Cold**: yes (Paradox of the Active User)
* **320px**: yes (ADR-0024)

- **1.1** — Open the invite link at `/accept-invite`.
- **1.2** — Sign in as herself and submit (`POST /api/staff/accept-invite`). Expected: a **200**, holding the same `staffId` her other agency already gave her and Rooted Birth Collective's `practiceId` — the accept path found her existing row rather than colliding with it.
- **1.3** — The new membership carries the roles Renata's invitation set, not the empty roles a pending row used to carry before she ever pressed accept.

### Stage 2 — Sign in and choose the agency

**Thinking**: "Which one is this — Renata's or the other one?" **Pain points**: sign-in asks her nothing: it lands on the Practice she used last, and she moves between the two with the Practice switcher, which says what she is at each, "Doula, as a contractor" or "Doula, as an employee" (LV-G11, closed). She is still the only Persona who uses the switcher as a real decision. On a phone the switcher sits behind **More**, so no screen names the current Practice after she switches; filed as [#3759](https://github.com/markgoho/doula-cloud/issues/3759).

**Budget**:

* **Screens**: 2 (Hick's Law, Flow)
* **Decisions**: 3 (Hick's Law, Miller's Law)
* **Memory**: yes (Working Memory)
* **Time**: 400 ms, 100 ms (Doherty Threshold)
* **320px**: yes (ADR-0024)

- **2.1** — `/login` (`POST /api/session`). It lands on the Practice she used last.
- **2.2** — Choose Rooted Birth Collective from the Practice switcher.
- **2.3** — Land on `/practices/[practiceId]`. Her nav holds Overview, Clients, Schedule, On call, Contracts, Offers and Settings. Credits refuses her by its address, and **Getting paid** shows how Clients pay and no Stripe Connect status. She cannot add a Client or ask for an Engagement at an agency she contracts to (LV-G9, closed).

### Stage 3 — The offer — moment of truth

**Thinking**: "Who is she, when is it, and what does it pay? Do I want it?" **Pain points**: every clause of this stage was a hole when the map was drawn, and it is built now. An **Offer** is a record with six states (`offer_state`: offered, accepted, declined, withdrawn, superseded, expired), so a decline lasts and Renata can tell it from silence (LV-G6, closed). While she decides she reads the Client's first initial and area, the due date, the terms, her fee and the day it expires, and nothing else of the Practice: [ADR-0008](../adr/0008-employment-type-gates-the-practice-attachment-gates-the-engagement.md)'s fifth column, *offered, not accepted* (LV-G7, closed).

The tension is the design problem, and the phone call does not settle it: an Offer must say enough to be taken or refused while she is still an outsider with no claim on any of it, and the Client's name is the line it does not cross. If she had to ring Renata to find out what she is being offered, the Offer screen would be a notification and the decision would never have left the phone.

Once she has a Client at the Practice, she meets an Offer on the Overview, which holds two decisions at once, each headed group one under the hub rule: her Offers, and Recent activity ([#486](https://github.com/markgoho/doula-cloud/issues/486)). [#2228](https://github.com/markgoho/doula-cloud/issues/2228) raised the budget to 3 for the Quick links; the founder dropped them on 2026-10-31 ([#2398](https://github.com/markgoho/doula-cloud/issues/2398)), so it is 2 again.

**Budget**:

* **Screens**: 1 (Hick's Law, Flow)
* **Decisions**: 2 (Hick's Law, Miller's Law)
* **Memory**: yes (Working Memory)
* **Time**: 400 ms, 100 ms (Doherty Threshold)
* **Confirmation**: yes (Peak-End Rule)
* **Cold**: yes (Paradox of the Active User)
* **320px**: yes (ADR-0024)

- **3.1** — Receive the offer of the February Engagement.
- **3.2** — Read enough to decide.
- **3.3** — Accept, which is what attaches her — or decline, which must be recorded, so Renata can see the refusal and offer the work on.

### Stage 4 — Find the one job she took

**Thinking**: "Just the February one." **Pain points**: none left of the ones this stage was drawn for. Her Clients list holds only the Engagements her granted attachments reach, and another Doula's Engagement answers "Page not found" by its address (LV-G5 and [PR-G1](https://github.com/markgoho/doula-cloud/issues/225), closed with ADR-0008). It was a confidentiality failure between two businesses: an outside contractor reading the agency's entire client list.

**Budget**:

* **Screens**: 1 (Hick's Law, Flow)
* **Memory**: yes (Working Memory)
* **Time**: 400 ms, 100 ms (Doherty Threshold)
* **320px**: yes (ADR-0024)

- **4.1** — Open `/practices/[practiceId]/clients`.
- **4.2** — Read the one job she took, and no other Client of the agency.

### Stage 5 — Check the terms and the fee

**Thinking**: "Three prenatals, on call from the 8th, and the number we said." **Pain points**: the two halves are apart. The Contract read gives her the terms and never the price the Client pays (`shapeForReader`), and her own fee and the terms she accepted sit beside it, copied from the Offer onto her attachment ([PR-G2](https://github.com/markgoho/doula-cloud/issues/277), LV-G3 and LV-G14, closed). [ADR-0008](../adr/0008-employment-type-gates-the-practice-attachment-gates-the-engagement.md) narrowed what [ADR-0006](../adr/0006-read-follows-the-role.md) had given her: she reads what *she* is paid, and never what the Practice charges.

**Budget**:

* **Screens**: 1 (Hick's Law, Flow)
* **Memory**: yes (Working Memory)
* **320px**: yes (ADR-0024)

- **5.1** — Open `/practices/[practiceId]/engagements/[engagementId]`.
- **5.2** — Read the Contract section (`GET .../contract`): prose, merge fields, values.
- **5.3** — Read what *she* is owed: "Your fee", and the day she accepted it.

### Stage 6 — Do the work

**Thinking**: "Same as any of my own Clients." **Pain points**: identical to Priya's stages 6–8, and filed there. The Birth Plan is a section partway down a long page with no deep link (PR-G5); a Visit is `(engagement_id, staff_id, created_at)`, so it carries no date, no type and no note (MO-G1, MO-G2, PR-G6). Nothing here is different for a contractor, which is itself worth recording: the care work is the half of her journey the product already treats correctly.

**The Care Plan here**: she reads it before she first meets the Client, since nobody at the agency has told her about this one, and adds a line to it as she learns. See [her persona](../personas/contractor-doula.md#how-she-uses-a-care-plan) for the source of each line.

**Budget**:

* **Screens**: 1 (Hick's Law, Flow)
* **Decisions**: 4 (Hick's Law, Miller's Law)
* **Time**: 400 ms, 100 ms (Doherty Threshold)
* **Confirmation**: yes (Peak-End Rule)
* **320px**: yes (ADR-0024)

- **6.1** — Read the Birth Plan (`GET .../plans/birth`).
- **6.2** — Log Visits (`POST .../visits`).
- **6.3** — Message the Client (`POST .../messages`).

### Stage 7 — Get paid

**Thinking**: "Invoice Renata, and check it against what we said in November." **Pain points**: she still invoices Renata from her own books, since DoulaCloud moves no money to a Doula ([#391](https://github.com/markgoho/doula-cloud/issues/391)). Once Renata pays her, Renata records it on the Engagement (**Doula fees**, **Mark fee paid**), and Lena points to it on **Your offers**: the day she accepted, her fee, and "Paid $450.00 on …, by bank transfer". The Practice's record and hers are one record now (LV-G3, closed by [#2271](https://github.com/markgoho/doula-cloud/issues/2271)). An accepted Offer no longer names the Client, so she tells two jobs apart by the day she accepted and the fee.

**Budget**:

* **Screens**: 1 (Hick's Law, Flow)
* **320px**: yes (ADR-0024)

- **7.1** — She invoices Renata by email, from her own books. When Renata has recorded paying her, she opens **Your offers** and reads what she was paid on the accepted Offer.

### Stage 8 — The job ends

**Thinking**: "That one's done. Next." **Pain points**: the attachment ends with the job. Completing the Engagement sets `ended_at` on every attachment on it, and an Owner or Admin can also take one Doula off sooner; either way her reach on that Client stops the same moment and the Visits she worked keep her name (LV-G4, closed). The address then says "Your work has ended", and **Your offers** keeps her fee, the terms and what she was paid (LV-G15, closed).

**Budget**:

* **Screens**: 1 (Hick's Law, Flow)
* **Confirmation**: yes (Peak-End Rule)
* **320px**: yes (ADR-0024)

- **8.1** — Renata records the outcome and presses **Mark care complete**. Lena opens the job once more and reads that it has ended, and when.

## Decided here: offered, not assigned

**Not a stage.** [#211](https://github.com/markgoho/doula-cloud/issues/211) settled that a contractor Doula reads *the Engagements she is attached to* and deliberately left open how she becomes attached: an Owner **assigns** her, taking effect at once, or the Practice **offers** her the job and she accepts or declines. Either way the read set once she is attached is the same. The difference is whether *offered* is a state the model holds.

**Decided: the Practice offers, and Lena accepts or declines. Her acceptance is what attaches her.**

The reason is what she is. She is outside the business, and a person outside the business is not someone work happens to — the difference between a contractor and an employee is precisely that she may refuse. A record that shows her carrying a job she never agreed to is not a record of a contract; it is the agency writing down its own version of an agreement it has not yet got. Assignment would have modeled her as a smaller Priya Raman, and she is not one.

Assignment was the cheaper option and it was argued for: the negotiation happens on the phone, so attachment would only record a yes already given; the product already has exactly one assignment concept (a Visit's `staff_id`) with no handshake; and declining stays real either way, because she can always say no before anything is recorded. It loses because it makes the phone call load-bearing. A product that can only record agreements reached elsewhere cannot be the place two businesses agree.

**What it obliges — the price, and it is not small.** All three are built, under [ADR-0008](../adr/0008-employment-type-gates-the-practice-attachment-gates-the-engagement.md) ([#225](https://github.com/markgoho/doula-cloud/issues/225)); the list is what the decision asked for.

1. **An Offer is a new concept in the model** (LV-G6), with its own terminal states: accepted, declined, and probably withdrawn. Declined has to be durable, or Renata cannot tell "she said no" from "she has not looked yet". Settled in [#229](https://github.com/markgoho/doula-cloud/issues/229) as six states — the two guessed at here plus `withdrawn`, `superseded` (another Doula was faster) and `expired`.
2. **A fifth read state.** ADR-0006's table describes what each role reads about a Practice's Engagements. It now needs a column for a Doula who has been *offered* an Engagement and has not accepted: enough to decide on, no more (LV-G7). That column is the hardest part of this decision and the reason it is the moment of truth.
3. **Detachment is still separate.** Acceptance is not its own undo — a job that ends in June must stop granting reads, and nothing expresses that (LV-G4). Offering solves how attachment begins; it says nothing about how it ends.

**Not reopened by**: an Owner wanting to skip the handshake for her own employees. Employed Doulas read every Engagement at the Practice already ([ADR-0006](../adr/0006-read-follows-the-role.md)), so nothing here becomes a step everyone must take.

**Amended by [#229](https://github.com/markgoho/doula-cloud/issues/229)**: offering is no longer the contractor's route *only*. An employee may be offered work too, and the sentence above is why it costs her nothing — the Offer grants her no reach she lacks, it settles the **claim** that she is on this birth. Offering stays **mandatory** for a contractor and **optional** for an employee, who may still simply be assigned.

## Gaps found

| ID | Stage | Layer | Gap | Issue |
| --- | --- | --- | --- | --- |
| LV-G1 | 1 | Both | **Closed 2026-08-25, [#225](https://github.com/markgoho/doula-cloud/issues/225).** `practice_memberships.employment_type` is `employee` or `contractor` (`00030_employment_attachment_offer.sql`). The invite form asks it, the Invitation carries it, and accept copies it onto the Membership; ADR-0008 hangs both halves of her read rule on it. The roster and the Practice switcher say it. Was: A membership carries no **employment type**. `practice_memberships` is `(practice_id, staff_id, roles, created_at)` (`00002_practice_staff_tenancy.sql:29`), and nothing anywhere distinguishes an employed Doula from a contracted one, so neither half of the contractor read rule in [ADR-0006](../adr/0006-read-follows-the-role.md) — the money she may see, the Practice she may not — is expressible. Distinct root from RA-G8: putting roles on the invitation does not add an attribute that is not a role. On the experience layer it is why she appears on the Staff roster among employees, under a word she does not use about herself. | [#225](https://github.com/markgoho/doula-cloud/issues/225) |
| LV-G2 | 1 | Interaction | **Closed 2026-08-25, [#225](https://github.com/markgoho/doula-cloud/issues/225).** `staffauth`'s accept path (`resolveStaff`, `accept.go:306`) reads the caller's existing `staff` row by `identity_uid` before deciding whether to insert one, and inserts a `practice_memberships` row on the found row for a second Practice — `staff.identity_uid` stays `UNIQUE` (`00002_practice_staff_tenancy.sql:21`), but as the one-row-per-identity mechanism `00002`'s own comment (lines 16–18) always described, not as the blocker. Nothing of the original finding survives: a person invited to a second Practice on an account she already holds joins it. | [#225](https://github.com/markgoho/doula-cloud/issues/225) |
| LV-G3 | 5, 7 | Both | **Closed 2026-10-31, [#2271](https://github.com/markgoho/doula-cloud/issues/2271).** The paid half is a **Fee Payment** (GLOSSARY.md): a record, never a payment. An Owner or Admin presses **Mark fee paid** in the Engagement's **Doula fees** section, for an ended Attachment too, and records the method, the day and a note against her whole accepted fee (`attachment_fee_payments`, `00136`); a mistake is removed by a reversal beside it. Lena reads "Paid" and "$450.00 on …, by bank transfer" on **Your offers**, which she keeps after the job ends. The story before: nothing records what a Practice owes a doula. `invoices` is `(practice_id, contract_id, amount_cents, …)` (`00024_invoices.sql:16`) — the Practice billing the Client. A contractor's own rate is not on the Contract, which prices the Client's care, and there is no other place for it, so half of her "done looks like" cannot be reached and the two sides keep separate books. **The owed half is answered (second walk, [#2177](https://github.com/markgoho/doula-cloud/issues/2177)):** the fee she accepted is on the Offer, the attachment and her Engagement ("Your fee $450.00, the fee you accepted on …"). **The paid half is open:** [#225](https://github.com/markgoho/doula-cloud/issues/225) closed without it, [#391](https://github.com/markgoho/doula-cloud/issues/391) ruled the payout out, and whether DoulaCloud records one is [#2271](https://github.com/markgoho/doula-cloud/issues/2271). | [#2271](https://github.com/markgoho/doula-cloud/issues/2271) |
| LV-G4 | 8 | Interaction | **Closed 2026-08-25, [#225](https://github.com/markgoho/doula-cloud/issues/225).** `engagement_attachments.ended_at` ends an attachment and keeps its row. Completing or canceling the Engagement ends every one on it, an Owner or Admin can take one Doula off, and only an attachment with no `ended_at` reaches, so her read stops with the job and the Visits she worked keep her name. Was: An attachment cannot end. Nothing expresses a Doula ceasing to be attached to an Engagement, so a contractor's read never lapses when the job does — and the only available lever, removing her membership, erases her from the Visits she worked. The mirror of RA-G4, not a restatement: RA-G4 is that attachment cannot be **made**. Both are settled together or neither is. | [#225](https://github.com/markgoho/doula-cloud/issues/225) |
| LV-G5 | 4 | Experience | **Closed 2026-08-25, [#225](https://github.com/markgoho/doula-cloud/issues/225).** A contractor reads only the Engagements she holds a granted, unended attachment on: her list, another Client's address and the API all hold to it (test plan 4.2, 5.2-a). Was: An outside contractor reads the agency's entire client list. Same root as PR-G1 on the interaction layer, but a different finding: for Priya it is a scope failure inside one team; for Lena it is one business reading another's book. It is the reason "restricted visibility" cannot stay a v1 deferral — it is filed here as the experience-layer consequence, and fixing PR-G1 fixes it. | [#225](https://github.com/markgoho/doula-cloud/issues/225) |
| LV-G6 | 3 | Interaction | **Closed 2026-08-25, [#225](https://github.com/markgoho/doula-cloud/issues/225).** `engagement_offers` holds each Offer in one of six states (`offered`, `accepted`, `declined`, `withdrawn`, `superseded`, `expired`), addressed to a Doula at the Practice or to an Invitation. Accepting opens her attachment in the same transaction, and a decline stays on the Engagement where Renata reads it. Was: An Engagement cannot be **offered**. This map decides that a contractor is attached by accepting an offer, and the model holds no such thing: no Offer, no acceptance, and no durable record of a decline — so Renata cannot tell a refusal from silence, and cannot offer the work on. Distinct root from RA-G4, which is that attachment cannot be recorded at all: an Offer is the transition RA-G4's attachment would be the result of, and building one without the other is impossible in either order. | [#225](https://github.com/markgoho/doula-cloud/issues/225) |
| LV-G7 | 3 | Both | **Closed 2026-08-25, [#225](https://github.com/markgoho/doula-cloud/issues/225).** ADR-0008's read table has the fifth column, *Doula, offered, not accepted*, and ADR-0006 points to it. She reads the Client's first initial and area, the due date, the terms, her fee and the expiry (`api/internal/offer/preaccount.go`), and never the Client's name. Was: There is no read rule for a Doula who has been offered an Engagement and has not accepted. [ADR-0006](../adr/0006-read-follows-the-role.md)'s table has four columns — Owner, Admin, employee Doula, contractor Doula — and this map adds a fifth state to the model that none of them describes. The rule must let her decide (Client, dates, on-call terms, fee) without opening the Practice to someone who has agreed to nothing, and it is what makes the offer screen a decision rather than a notification. Amends ADR-0006; distinct from LV-G6, which is the concept, not the permission. | [#225](https://github.com/markgoho/doula-cloud/issues/225) |
| LV-G8 | 1 | Interaction | **Closed 2026-08-25, [#291](https://github.com/markgoho/doula-cloud/issues/291).** `InviteHandler` inserts a `practice_invitations` row and no `staff` row or membership (`invite.go:54`) — no person exists until she proves control of the invited address by accepting — so a failed acceptance has nothing to leave behind. A membership can also now be removed outright, through `DELETE /api/practices/{practiceId}/staff/{staffId}/membership`, which the roster's **Remove from practice** control reaches, and the roster itself separates a pending invitation from a member who holds no roles. Found on the walk ([#238](https://github.com/markgoho/doula-cloud/issues/238)). | [#291](https://github.com/markgoho/doula-cloud/issues/291) |
| LV-G9 | 2, 4 | Interaction | **Closed 2026-09-20, [#1236](https://github.com/markgoho/doula-cloud/issues/1236).** Saving a Client spends no Credit at all: `client.CreateHandler`'s own test asserts zero `credit_ledger` rows and zero `engagements` rows after a save, and a Credit locks only when an Engagement Request is approved (ADR-0017), an act `engagementrequest.ApproveHandler` restricts to an Owner or Admin (`staffauth.RequireOwnerOrAdmin`). Nor can a contractor Doula reach either act at all: `CreateHandler` refuses her with *"You contract for this Practice, so you cannot add a Client here. Work reaches you as an Offer."*, and `engagementrequest.RequestHandler` refuses her with *"You contract for this Practice, so you cannot request an Engagement here. Work reaches you as an Offer."* — each backed independently by an RLS policy (`clients_insert`, `00042_client_intake_schema.sql`; `engagement_requests_insert`, `00047_engagement_request_endpoints.sql`). Nothing of the original finding survives: not the spend at Add Client, and not an outsider reaching it. | [#292](https://github.com/markgoho/doula-cloud/issues/292) |
| LV-G10 | 1 | Both | **Closed. Walked 2026-11-01 ([#2264](https://github.com/markgoho/doula-cloud/issues/2264)) at 390x844, on a fresh invitation from a second Practice, Ridgeline Doulas, accepted on the account she holds at Rooted: "Join Ridgeline Doulas" asked only Password, **Accept invite** landed on Ridgeline's Overview with "You've joined Ridgeline Doulas. You're a Doula, as a contractor. Your other Practices are unchanged. You still work from New York." focused, and her next sign-in from `/login` landed on Ridgeline; yes. The accept screen was not read at 320x640, since the invitation was spent; its 320px step stays `automated (route-continuum.svelte.spec.ts)`.** The accept screen lands on the Practice the Invitation was for, from the accept response's `practiceId`, with "You've joined *Practice*. You're a Doula, as a contractor. Your other Practices are unchanged." focused once on its Overview ([#2466](https://github.com/markgoho/doula-cloud/pull/2466)). That Overview's first read stamps it as her last-used Practice (`staffauth.Middleware`'s `stampActivity`), so her next sign-in goes there; `app/e2e/accept-second-practice.e2e.ts` drives both ([#2265](https://github.com/markgoho/doula-cloud/issues/2265)). Was: accepting a second Practice's invitation on an account she already holds answers `200` with the new Practice's id. Then `land()` (`accept-invite/+page.svelte`) ignores that id and calls `decideLanding`, which goes to her last-used Practice. So she lands on the *other* agency's Overview, and nothing says she joined anything. **Confirmation**: yes (Peak-End Rule) — measured no. Found on the second walk ([#2177](https://github.com/markgoho/doula-cloud/issues/2177)). | [#2265](https://github.com/markgoho/doula-cloud/issues/2265) |
| LV-G11 | 2 | Experience | **Closed. Walked 2026-11-01 ([#2264](https://github.com/markgoho/doula-cloud/issues/2264)) with Ridgeline's Membership changed to Employee and Rooted's left Contractor: the switcher read "Ridgeline Doulas, Doula, as an employee" and "Rooted Birth Collective, Doula, as a contractor" at 390x844, and the same at 1440x900 and 320x640, with no sideways scroll; yes.** The switcher and the Practice picker now say what she is at each Practice, the roles and then the employment type: "Doula, as a contractor" under an agency she contracts to, "Doula, as an employee" under one she works at. The words are the roster's and the invite form's Employee and Contractor, set apart with "as" because a bare comma read as a second role to the three personas asked ([#2266](https://github.com/markgoho/doula-cloud/issues/2266)). Was: the header's Practice switcher shows her role at each Practice ("Doula") and never her employment type, though the Membership records it and the roster shows it. Doula is the word she would see under an agency she works at and under one she contracts to, alike. Found on the second walk ([#2177](https://github.com/markgoho/doula-cloud/issues/2177)). | [#2266](https://github.com/markgoho/doula-cloud/issues/2266) |
| LV-G12 | 3 | Interaction | **Closed. Walked 2026-11-01 ([#2264](https://github.com/markgoho/doula-cloud/issues/2264)) at 390x844: Renata's Offer on Adaeze Nwosu's Engagement, to **Someone already at this Practice**, reached the catcher as "You've been offered work on DoulaCloud", naming no Practice and no Client, with "Answer by November 8, 2026, 3:59pm EST"; its link, opened in a fresh context that had never signed in, went to `/login?returnTo=` and then to Rooted's **Your offers** with the Offer on it; yes. Two Offers from the same Practice arrive under the same subject, by ADR-0009's content-free rule.** An Offer to someone already at the Practice now queues a Platform Notification in the same transaction (`staff_notice_outbox`, one table for every notice to one Staff member about another person's act), nudged as the email path is. It reads "You've been offered work on DoulaCloud", names neither the Practice nor the Client, links to `/practices/<the sending Practice>/offers`, and says "Answer by (the expiry, in the Practice's zone, zone named)". An Offer answered, withdrawn or lapsed before the send, or a recipient no longer at the Practice, mails nobody. A decline or an expiry mails nobody either; GLOSSARY.md's Offer entry records why. Measured on the fix's own stack on 2026-11-01: the seeded open Offer to Fern Okada arrived in the catcher, and its link, opened signed out, went to sign-in and then to Rooted's **Your offers** with the Offer on it. Was: an Offer to someone already at the Practice sends no mail and no other notice: `offer.CreateHandler` queues the outbox only on the email path. She learns of it only by signing in to that Practice, and an Offer expires. Found on the second walk ([#2177](https://github.com/markgoho/doula-cloud/issues/2177)). | [#2267](https://github.com/markgoho/doula-cloud/issues/2267) |
| LV-G13 | 3 | Experience | **Closed. Since [#3749](https://github.com/markgoho/doula-cloud/issues/3749) the statuses read "Offer accepted, (Client)'s birth" and "Offer declined, visible to (Practice)" (the brief's Voice rule 10), and the Overview says them under its title, where the re-read that removes the Offer's panel leaves them. Walked 2026-11-01 ([#2264](https://github.com/markgoho/doula-cloud/issues/2264)). At 390x844 the walker declined on **Your offers** ("Decline this offer?", **Keep the offer** focused, **Decline offer**, then "You declined. Rooted Birth Collective can see that on the Client's page." focused) and accepted a re-offer on the Overview ("You accepted. You're on Adaeze Nwosu's birth." focused, with "Open Adaeze Nwosu's birth" opening the Engagement). The orchestrator then declined on the Overview at 1440x900 and accepted on **Your offers** at 320x640, on Bea Lindqvist's Engagement: the same dialog and statuses, each focused, nothing wider than the screen; yes.** Both answers, on **Your offers** and on the Overview's "Offers awaiting your answer", now end in a status that is announced and focused, because the card it answered is gone. **Accept** reads "You accepted. You're on (Client's full name)'s birth." ("postpartum care" for a postpartum Engagement), with a link "Open (Client)'s birth" to the Engagement. The accept response carries the Engagement, its kind and the Client's name, which her new Attachment lets her read. **Decline** first asks "Decline this offer?" with "You can't undo this. (Practice) can send you a new offer later.", **Keep the offer** and **Decline offer**. This is the house's hard confirm (`ConfirmDialog`; block-over-warn in `docs/design/govuk-alignment.md`'s modal Dialog paragraph), not an undo, because a decline is final for that Offer. Then: "You declined. (Practice) can see that on the Client's page." A decline mails nobody (GLOSSARY.md's Offer entry), so the line says where the Practice sees it. Wording from three persona consults on #2268. Measured on the fix's own stack at 320px on 2026-11-01: Fern Okada declined on the Overview and accepted a re-offer on **Your offers**. Both statuses took focus, the link opened Reese Calloway's Engagement, and nothing was wider than 320px. Was: neither answer to an Offer confirmed what it did. **Decline** removes the card with no message and no word that the Practice was told, and with no check first, though declining is final. **Accept** turns the card into "Accepted" with no Client, no Engagement and no link. **Confirmation**: yes (Peak-End Rule) — measured no. Found on the second walk ([#2177](https://github.com/markgoho/doula-cloud/issues/2177)). | [#2268](https://github.com/markgoho/doula-cloud/issues/2268) |
| LV-G14 | 5 | Experience | **Closed. Walked 2026-11-01 ([#2264](https://github.com/markgoho/doula-cloud/issues/2264)) at 390x844, and read at 1440x900 and 320x640: Adaeze Nwosu's Contract section read "Your fee $650.00, the fee you accepted on Nov 1, 2026" and "Terms Primary doula for the birth: three prenatal visits, on call from 38 weeks, one postpartum visit.", and **Your offers** linked each accepted Offer she still reached, "Open the birth due Feb 2027" and "Open the birth due Mar 2027"; yes.** The Engagement's Contract section now reads "Terms" with the terms she accepted under "Your fee", from the Attachment's own copy of the Offer's terms (`fee_terms`), so only she reads it. An accepted Offer on **Your offers** links to its Engagement, "Open the birth due Feb 2027", while she still reaches it; an employee keeps the link, a contractor loses it when her Attachment ends. The Practice-side Offers list is unchanged. Labels from three persona consults on #2269. Was: her Engagement shows the fee she accepted and not the terms. **Your offers** shows the terms, without the Client or a link. **Memory**: yes (Working Memory) — measured no. Found on the second walk ([#2177](https://github.com/markgoho/doula-cloud/issues/2177)). | [#2269](https://github.com/markgoho/doula-cloud/issues/2269) |
| LV-G15 | 8 | Experience | **Closed. Walked 2026-11-01 ([#2264](https://github.com/markgoho/doula-cloud/issues/2264)). Renata recorded a live birth on Adaeze Nwosu's Engagement and pressed **Mark care complete**: On call read "Care has ended." with no Doula. Lena's page, left open at 390x844 and reloaded, read "Your work has ended", "Your work on the birth due Feb 2027 ended on Nov 1, 2026." and "Your fee, the terms and what you were paid stay on Your offers." with a **Your offers** link, and the read answered `410 ATTACHMENT_ENDED` with that sentence alone. **Your offers** read "Ended Nov 1, 2026" with no link, her Clients list held Reese Bishop only. The ended page read the same at 1440x900 and 320x640, and **Your offers** at 320x640, with no sideways scroll; yes.** The Engagement's read now answers a contractor whose own Attachment on it ended with `410 ATTACHMENT_ENDED` and one sentence, and the page reads "Your work has ended", "Your work on the birth due Feb 2027 ended on Oct 31, 2026." and "Your fee, the terms and what you were paid stay on Your offers.", with a **Your offers** link. Nothing else about the Engagement is in the answer, and a contractor never on it still gets `404`. **Your offers** reads "Ended" with the day beside the accepted Offer. Completing re-reads On call, which then reads "Care has ended." with no Doula listed. What she keeps is recorded in GLOSSARY.md's Attachment entry: her Offer, never her Visits, Birth Plan answers or Messages (ADR-0008's open axis). Was: when the Engagement completes, her attachment ends, as LV-G4's fix intends. But what she meets is "Page not found" on the address she had, and nothing anywhere says the job ended or when. The completed Engagement's On call section still lists her. **Confirmation**: yes (Peak-End Rule) — measured no. Found on the second walk ([#2177](https://github.com/markgoho/doula-cloud/issues/2177)). | [#2270](https://github.com/markgoho/doula-cloud/issues/2270) |

Also hit here, filed on their owning maps: **RA-G1** (no invite email; closed), **RA-G4** (no Doula on an Engagement, which was the whole of her read scope; closed with ADR-0008), **RA-G8** (an invitation carried no roles; closed 2026-08-25, `InviteRequest` carries both the roles and the employment type), **PR-G1** (the Client list was Practice-wide; closed with ADR-0008), **PR-G2** (the Contract read cannot separate scope from money — Lena is its other half), **PR-G5** (no phone-first path to the Birth Plan), **PR-G6**, **MO-G1** and **MO-G2** (dateless, type-less, note-less Visits), **DW-G4** (Billing readable by any Staff member), **TB-G3** (what a Credit buys is unsettled), **DW-G14** (a plan's answers read only through its editor or the print page; built, waiting on a walk, [#2264](https://github.com/markgoho/doula-cloud/issues/2264)). The walk added four more: **RA-G9** (Payments is outside the owner gate), **RA-G10** (a Visit cannot name anyone), **PR-G8** (a Doula-only member prices and sends a Contract) and **PR-G9** (the Engagement page renders no links) — each confirmed from outside the business, which is a sharper reading of the same defect but not a second one.
