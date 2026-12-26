# Twelve columns, a Practice-defined layer, and an Engagement that is asked for

> **Amended 2026-12-24 on [#4499](https://github.com/markgoho/doula-cloud/issues/4499): no pilot ran in 2026, and the Beta that starts in January 2027 takes its place ([ADR-0067](0067-credits-arrive-with-each-doula-who-takes-an-engagement-and-beta-has-no-end-date.md)).** A Practice-defined field on an Engagement is revisited when a Practice in Beta asks for one.

## Current rule

_A summary of the decision as amended, added on [#1680](https://github.com/markgoho/doula-cloud/issues/1680) for lookup. It decides nothing; where it and the text below differ, the text below governs._

- **The record.** A Client is one Practice's record of a person: a structural core of twelve columns the product reads, and a Practice-defined layer it stores and never interprets. A Practice-defined field never restates a structural fact. Values are read live, not snapshotted, which departs from ADR-0001.
- **Reads.** The whole record follows ADR-0008's Engagement row: Owner, Admin and employee Doula read every Client; the confined contractor reads her attached Clients. The portal shows the Client none of her own record in v1.
- **Writes.** An Owner, an Admin or an employee Doula creates a Client; edit follows read; a contractor originates nothing. An Owner or an Admin starts an Engagement directly; an employee Doula requests one; an Owner or an Admin approves.
- **Finding her.** *Add a Client* opens the add form directly; the match check at the save is the guard against a second record, and a match asks "Is this the same person?". The add form asks the name, an email address and a phone number, only the given name required, and refuses an email address or phone number it cannot read. A Client is found on the Clients list's own search. The search page stays only for "the same person as another record". The save continues to the Start work form; her other details are a journey of question pages from her record (2026-12-16).
- **Edits.** Every edit is one `client_events` row with a diff and a named actor. Two gates share one collision predicate: a name change that equals another Client's full name is blocked (with one override); any other hit asks whether this is her. Saying yes merges the two records ([ADR-0040](0040-a-client-record-merges-and-the-engagement-moves-with-her.md)); the absorbed row becomes a tombstone with `merged_into`. No delete and no deactivate.
- **Notes.** A Client record holds Staff-only dated notes, read by whoever reads the record; anyone who reads may add one, only the author changes it, and the author, an Owner or an Admin removes it (2026-12-11).
- **The Engagement Request** is its own entity. Approval creates the Engagement and locks the Credit; a pending Request reserves no Credit, never expires, and may be withdrawn by its requester. The Request names the kind, the due date, and the Doula (one Doula the Practice can attach without an Offer, or *No Doula yet*). The approver approves or refuses all of it and amends nothing; approval writes the named Doula's granted attachment.

## Amendments

- [#727](https://github.com/markgoho/doula-cloud/issues/727): [two gates on the edit path, and an unattached record can be absorbed](#amendment-two-gates-on-the-edit-path-and-an-unattached-record-can-be-absorbed).
- [#813](https://github.com/markgoho/doula-cloud/issues/813): [superseded in part by ADR-0040](#superseded-in-part-by-adr-0040-a-client-record-merges-and-the-engagement-moves-with-her); two attached records merge too.
- [#1515](https://github.com/markgoho/doula-cloud/issues/1515): [the Request names the Doula, or says there is none yet](#amendment-the-request-names-the-doula-or-says-there-is-none-yet).
- [#1516](https://github.com/markgoho/doula-cloud/issues/1516): [a Practice with no Client has no search, and a new Client is the name, then the work](#amendment-a-practice-with-no-client-has-no-search-and-a-new-client-is-the-name-then-the-work).
- [#2754](https://github.com/markgoho/doula-cloud/issues/2754): [Staff-only notes on a Client](#amendment-staff-only-notes-on-a-client).
- [#3231](https://github.com/markgoho/doula-cloud/issues/3231), 2026-12-12: an employed Doula reads every Client's notes, on her care or not. In [Staff-only notes on a Client](#amendment-staff-only-notes-on-a-client).
- [#3597](https://github.com/markgoho/doula-cloud/issues/3597) and [#3618](https://github.com/markgoho/doula-cloud/issues/3618), 2026-12-16: [Add a Client opens the add form, and the check at the save is the guard](#amendment-add-a-client-opens-the-add-form-and-the-check-at-the-save-is-the-guard). Supersedes "Search is the first screen of intake, and the only door to it" and the first paragraph of the #1516 amendment.
- [ADR-0090](0090-one-birth-is-one-engagement-and-later-care-for-it-is-added-to-the-contract.md), 2026-12-25: care asked for a birth that already has care is refused, and leads to that care. It replaces "A second live Engagement warns, never refuses" for the same birth; for a different one, that stands.

A Client had a name and an email. This document gives her a record, gives a Practice a way to add the facts we did not think of, gives a returning Client a way to be found rather than retyped, and splits the one act that created her from the act that starts paid work.

It was chartered on the wayfinder map [Client intake: a real client record, and reusing an existing Client for a new Engagement](https://github.com/markgoho/doula-cloud/issues/332), and collects six closed decisions — [#369](https://github.com/markgoho/doula-cloud/issues/369), [#370](https://github.com/markgoho/doula-cloud/issues/370), [#371](https://github.com/markgoho/doula-cloud/issues/371), [#373](https://github.com/markgoho/doula-cloud/issues/373), [#374](https://github.com/markgoho/doula-cloud/issues/374), [#393](https://github.com/markgoho/doula-cloud/issues/393) — into one buildable model. Nothing in the model sections is decided here; each is traceable to its ticket. Where a later ticket reversed an earlier one, this document says so rather than presenting the result as if it arrived in one pass.

It **departs from [ADR-0001](0001-practice-defined-plan-templates.md)** on one point, deliberately, and the departure is stated in full below: a Plan Instance snapshots the field definitions it was created against; a Client's Practice-defined values are read **live**. The two patterns sit next to each other and look alike, so the difference is not left to be inferred.

It **completes [ADR-0015](0015-three-facts-on-an-engagement-the-person-lives-in-the-login.md)'s handoff** on intake — `clients.practice_id`, lookup-before-insert, and the name rule — and preserves that document's sentence *a Credit locks when an Engagement is created* by making creation the approval rather than by amending the sentence.

Read rules throughout are stated against [ADR-0008](0008-employment-type-gates-the-practice-attachment-gates-the-engagement.md), never ADR-0006, which is superseded in full.

## The model, in one pass

A **Client** is one Practice's record of a person. Her record has two layers:

- A **structural core** of twelve columns, the same at every Practice, which the product itself reads — for an invoice, a Contract merge field, an Offer, a search.
- A **Practice-defined layer**: fields a Practice adds for itself, from ADR-0001's same six field types, which the product stores and displays and never interprets.

A Practice-defined field **may never restate or shadow a structural fact.** A Practice asking for a middle name is not asking for a custom field; it is telling us the structural `name` has the wrong shape.

A Client is **found before she is created.** Intake begins with a search, and the search is the only door to it. Saving her is **free** and starts nothing.

An **Engagement Request** is the ask for paid work with her. Approval creates the Engagement and locks the Credit. Until approval there is no Engagement anywhere in the system.

Every change to her record is one row in **`client_events`**, holding a diff of both sides, and the actor is always named.

## The two layers, and the departure from ADR-0001

The field list is **per-Practice**, above the fixed core. Not fixed, because we cannot know in advance what a Practice needs to hold about a woman; not per-Doula, because that contradicts the settled rule that a Client is *one Practice's* record — if two Doulas at one Practice hold different facts about the same woman, the record stops being the Practice's ([#369](https://github.com/markgoho/doula-cloud/issues/369)).

A **Client Field Template** belongs to a Practice, one per Practice, drawn from ADR-0001's same six field types (short text, long text, single-select, multi-select, checkbox, section header). It is **empty by default** — a new Practice is not handed guesses about its own practice — and an Owner or an Admin edits it. Removing a field **archives** it rather than deleting it, so a Client who already holds a value does not silently lose it.

### The departure

ADR-0001 snapshots. Each Plan Instance stores the field definitions it was created against, so editing a template never rewrites a Client's completed Birth Plan.

**A Client's Practice-defined values are read live.** The Practice's current template is the one rendered, always.

The two are opposite because the things are opposite. A Plan Instance is a **document**: it was filled in on a date, it was agreed to, and changing what it says afterwards is falsification. A Client record is a **live description of a person**: her address today is the one we want, and a record that renders against a template from four years ago is a record nobody can correct.

The consequence is that archived-not-deleted carries real weight here, where in ADR-0001 the snapshot would have covered it. An archived field's stored values survive and the Client detail page still shows them, labeled and marked as no longer collected.

### One layer, or two, on the Engagement

Practice-defined fields are **Client-only** for now. Duplicating the whole mechanism onto the Engagement buys a case nobody in the pilot has stated, and it is additive later. It becomes worth building the first time the pilot asks for a per-pregnancy fact — hospital of choice, referral source — that is wrong to hang on the person rather than on the piece of work.

## The twelve structural columns

`practice_id` — a Client belongs to exactly one Practice. This is the column ADR-0015 specified and nothing implemented, and it is what makes lookup-before-insert possible at all: without it, `clients_select` reaches a row only through an Engagement at the current Practice, so Practice B can never find the row Practice A created and always inserts a fresh one.

`given_name`, `family_name`, `preferred_name` — the name **splits into three**, and only `given_name` is required. Three, not one, because four system paths read a Client's name and they divide cleanly into **document** and **conversation**:

| Path | Reads |
| --- | --- |
| Stripe invoicing | the legal name |
| The `client_name` Contract merge field | the legal name |
| Every screen, and the Clients sort | the preferred name |
| The Message thread | the preferred name |

**Amended, 2026-10-26 ([#2111](https://github.com/markgoho/doula-cloud/issues/2111)):** the third row is no longer the whole truth, in two ways. First, a screen that sets Clients side by side (the Clients list, the Overview's "Clients waiting on a reply" table, the Practice-wide activity ledger) and the heading of a screen about one Client read the **full name**: the preferred name, or the given name when she has none, followed by the family name. The rule and its reasons are the brief's Voice amendments of 2026-10-26 ([`docs/design/brief.md`](../design/brief.md), #2095 and #2111), and this table points there rather than restating it. Second, there is no "Clients sort" by name: the Clients list has been ordered newest first, by `(created_at, id)`, since [#446](https://github.com/markgoho/doula-cloud/issues/446), because a page cursor carries a time and an id and nothing else. The split into three columns, the legal name on a document, and the preferred name in the Message thread stand.

Only `given_name` is required because the first thing a Doula has, after a phone call, is a first name — and a form that refuses to save until it has a surname is a form that loses the record. An Offer needs a first initial in isolation, which is a fifth reason the name cannot stay one column.

`email`, **nullable**. This is the sharpest reversal in the collected set: `clients.email` was `NOT NULL` and it is relaxed. A Practice is given a woman by a hospital referral with a phone number and no address; there is no honest value to type. Two paths must therefore **refuse** rather than send to an empty string — the portal invite outbox and Stripe invoicing — and both refusals are named in the handoff below.

`phone`.

`address_line1`, `address_line2`, `address_locality`, `address_region`, `address_postal_code` — a **structured** address, not one text blob, because `address_locality` is a fact the product reads: an Offer's `client_area` derives from it instead of being retyped by an Admin on every send.

`date_of_birth`, nullable — and this column **moved**. [#370](https://github.com/markgoho/doula-cloud/issues/370) put date of birth in the Practice-defined layer, where it looked like an ordinary nice-to-have. [#371](https://github.com/markgoho/doula-cloud/issues/371) moved it into the structural core and reversed that, for a reason #370 could not have seen: the match query for a returning Client needs it, ADR-0001's field-type palette has **no date type**, and a free-text date cannot be matched. A Practice-defined field the product must interpret is a contradiction, so the fact had to change layers. It is recorded as a move rather than smoothed over, because a reader who finds date of birth sitting among the structural columns will otherwise wonder why a fact this optional is not just another custom field.

That is twelve. The **intake note**, **pronouns** and an **emergency contact** stayed Practice-defined: the product reads none of them, and each is a fact some Practices keep and others do not.

### What the core does not assert

Checked against a postpartum-only Engagement and against a loss: **nothing structural asserts she is pregnant.** The due date is not here — [#353](https://github.com/markgoho/doula-cloud/issues/353) moved it onto the Engagement, nullable, where it belongs to one piece of work rather than to a person. A woman who has two Engagements four years apart has two due dates and one record.

## Who reads a Client

**One new row on ADR-0008's read table, for the whole record — both layers.**

| | Owner | Admin | Doula (employee) | Doula (contractor) | Doula — offered, not accepted |
| --- | --- | --- | --- | --- | --- |
| Client record — all twelve columns and every Practice-defined value | ✓ | ✓ | ✓ | on her attached Clients | ✗ |

One row rather than a rule per field, and this is a decision rather than an omission. A per-field audience setting would be a real feature — a permission surface, a settings screen, a migration — bought for a case nobody has stated. Every field on a Client is **staff-only**, so the row is uniform and inherits ADR-0008's existing enforcement unchanged.

The **contractor cell reads the home address**, which looks generous next to ADR-0008's protection of an Offer's thinness. It is correct: a contractor attached to an Engagement is going to that woman's house. The thinness protection lives in the **✗ cell** — a Doula who has been offered work and not accepted it reads nothing of the Client, and sees only what the Practice wrote into the Offer: a first initial, a general area, a due date, a fee, free-text terms. That cell, not a narrower address rule, is what stops an Offer from leaking a woman's identity to a stranger.

**Nothing of a Client record is shown in the portal for v1.** The Client sees none of her own record. She has no way to correct it, and Messages already carries *I moved*. This is recorded as a **v1 decision** rather than as a settled fact about the model: it reopens the moment she is given a screen for her own contact details. [#374](https://github.com/markgoho/doula-cloud/issues/374) went looking for the correction path that would have forced it open sooner and found the opposite — her portal **login** was never `clients.email`, and is already hers (see below) — so the ruling stands.

## Finding a returning Client

**Search is the first screen of intake, and the only door to it.** There is no top-level *Add a Client* action. The route is *Clients → Find or add a Client → search → her record → Request Engagement start* ([#539](https://github.com/markgoho/doula-cloud/issues/539) relabeled the Clients list's link, which had read only *Add a Client* even though it served both errands), and the empty state carries whatever was typed into a new record, so searching costs a staff member nothing when the woman is genuinely new.

The match query runs on **name, date of birth, email and phone, within `clients.practice_id`**. It is a within-Practice lookup and that is the settled rule, not a limitation to work around: a Client is one Practice's record of a person, and the person lives in her Portal Account. Cross-Practice recognition was ruled out on [#351](https://github.com/markgoho/doula-cloud/issues/351) — an email lookup that answers *yes* tells an agency that a named woman is already another agency's client.

**The same query runs again at save.** Search is a habit and habits are skipped; the check at write time is the one that cannot be. Any hit stops the write and forces a choice:

- **This is her.** Her existing record is kept, and what was just typed applies as a recorded **edit** — listed before it is applied, so nobody overwrites an address by accident.
- **No, a different person.** The write proceeds. This is now the only way a duplicate can be made.

The prompt prints **name and history unrestricted** inside the Practice. There is nothing to protect here: the Clients list already names everyone, so the lookup leaks nothing a staff member could not read one click away.

**A second live Engagement warns, never refuses.** (For the same birth, replaced by [ADR-0090](0090-one-birth-is-one-engagement-and-later-care-for-it-is-added-to-the-contract.md).) A birth package's few postpartum visits do not stop the same woman buying a whole postpartum package.

## What an edit records, and what an edit may not do

### One row per edit, holding a diff

`client_events`: one row per act, carrying a **JSONB diff of both sides**. Not the column-pair shape of `practice_membership_events` or ADR-0015's `engagement_events` — those hold four facts and six, and this record holds twelve structural columns plus an open set of Practice-defined values that grows whenever an Admin adds a field. A column pair per fact does not reach that, so the **act becomes the row** and the diff holds only what changed.

Structural fields are keyed on their column name. Practice-defined fields are keyed on their **field id**, with the label **as it read at the time** stored alongside — so an event stays legible after the field is renamed or archived.

Two event types: `created` as well as `updated`, so her history starts at intake rather than at the first correction.

**The actor is always named.** `actor_kind` is `staff` or `system`, with a `CHECK` binding it to `actor_staff_id`, so no row ever reads as *we do not know who did this*. The Client editing her own record is excluded for v1 by the portal ruling above, and lands as a third value when she is not.

Read rule: the **same single ADR-0008 row** as the record it describes. Practice-tier RLS on its own `practice_id`, never reachable from a portal session, and **append-only** — `GRANT SELECT, INSERT`, no `UPDATE`, no `DELETE`. This supersedes an incidental phrase in [#371](https://github.com/markgoho/doula-cloud/issues/371) — *viewable by an Owner or Admin* — which was written before the read rule was decided.

**Changes to the field list are audited too, in their own table**, because *why does this Client hold a value in a field that is not on the form?* has no other answer. They are not `client_events` rows: they audit a Practice's settings, not a Client.

### The name rule is blocked at the act

A Client's name may be **corrected** and may not be **substituted**. Fixing *Sara* to *Sarah* is a spelling fix; changing *Sarah Beck* to *Nadia Haddad* is pointing an existing record, its Engagement history and its Messages, at a different human being.

**Prevention is impossible and detection is not**, because a spelling fix and a substitution are the same `UPDATE` statement. So the rule is enforced where it can be: the match query from #371 re-runs on every edit, and **the edit does not save** if the result would match a different Client. One deliberate override exists — *No, a different person* — and there is deliberately **no** *this is her* click on the edit path, because merging two records is out of scope.

The general rule this instance belongs to, which the build should apply elsewhere:

> **Block when the flagged state is a mistake with a correct alternative. Warn when it is legitimate and common.**

That is why the same map both blocks a name substitution and *warns, never refuses* on a second concurrent Engagement. It is also why a second **pending** Engagement Request for the same Client *and the same kind* is blocked outright by a unique index, while a second live **Engagement** is not — and why that index is keyed on the kind rather than on the Client alone, so the woman buying both a birth package and a postpartum package is never caught by a rule aimed at a duplicate.

**No delete and no deactivate on a Client.** An Engagement is a permanent record, and the real need behind *remove her* is `entered_in_error` on the Engagement, which belongs with the ADR-0015 remainder. The one case that reasoning did not reach — a Client whose Request was refused, who has no Engagement to mark — is answered under the Request below, and the answer is still nothing new.

## Who may write

Four writes, not three. Saving a Client became free, so **create** and **request** separated.

| | Owner | Admin | Doula (employee) | Doula (contractor) |
| --- | --- | --- | --- | --- |
| Create a Client | ✓ | ✓ | ✓ | **✗** |
| Edit a Client | ✓ | ✓ | ✓ | on her attached Clients |
| Request an Engagement start | ✓ (starts directly) | ✓ (starts directly) | ✓ | **✗** |
| Approve a Request | ✓ | ✓ | ✗ | ✗ |

**Edit follows read.** Whoever may read a Client may edit her, the contractor included on her attached Clients. She is at that woman's house; she is the person who learns the address changed.

### A contractor originates nothing

A contractor Doula cannot create a Client at a Practice she contracts for, and cannot request an Engagement there. Both fall out of one sentence: **a Client she typed into someone else's Practice would be a record of a woman who was never theirs.** Work at that Practice reaches her as an **Offer**, and the Offer is already the signal — which is also why she does not request even for a Client she is attached to.

What she actually needs is her **own Practice**. Her *Add a Client* screen is therefore **a door that only explains**: work here arrives as an Offer, and here is how to set up a Practice of your own. It links to plain `/signup` as a stopgap. The real route — a trial, Stripe Connect sequencing, what the Practice she contracts for learns, which Practice she lands in when she signs in — is an acquisition decision with its own tree, chartered as [#395](https://github.com/markgoho/doula-cloud/issues/395).

**Amended 2026-12-26 on [#4864](https://github.com/markgoho/doula-cloud/issues/4864): the stopgap is over.** `/signup` refused anyone who worked at a Practice, so the door led nowhere. Anyone who works at a Practice, whatever their role or Employment type, can now set up another, from this door or from Your account. It asks only for the new Practice's name and timezone. The other Practices are told nothing, as the Privacy Policy says, and the check page says so. Stripe waits until after the first Engagement (#1495), and a person lands in the Practice they used last.

**Her route to a Client she is attached to is the Clients list itself, not a search.** [#539](https://github.com/markgoho/doula-cloud/issues/539) settled this: `ListHandler` already narrows a contractor's Clients list to her own attachments (the read-table row above), so she needs neither *Find or add a Client* nor a search to reach one — the list she already sees on landing is that route, in full. The Clients list therefore hides *Find or add a Client* from her outright rather than relabeling it, mirroring the same load-time gate `clients/search/+page.ts` uses for #501's door. Hiding the control removes the explain-only door's only link for her, so an empty Clients list gives it back: the empty state names why (work reaches her as an Offer) and links to that door.

### Two corrections to things the repo believed

**An Admin may buy Credits.** `api/internal/billing/purchase.go:33` goes `RequireOwner` to `RequireOwnerOrAdmin`, and `GLOSSARY.md`'s *only an Owner buys them* was wrong. An Admin who may approve a Request, and who already reads the balance and the ledger, must be able to top up the balance she approves against.

**`clients.email` and a Client's login were never the same field.** `portal/accept-invite/+page.svelte:23,43` lets her type **any** address into `createUserWithEmailAndPassword`, and accept keys on `identity_uid`. So `clients.email` is *the address the Practice reaches her at*, and stays staff-editable forever; her login is hers already, and this document does not touch it. That is what removed the correction path #374 went looking for, and it is why the portal ruling above survived.

**Editing that address revokes any pending portal invite.** `api/internal/portalinvite/outbox.go:69` reads the address **live at send**, so an unsent invite would otherwise mail a live token to whatever was just typed.

### Enforced at both seams

Every rule that a policy can express is enforced **both** at the endpoint and in RLS. `app.current_staff_id` is already set on every staff request, so a policy can see the caller's Membership and its employment type — there is no excuse for a role gate that lives only in Go. Two rules cannot be expressed as a policy and are enforced at the endpoint alone: the match-query refusal, and the invite revoke.

A `completed` Engagement does **not** freeze a Client's record. Her address still changes after her care ends, and editing her record can never manufacture an Engagement, because the Credit locks at approval regardless.

## The Engagement Request

**An Engagement Request is its own entity.** It is not a status on `engagements`, and this document adds no `engagement_status` value, changes no transition, and touches no existing status.

ADR-0015 had already ruled the neighboring case: *a Credit locks when an Engagement is created*, and *if the pilot wants a pipeline it arrives as a new entity with its own decision, never as a status value.* Splitting intake into a free save and a paid start came afterwards, so this document either preserved that sentence or amended it. A separate record preserves it **literally** — creation is now the approval. A `requested` status would have broken it twice: the Credit would no longer lock at creation, and `intake` carries a fixed Client-portal label under ADR-0005 (*Getting started*) that a woman would read for work nobody has agreed to pay for yet.

The shape is already in the repo twice — `engagement_offers` and `practice_invitations` are both thin decision records with their own state enum, beside the thing they eventually grant. A Request carries six facts and one decision; it duplicates none of the Engagement's status, birth outcome, ending reason or freeze rule.

**The structural payoff:** Messages, Contracts and Visits all hang off an `engagement_id`. While a Request is pending that id does not exist, so a pending Request enables nothing **by shape** rather than by a gate someone has to remember to write, and no half-live Engagement sits in front of the Clients list, the portal, or the completion cascade.

### The requester describes the work; the approver does not amend it

The Doula states the **kind** (`birth` or `postpartum`) and the due date as part of the ask. She did the intake call and is the only person who has heard either fact. This is where [#308](https://github.com/markgoho/doula-cloud/issues/308)'s create-time kind control lives: on the intake screen, not on the approval screen.

**The approver approves or refuses exactly what was described.** Amending the kind or the due date before approving would make *approved* ambiguous — the record would say she agreed to a request whose text no longer matches the ask — and it duplicates an edit path ADR-0015 already provides on the Engagement itself. One act, one meaning.

### What the approver reads

Which Client, and whether she is new or already known; which Doula asked, and when; the kind and due date; the Credit cost and the **balance after**; the requester's note; and the Client's **existing Engagements, past and present**. The history is there because a returning Client is the case this whole map exists for, and #371 already ruled that name and history print unrestricted inside the Practice.

The second-live-Engagement warning appears in **both** seats: at request time so the Doula can reconsider before stopping her own work for a wait, and at approval time because the approver is spending the Credit and may know something the Doula does not.

### While a Request is pending

The Client's record shows a pending-request block naming who asked and when, and the actions that need an Engagement are **not drawn at all** — an action that cannot work does not belong on the page, and four dead buttons discovered one at a time is a trap. The pending state also shows in the Clients list.

**A requester may withdraw her own pending Request, and a Request never expires.** Withdraw exists because the alternative route out of a typo is asking an Admin to refuse it, which stamps a false *refused* on a woman's permanent record. Expiry was refused on the ground that separates a Request from an Offer or an Invitation: those expire because they are bearer secrets sitting in an inbox. A Request holds no secret and reaches nobody outside the Practice, so expiring it would only delete a real ask a busy Admin has not got to yet.

### Refusal, and the Client it leaves behind

Refusal is a **recorded state with a required reason**. Not a deletion, which leaves the Doula unable to tell a refusal from an Admin who has not looked; not silence, which is indistinguishable from a forgotten ask. The reason is required rather than optional because a bare *refused* generates exactly the corridor conversation this record exists to prevent.

**Nothing new is built for the Client a refusal leaves behind.** No archive, no deactivate, no delete. Archive would invent the concept the edit rules above deliberately refused, with its own audit rows, its own permission and a rule for un-archiving. Delete is how the same woman gets typed in twice next year, which is the failure this map exists to end — she must stay in the intake search, and that is the point rather than a side effect.

What is wrong is the **list**, not the record. The Clients list gains a default filter — *Clients with work* — and a way to see everyone. That list was already being rebuilt: `engagement/list.go:74` returns one row per Client+Engagement pair, so a Client with two Engagements appears twice and the screen has to become Client-shaped regardless.

### Credits

**No Credit is reserved when a Request is made.** Reserving prices a Credit at the moment of asking, which is the *pay for every inquiry that went nowhere* model ADR-0015 ruled out; and with three Doulas holding Requests against two Credits, the first two asks would lock what the third cannot have. The balance is true only at the moment of approval.

**Approval into an empty balance fails without consuming the Request.** The Request stays pending, `billing.ErrNoCreditsRemaining` and its out-of-Credits Notification are reused unchanged, and the approver's screen offers *Buy Credits* inline and returns her to the same approval. Nothing the Doula typed is lost, and the balance-after figure normally shows the problem before the click.

### The audit trail is the Request row

`client_events` carries `created` and `updated`; ADR-0015's `engagement_event_type` has no `created` value. So nothing in either table records *this Engagement began because she asked and he agreed* — and the Request row is where that fact lives, once, as the no-fact-written-twice rule requires.

A Request is asked once and answered once, so four terminal states fit in columns rather than in an events table. There is **no `engagement_request_events` table** — that is the shape a thing needs when it changes repeatedly over years — and **no mirrored `client_events` row**. The Client detail page merges her `client_events` rows with her Request rows into one history, which is a read concern, not a storage one.

### The solo Practice

Where the requester already holds approval authority, the Request and the approval are **one act** — one rule, rather than a special case for a Practice of one. The row is still written, created and decided in the same instant by the same person.

Under the alternative, *how did this Engagement come to be?* has two different answers depending on who did it, and the Client detail page's history has a hole for every Engagement an Owner started — at a solo Practice, all of them. One insert buys a uniform audit.

It does not read as approving oneself. An Owner's or Admin's button says **Start Engagement** and its confirm step names the Credit cost and the balance after, which reads as a purchase confirmation, because that is what it is. A Doula's button says **Request Engagement start**.

## Concrete schema

One goose migration, or a small ordered set. Nothing here exists in `api/db/migrations/` today. It overlaps ADR-0015's specified migration and takes exactly the part intake writes; the remainder — the status set, birth outcome, ending reason, the immutability trigger, `portal_accounts` and the accept-time 409 — stays with that document and is not built here.

### `clients` — a Practice, twelve columns, and a values blob

```sql
ALTER TABLE clients ADD COLUMN practice_id uuid NOT NULL REFERENCES practices (id);

ALTER TABLE clients DROP COLUMN name;
ALTER TABLE clients ADD COLUMN given_name          text NOT NULL;
ALTER TABLE clients ADD COLUMN family_name         text;
ALTER TABLE clients ADD COLUMN preferred_name      text;
ALTER TABLE clients ALTER COLUMN email DROP NOT NULL;
ALTER TABLE clients ADD COLUMN phone               text;
ALTER TABLE clients ADD COLUMN address_line1       text;
ALTER TABLE clients ADD COLUMN address_line2       text;
ALTER TABLE clients ADD COLUMN address_locality    text;
ALTER TABLE clients ADD COLUMN address_region      text;
ALTER TABLE clients ADD COLUMN address_postal_code text;
ALTER TABLE clients ADD COLUMN date_of_birth       date;

-- Practice-defined values, keyed on field id. Shaped like
-- plan_instances.answers, but read against the Practice's *live*
-- template rather than a snapshot -- see the ADR-0001 departure above.
ALTER TABLE clients ADD COLUMN field_values jsonb NOT NULL DEFAULT '{}'::jsonb;
```

**Two policies collapse onto `practice_id`.** `clients_select`'s `EXISTS` subquery against `engagements` becomes a plain column comparison, the same shape as `engagements_practice_visibility`. `clients_insert` — the chicken-and-egg policy that existed only because a Client had no Practice of her own at insert time — is **replaced, not deleted**: a new `WITH CHECK` verifies the caller's Membership is not a contractor Doula's. A `clients` `UPDATE` policy follows `clients_select`'s shape, since whoever may read may edit. `00026`'s two `client_portal_users` policies that route through `engagements` to reach a Practice collapse the same way.

There is **no `created_by` column**. It existed in an earlier draft only to let a contractor read a Client she created, and she no longer creates one; `client_events`' `created` row already names who did intake.

### `client_field_templates` — shaped like `plan_templates`

```sql
CREATE TABLE client_field_templates (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id uuid NOT NULL REFERENCES practices (id),
    fields      jsonb NOT NULL DEFAULT '[]'::jsonb,
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX client_field_templates_one_per_practice
    ON client_field_templates (practice_id);
```

One row per Practice, `fields` holding the ordered list with each entry's id, label, type and archived flag. Empty by default — no seeded fields, unlike ADR-0001's seeded plan templates, because we have no default guess about a Practice's own intake. Changes to `fields` are audited in their own table, not in `client_events`.

### `client_events` — the act is the row

```sql
CREATE TYPE client_event_type  AS ENUM ('created', 'updated');
CREATE TYPE client_event_actor AS ENUM ('staff', 'system');

CREATE TABLE client_events (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id    uuid NOT NULL REFERENCES practices (id),
    client_id      uuid NOT NULL REFERENCES clients (id),
    event_type     client_event_type NOT NULL,
    diff           jsonb NOT NULL,
    actor_kind     client_event_actor NOT NULL,
    actor_staff_id uuid REFERENCES staff (id),
    created_at     timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT client_events_actor CHECK (
        (actor_kind = 'staff'  AND actor_staff_id IS NOT NULL)
        OR (actor_kind = 'system' AND actor_staff_id IS NULL)
    )
);

CREATE INDEX client_events_client ON client_events (practice_id, client_id, created_at);
CREATE INDEX client_events_diff   ON client_events USING gin (diff);

GRANT SELECT, INSERT ON client_events TO app_runtime;   -- no UPDATE, no DELETE
```

`diff` holds both sides of each changed fact: structural fields keyed on their column name, Practice-defined ones on their field id with the label as it read at the time.

### `engagement_requests` — the ask

```sql
CREATE TYPE engagement_request_state AS ENUM
    ('pending', 'approved', 'refused', 'withdrawn');

CREATE TABLE engagement_requests (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id   uuid NOT NULL REFERENCES practices (id),
    client_id     uuid NOT NULL REFERENCES clients (id),
    kind          engagement_kind NOT NULL,
    due_date      date,
    note          text,
    state         engagement_request_state NOT NULL DEFAULT 'pending',
    requested_by  uuid NOT NULL REFERENCES staff (id),
    requested_at  timestamptz NOT NULL DEFAULT now(),
    decided_by    uuid REFERENCES staff (id),
    decided_at    timestamptz,
    reason        text,
    engagement_id uuid REFERENCES engagements (id),
    CONSTRAINT engagement_requests_decision CHECK (
        (state =  'pending' AND decided_by IS NULL     AND decided_at IS NULL)
     OR (state <> 'pending' AND decided_by IS NOT NULL AND decided_at IS NOT NULL)
    ),
    CONSTRAINT engagement_requests_refusal_reason CHECK (
        state <> 'refused' OR reason IS NOT NULL
    ),
    CONSTRAINT engagement_requests_approval_engagement CHECK (
        (state = 'approved') = (engagement_id IS NOT NULL)
    )
);

-- At most one pending Request per Client *per kind*, so two Doulas
-- cannot both ask for the same woman's birth package and spend two
-- Credits on one piece of work -- while a Client buying a birth package
-- and a postpartum package at intake is still one visit to the screen.
-- Same partial-index idiom as engagement_offer_outbox_one_pending (00041).
CREATE UNIQUE INDEX engagement_requests_one_pending
    ON engagement_requests (client_id, kind)
    WHERE state = 'pending';

GRANT SELECT, INSERT, UPDATE ON engagement_requests TO app_runtime;   -- no DELETE
```

The index is keyed on `(client_id, kind)` rather than on `client_id` alone, and the difference is the block-versus-warn rule applied carefully. Two Doulas asking for the same woman's birth package is a mistake with a correct alternative — one of them should be looking at the other's pending Request — so it is blocked. A Client buying **a birth package and a postpartum package at intake** is the same legitimate, common pair that made a second live Engagement *warn, never refuse*, and a `client_id`-only index would force her Doula to wait for one approval before asking for the other. The narrower key blocks the duplicate and leaves the pair alone.

Practice-tier RLS on its own `practice_id`. `engagement_id` back-references the row approval created, which lets the Client detail page say *this Engagement began with a request on 2 March* without a second write. A `withdrawn` Request records `decided_by` as the requester herself, which is honest — she decided it — and keeps the `CHECK` uniform.

### `engagements` — two of ADR-0015's columns, and no more

```sql
ALTER TABLE engagements ADD COLUMN kind     engagement_kind NOT NULL;
ALTER TABLE engagements ADD COLUMN due_date date;
```

`engagement_kind` is ADR-0015's enum, created here because this is the effort whose intake screen writes it. Nothing else from ADR-0015's `engagements` section is built here.

`kind` is `NOT NULL` **with no database default**, exactly as ADR-0015 specifies it: a default would be a second opinion about what the Practice sold, silently applied by whatever forgets to pass it, and the intake control is the only thing that knows. This **departs from a charting note on [#332](https://github.com/markgoho/doula-cloud/issues/332)** which called this map's slice *all additive, all nullable* — that note was written before either document said otherwise, and #393 has since made the requester state the kind on every path that creates an Engagement, so there is no create path left that could produce a null. Existing rows are backfilled in the migration; there is no production data, so this is fixtures only.

`due_date` is nullable, because a postpartum-only Engagement has none.

### `engagement_request_outbox` — the approver's Notification

The same shape as `staff_invite_outbox` (00038) and `engagement_offer_outbox` (00041), row for row: a pending/sent/dead-lettered status, an attempt count, a `next_attempt_at`, a partial unique index on one pending row per Request, no RLS, and the notification-worker read door on `engagement_requests`. It mails **every Owner and every Admin at the Practice**, per ADR-0010 — queued, never sent inside the request. There is no single approver: at a fourteen-doula agency the authority is held by several people, and mailing one of them picked by some rule means a Request waits on whichever person happens to be away. One outbox row per recipient, so the partial unique index is keyed on `(request_id, staff_id)` rather than on the Request alone. A pending Request stops a Doula from doing any work at all, so the wait is a stopped Doula rather than a background inconvenience — and a collapsed request-and-approval mails nobody, because it was decided the instant it was made.

## Rejected alternatives

**A per-Doula field list.** It contradicts the settled rule that a Client is *one Practice's* record of a person: if two Doulas at one Practice hold different facts about the same woman, the record stops being the Practice's. The case that motivates it — a contractor bringing her own intake questions to every agency she works for — is her **own Practice's** field list, not a per-Doula list inside someone else's.

**Snapshotting a Client's Practice-defined values**, the way ADR-0001 snapshots a Plan Instance. Rejected because a Client record is a live description of a person, not a document that was agreed to on a date. See the departure above.

**A per-field read audience.** A real feature — permission surface, settings screen, migration — bought for a case nobody has stated. Every field on a Client is staff-only, so one ADR-0008 row does the whole job.

**A `requested` value in `engagement_status`.** It breaks ADR-0015 twice over: the Credit stops locking at creation, and `intake` carries a Client-facing label under ADR-0005 that would be shown for work nobody has agreed to pay for. It also puts a not-yet-real Engagement in front of every query that reads the table.

**Reserving a Credit when a Request is made.** It prices a Credit at the moment of asking, which is the model ADR-0015 ruled out by name. Filed for a rainy day rather than refused forever: it returns if a Practice ever reports Requests racing for a last Credit.

**Letting the approver amend the kind or due date before approving.** It makes *approved* ambiguous, and duplicates an edit path ADR-0015 already gives the Engagement.

**Expiring an Engagement Request.** An Offer and an Invitation expire because they are bearer secrets in an inbox. A Request holds no secret and never leaves the Practice, so expiry would only delete a real ask a busy Admin has not reached.

**Archiving or deleting a Client with no Engagement.** Archive invents the deactivate concept this document refused; delete is how the same woman is typed in twice next year. The list is filtered instead.

**Merging two duplicate Client records.** There is no production data, so no duplicate exists to merge outside fixtures, and once lookup-before-insert lands a duplicate takes a staff member actively pressing *No, a different person*. Building merge now is building a repair tool for damage the same release prevents.

**Cross-Practice recognition of a returning Client.** Ruled out on [#351](https://github.com/markgoho/doula-cloud/issues/351): an email lookup that answers *yes* tells an agency that a named woman is already another agency's client.

## Open axes — named, not decided here

- **What a Client sees of her own record.** Nothing, for v1. This is a v1 decision, not a fact about the model, and it reopens the moment she is given a screen for her own contact details.
- **Portal login itself** — alternatives to email and password, and whether a Client may change her own login. Surfaced while establishing that `clients.email` and her Identity Platform credential are two different fields. Nothing here waits on it: her login already works and is already hers.
- **Erasing a Client's data on request** — GDPR's right to erasure and its US state equivalents, filed as [#394](https://github.com/markgoho/doula-cloud/issues/394). Her data sits on nine tables and two external services, some under a legal obligation to keep, and the sharp question is whether erasure may break the append-only grant that `client_events`, `practice_membership_events` and `engagement_events` all share. The research underneath waits on a business fact: which jurisdictions bind the pilot Practices.
- **Practice-defined fields on an Engagement.** Additive later; revisit when the pilot asks for a per-pregnancy fact that is wrong to hang on the person.
- **Reserving a Credit at request time**, as above.
- **A third `client_event_actor` value** for the Client editing her own record, when she can.
- **Onboarding a contractor Doula into a Practice of her own** — chartered as [#395](https://github.com/markgoho/doula-cloud/issues/395). This document ships the explainer and a link to `/signup`.
- **Undoing an intake typed against the wrong person.** The record to undo is the Engagement and the Credit, not the Client, so it belongs with the ADR-0015 remainder where `entered_in_error` is already parked.

## What the build effort must charter

This document ends at a decision and a specified migration. What the build inherits, written down so the handoff is not implicit:

**The migration**, as above.

**The BFF write surface.** Create with lookup-before-insert; edit, with the match query re-run and the invite revoke; the Client detail read; the search; and the Request endpoints — request, approve, refuse, withdraw. `api/internal/engagement/create.go` writes the Client and the Engagement in one transaction and spends a Credit at the end; that splits into a **free** Client save and a separate Request, with the Credit moving to approval.

**One Go helper computing the legal name and the preferred name**, so the document/conversation rule lives in one place across `payments`, `contracts`, `message` and `engagement`.

**Two paths must refuse a Client with no email** rather than send to an empty string: `api/internal/portalinvite/outbox.go:69` and `api/internal/payments/invoice.go:322`.

**The `client_name` Contract merge key stays exactly as it is** and resolves to the legal name, so already-seeded templates keep working.

**The Offer form prefills `client_area` from `address_locality`** instead of an Admin retyping it on every send — `api/internal/offer/create.go:117-122`.

**`api/internal/billing/purchase.go:33`** goes `RequireOwner` to `RequireOwnerOrAdmin`.

**The Clients list becomes Client-shaped**, with a default *Clients with work* filter. `api/internal/engagement/list.go:74` returns one row per Client+Engagement pair today, so a Client with two Engagements appears twice.

**The screens**: the search that fronts intake, intake itself, Client detail, Client edit, the Client block on the Engagement page, the Client Field Template settings screen, the approval screen, and the contractor's explain-only *Add a Client*. No portal screen among them.

**The portal due date** — the portal shows a created date; it shows the Engagement's due date.

**Two acceptance criteria elsewhere become wrong.** [#252](https://github.com/markgoho/doula-cloud/issues/252)'s third criterion says the Client record is *rendered on the Engagement page*; there is a Client detail page now, and the Engagement page carries a block. Both #252 and several tickets on the map name **ADR-0006** in their read criteria; substitute ADR-0008, which supersedes it in full.

## Amendment: two gates on the edit path, and an unattached record can be absorbed

Decided on [#727](https://github.com/markgoho/doula-cloud/issues/727) on 2026-09-05. It amends **The name rule is blocked at the act**, above, and nothing else in this document.

### The rule was right and the mechanism was wrong

That section says the match query re-runs on every edit and *the edit does not save* if the result would match a different Client. The sentence assumed a precise match. What was built is `FindMatches` — one query serving three callers, written for the search box: five keys joined by `OR`, and all three name columns matched by case-insensitive **substring**. `edit.go` sends the whole record on every save. So the guard fires on states this rule never meant:

- Two Clients named Sarah at one Practice. Neither record takes a postal-code correction. Every save is refused, and the only button offered is the override.
- A Client named Ann collides with Joanna, Hannah and Deanna.
- Two Clients who share a date of birth block each other's every edit.

None of those is a name substitution. Substring recall is right for a search box and wrong for a gate, so it leaves the write paths altogether and stays where it belongs.

The same query is what makes a Client saved with only a given name uncompletable. #466 removed [#497](https://github.com/markgoho/doula-cloud/issues/497)'s wait for four match keys, exactly as the free-save rule above demands. A doula then completes that record a week later, the added keys land on another doula's record of the same woman, and the only answer the product offers is *No, a different person* — which keeps two records of one woman forever, in a product whose whole duplicate story is that a duplicate can only be made deliberately.

### One collision predicate

Both write paths share one predicate, comparing trimmed and case-insensitively. Two Clients collide when any of these is true:

- given name **and** family name are both exactly equal;
- email is exactly equal;
- phone is exactly equal;
- date of birth is exactly equal **and** the two records share at least one whole name word across any of their three name columns.

A bare date-of-birth collision between two unrelated names is a coincidence, and it passes silently. Preferred name is never used for the exact-name test: two Clients can both be called Bex, and that is not the same woman. Two Clients may legitimately share a phone number — a mother and her daughter in one household — so a hit is a question, never an accusation.

### The edit path has two gates

The general rule above is unchanged and is what sorts a hit into one of them: **block when the flagged state is a mistake with a correct alternative; warn when it is legitimate and common.**

**Gate one — substitution. Blocks.** It fires only when a name column changed in this edit **and** the resulting given and family name are exactly equal to another Client's. *Sara* corrected to *Sarah* still saves where Sarah Chen is on file, because *Sarah Beck* is not *Sarah Chen*. *Sarah Beck* renamed to *Nadia Haddad* is still refused where Nadia Haddad is on file. The one deliberate override survives, and its wording changes: on the edit path no second record is created, so a label that says one is being created is untrue.

**Gate two — a possible duplicate. Asks.** It fires when gate one did not and the predicate hits. Nothing is written until it is answered, and it is a question page rather than a dismissible warning — the same shape intake already uses at save, for the same reason.

### An unattached record can be absorbed

Answering gate two with *this is her* means two rows must become one, which is the merge this document ruled out of scope. That ruling **narrows** here rather than reversing.

A Client record is **attached** when it has an Engagement, an Engagement Request, a portal invitation, or a portal account. Messages, Contracts, Plan Instances, Visits and Invoices all hang off an `engagement_id`, so they follow the Engagement and are not a separate case.

**Where the record being edited is unattached, it is absorbed into the matched record.** Nothing points at it, so nothing moves — which is why the no-delete reasoning above does not reach it: that reasoning is about an Engagement being a permanent record, and this row has none. Values fold in by the rule intake already uses: a non-blank value from the absorbed record wins, a blank never overwrites, and every change is listed before it is applied. Direction never depends on which record the staff member happens to have open — the unattached row is always the one absorbed, and where both are unattached the older row survives.

**Where both records are attached, nothing is merged.** The screen says so in words and offers only the different-person answer. Two Engagement histories under one woman, two locked Credits, two portal accounts and two crypto-shredded `activity` histories are a feature of their own, and not what a doula holding a hospital referral needs. It is [#813](https://github.com/markgoho/doula-cloud/issues/813).

### The absorbed row is a tombstone, never a delete

[ADR-0027](0027-erasure-redacts-in-place-and-shreds-the-key.md) rules that a `clients` row keeps its id forever, and that holds here for its own reason: `activity` already holds links to it. The absorbed row keeps its id and gains a `merged_into` reference to the survivor. It leaves the Clients list, the search and the collision predicate, and its own URL redirects to the survivor.

Absorbing is one act and it is recorded on **both** rows, per `CLAUDE.md`'s standing audit expectation: the survivor records what changed and where it came from, the absorbed row records where it went, and both name the staff member and the time. An erased Client is never offered as a merge target — ADR-0027 already refuses an edit to her.

**Added 2026-12-23 ([#4177](https://github.com/markgoho/doula-cloud/issues/4177)):** "Find the same Client", the search for joining two records, returns live records only, so an erased one is never a result there. The Clients list still finds an erased Client by the word "Erased".

The build is [#814](https://github.com/markgoho/doula-cloud/issues/814).

## Superseded in part by ADR-0040: a Client record merges, and the Engagement moves with her

The amendment above says **"Where both records are attached, nothing is merged"**, and rests on ADR-0015's rule that an Engagement belongs to one Client for life. Both of those were reversed on [#813](https://github.com/markgoho/doula-cloud/issues/813): two records that both carry history now merge, and their Engagements, Engagement Requests and accepted portal accounts move to the survivor. Attachment no longer decides whether the question may be asked — it decides which record survives.

Everything else in the amendment stands unchanged: the two gates, the fold rule (a non-blank value from the absorbed record wins), the tombstone rather than a delete, the refusal of an erased Client as a merge target, and the rule that direction never depends on which record is open. See [ADR-0040](0040-a-client-record-merges-and-the-engagement-moves-with-her.md) for what changed and why the alternatives were not chosen.

## Amendment: the Request names the Doula, or says there is none yet

Decided on [#1515](https://github.com/markgoho/doula-cloud/issues/1515) on 2026-10-01, a ticket of the map [Practice onboarding: the route an Owner walks from signup to her first Engagement (#1487)](https://github.com/markgoho/doula-cloud/issues/1487). It amends **The requester describes the work; the approver does not amend it** and **What the approver reads**, above, and nothing else in this document.

**What the walk found.** The walk on [#1488](https://github.com/markgoho/doula-cloud/issues/1488) started a first Engagement as a solo Owner and as an agency Owner. Both read "Doula: No Doula assigned". A solo Owner is the only Doula at her Practice and her own Engagement did not name her: approval writes an `engagements` row and no Attachment, and [ADR-0008](0008-employment-type-gates-the-practice-attachment-gates-the-engagement.md)'s seam never accrues a person who holds Owner or Admin. Her two ways on were a Visit naming herself, or an Offer sent to herself and accepted in her own inbox. Until one of them, her `birth` Engagement had no **On-call window**, which needs a granted Attachment.

**The Request states a third fact.** Beside the kind and the due date, the asker answers *Who is the Doula?* with one **employee** Doula at the Practice, or with **No Doula yet**. Approval writes the granted Attachment in the same transaction that creates the Engagement, with no fee, and `attached_by` is the approver, because approval is the act that decides she is on it; the Request already records who asked. Where the asker holds approval authority the two are one act, so a solo Owner is recorded as the person who attached herself.

**Who is in the list.** For an Owner or an Admin, every employee Doula at the Practice. For a plain Doula, herself only, because ADR-0008 gives her no read of the roster. Never a contractor who holds neither Owner nor Admin, whom only her own acceptance of an Offer attaches. A Doula who holds Owner or Admin is in the list under each Employment type, herself included: [ADR-0008](0008-employment-type-gates-the-practice-attachment-gates-the-engagement.md)'s amendment on [#1625](https://github.com/markgoho/doula-cloud/issues/1625) confines the Offer rule to the contractor who holds neither role, and wherever this amendment says "employee Doula" it means a Doula that rule lets a Practice attach without an Offer. Never a person whose Invitation is still pending, because she is not Staff until she accepts. One Doula at most: a second goes on afterward through an Offer or a Visit, as before.

**What is selected when the form opens.** Where the asker is the only Doula at the Practice, she is selected already, first in the list and marked "(you)". In every other case nothing is selected and she must choose. This is a departure from GOV.UK's rule on pre-selecting an answer to a question, recorded with its reason in `docs/design/govuk-alignment.md`.

**The approver still amends nothing.** She reads the named Doula with the kind and the due date and agrees or refuses all three. Where the named Doula can no longer be attached at approval, because her Membership ended or she became a `contractor` who holds neither Owner nor Admin, approval is refused with that reason and the Request stays pending, the same way approval into an empty balance does not consume it.

**Why the question is asked here and nowhere earlier.** Signup gives every founder the Owner, Admin and Doula roles, so the product cannot tell a solo Owner from an agency Owner, and an agency Owner who still takes two births a year is the Doula on some Engagements and not on others. The fact belongs to one Engagement, never to a Practice, so a signup question could not hold it; [#1493](https://github.com/markgoho/doula-cloud/issues/1493) had also closed the signup form's fields. [ADR-0048](0048-nothing-holds-a-practice-here-but-the-next-family.md) lets the empty Practice ask for one act and nothing else. The question is one more press inside the act "start the Engagement", so ADR-0048's count of three acts stands and First Value stays the Engagement existing, with or without a Doula on it.

**Considered instead.** Attaching the founder silently whenever she is the only Doula: rejected because it puts an agency Owner's name on a birth she will not attend, on no screen that told her. Leaving the Request as it was and naming a Doula afterward on the Engagement: rejected because it leaves a solo Owner offering herself work.

The build is [#1596](https://github.com/markgoho/doula-cloud/issues/1596).

## Amendment: a Practice with no Client has no search, and a new Client is the name, then the work

Decided on [What stands between the empty Practice and First Value, and what an act is (#1516)](https://github.com/markgoho/doula-cloud/issues/1516) on 2026-10-02, a ticket of the map [Practice onboarding: the route an Owner walks from signup to her first Engagement (#1487)](https://github.com/markgoho/doula-cloud/issues/1487). The founder delegated the decisions on that ticket to the agent session, and each one names the record that settled it. Three of them had no record that gives the answer and were decided by the session: the order of the questions, the screen where the flow ends, and the place and the words of the Credits sentences. The prototype [The signup screen and the screens after it, as a prototype (#1496)](https://github.com/markgoho/doula-cloud/issues/1496) is where the founder reacts to them, and a change there revises this amendment on that ticket's resolution.

It amends **Finding a returning Client** and its route sentence. It changes nothing in the model: saving a Client is free and starts nothing, the Engagement Request is its own record, the Credit locks at approval, and `client_events` and the Request row are the audit trail, as before.

**A Practice with no Client has no search in front of intake.** The search exists so that a returning Client is found and not typed a second time. While a Practice holds no Client record there is nothing to find, and the check that cannot be skipped is the one at the save, which this document already says. So the link on the empty Practice, and the Clients list's link at a Practice that holds no Client record, open the name question directly. From the first Client on, the search is the only door again. A Client with no work and an erased Client are records, so a Practice that holds one is not empty; a Clients list that the *Clients with work* filter has emptied is not the test.

**Intake asks one question, the name, then saves and continues to the Start work form.** [What the intake screen asks for, and in what order (#372)](https://github.com/markgoho/doula-cloud/issues/372) put three pages before the save because a match key typed after the save met an edit path with no merge. The amendment on [#727](https://github.com/markgoho/doula-cloud/issues/727) above and [ADR-0040](0040-a-client-record-merges-and-the-engagement-moves-with-her.md) removed that reason: a key typed later meets a question, and the two records merge. The API needs a given name to save a Client and no Client fact to start an Engagement. So the date of birth, the email address, the phone number, the address and the Practice's own sections are added afterward, from her record. Whatever was typed in the search is saved with the name, so the collision check still has those keys, and the name question lists those values before the save.

**The other details are one journey of question pages.** The question pages that intake had become a details journey that starts from her record and from the Engagement's page, shows the value on file on each page, ends in a check page, and saves as one edit through the two gates above. [ADR-0021](0021-govuk-is-the-reference-for-service-patterns.md) makes GOV.UK the default, and one thing per page is its shape for a first entry of several facts; #372 recorded the hub as "one short page behind each row". The Client edit form stays as the path for a correction. The two existed together before this amendment. The journey is also the first editor of a Practice-defined value after the save, which the edit form never had.

**The route.** A new Client: *search (where the Practice holds a Client) → the name → Start work → the Engagement*. A returning Client: *search → her record → Start work*, as before. Her record is no longer between the save of a new Client and the Start work form; it stays the door to a second Engagement and the place where her details are added. A person can leave the Start work form: the Client is saved and nothing is started. An approved start ends on the Engagement's page; a request that waits for an approver ends on her record, because no Engagement exists.

**Considered instead.** All questions before the save, with the two flows joined: rejected because it is eight presses for a result that needs one name. Two buttons on the name question: rejected because a new Owner cannot choose between them from the words on the screen. A short route for the first Client only: rejected because a flag for "her first Client" is a mode, and the count of Client records is a fact the product already has; [#1515](https://github.com/markgoho/doula-cloud/issues/1515)'s refusal of a route that divides by the kind of Owner is an analogous refusal, not the record for this one. One button that saves the Client and starts the Engagement in one write: rejected for the reasons this document gives for the split. The Practice-defined values on the edit form, with the question pages deleted: rejected because a first entry of all details on one long page is a departure from GOV.UK with no recorded reason.

The builds are [An empty Practice opens the name question: no search while the Practice holds no Client (#1609)](https://github.com/markgoho/doula-cloud/issues/1609), [A Client's other details are added from her record: the question pages become one journey that saves as one edit (#1610)](https://github.com/markgoho/doula-cloud/issues/1610) and [A new Client is the name, then Start work: the save continues to the Start work form and the flow ends on the Engagement (#1611)](https://github.com/markgoho/doula-cloud/issues/1611).

## Amendment: Staff-only notes on a Client

Decided by the founder during the Client record climb ([#2754](https://github.com/markgoho/doula-cloud/issues/2754)), asked 2026-12-10 and built 2026-12-11. It adds to **Who reads a Client** and **Who may write**, and changes nothing else in this document.

**A Client record holds dated notes.** A note is free text on the person, not on one piece of care, so what a Doula should know about a returning Client's earlier care reaches the next Doula; the Care Plan belongs to one Engagement. Each note names who wrote it and when, and says when it was last changed. Notes are not a structural column and not a Practice-defined field: the product stores them and reads nothing in them.

**Reading follows the record's one row.** Whoever reads the Client reads her notes: an Owner, an Admin and an employed Doula on every Client, and a contractor on a Client she holds a granted attachment for (`client_notes_reach`, migration 00192, enforced in RLS and in the handler). Like every field on a Client, a note is Staff-only: no portal session reads one.

**Writing narrows "edit follows read" for a note.** Anyone who reads her notes may add one, the contractor included. Only the author may change a note. The author, an Owner or an Admin may remove one. Nothing is added to or changed on an erased record, whose key is gone (`clientstanding.ActAddNote`, `ActChangeNote`); removing is an ending and stays allowed. A note is at most 4,000 characters.

**The audit is the Activity row.** Adding, changing and removing a note each write an `activity` row (`note_added`, `note_changed`, `note_removed`) naming the Staff member and the time, with an empty diff, so the note's words never enter the audit log. The body itself is sealed under the Client's own key, as her Activity diffs are under [ADR-0027](0027-erasure-redacts-in-place-and-shreds-the-key.md); erasure deletes her notes (ADR-0027's amendment of 2026-12-11), and a merge moves them to the kept record ([ADR-0040](0040-a-client-record-merges-and-the-engagement-moves-with-her.md)).

**Confirmed by the founder, 2026-12-12 ([#3231](https://github.com/markgoho/doula-cloud/issues/3231)): an employed Doula reads every Client's notes, on her care or not.** The read above stands as built. A Doula covering for a colleague reads them without anyone granting access first. A contractor still reads them only for a Client she holds a granted attachment for. Nothing changed in the BFF.

## Amendment: Add a Client opens the add form, and the check at the save is the guard

Decided by the founder on 2026-12-16, after a prototype of four shapes ([#3597](https://github.com/markgoho/doula-cloud/issues/3597)); built on [#3618](https://github.com/markgoho/doula-cloud/issues/3618). It supersedes "Search is the first screen of intake, and the only door to it" in **Finding a returning Client**, and the first paragraph of the #1516 amendment above. The match query, the check at the save and its two answers stand as written.

**The link says what the page does.** The Clients list's link read *Add a Client* and opened a search of four boxes, which looked like an add form and checked nothing it carried into the new record. A person who chose *Add a Client* should land on the form that adds one. So *Add a Client* opens the add form at every Practice, empty or not.

**The check at the save is the guard.** This document already says so: "Search is a habit and habits are skipped; the check at write time is the one that cannot be." The save runs the match query on the name, the email address and the phone number, and any hit asks "Is this the same person?" before anything is written. A search in front of the form added a step without adding a guard. Finding a Client is the Clients list's own search. The search page stays for one errand, "the same person as another record", opened from her record.

**The add form asks the match keys.** This partly reverses the #1516 amendment's one question. The add form asks the given name, the family name, the preferred name, the email address and the phone number on one page, and only the given name is required. The email address and the phone number are asked here because they are what the check at the save matches on, and before this they reached the save only by being typed into the search. The date of birth, the address and the Practice's own sections are still added from her record.

**An email address or phone number that cannot be read is refused.** An invitation or a text sent to a misread value goes nowhere, and the person typing is the one who can fix it. One rule, `api/internal/contact`, decides both for the Client record's save (create, edit and join) and for the public request form ([ADR-0070](0070-a-practices-request-link-is-built-as-an-exception-to-the-feature-rule.md)), so adding a request as a Client is never refused on a value Staff did not type. A phone number is ten digits, eleven starting with 1, or 8 to 15 digits after a "+", with spaces and `( ) - .` between them. A number with an extension is refused; it was stored as typed before.

**The route.** A new Client: *Clients → Add a Client → the add form → Start work*, with "Is this the same person?" between the save and Start work when the check finds a match. A returning Client: *the Clients list's search → her record → Start work*. A contractor Doula still meets the explain-only door ([#501](https://github.com/markgoho/doula-cloud/issues/501)).

## Amendment, 2026-12-25: a birth needs a due date, and postpartum care may have none ([#1614](https://github.com/markgoho/doula-cloud/issues/1614))

The records disagreed. [#372](https://github.com/markgoho/doula-cloud/issues/372) said the due date is always optional; [#496](https://github.com/markgoho/doula-cloud/issues/496) said a birth needs one, and the form was built to that. The endpoint took a birth without one.

**The rule: a Request for a `birth` is refused with no due date, and a Request for `postpartum` care is not.** The endpoint holds it (`parseRequestBody` in `api/internal/engagementrequest/request.go`), names the `dueDate` field, and uses the form's own words, "Enter the due date". The reason is the **On-call window**, which is computed from the due date: a birth without one is a birth nobody can be shown to be on call for.

Checked against the two hard cases of #372. A Client who wants postpartum care only has no due date to give, and is not refused. A Client whose pregnancy ended in loss, or whose baby is already born, is starting care after the birth, which is `postpartum`, and is not refused. A loss during an Engagement already under way is recorded on that Engagement (ADR-0015) and starts no Request.

`engagements.due_date` and `engagement_requests.due_date` stay nullable, for postpartum care. The On call screen keeps its words for a birth with no date, because the column still allows one.
