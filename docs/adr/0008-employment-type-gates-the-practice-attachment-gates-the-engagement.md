# Employment type gates the Practice; Attachment gates the Engagement

> **Amended by [ADR-0076](0076-doulacloud-holds-every-invoice-and-stripe-takes-only-the-card-payment.md) on 2026-12-13 ([#3422](https://github.com/markgoho/doula-cloud/issues/3422)).** The write-table row "Reverse a manually recorded Payment against a by-hand Invoice", and the sentence above it that the reversal "reaches a by-hand Invoice only", no longer hold: reversing a by-hand Payment reaches any Invoice, whichever way the Practice bills, at the same seat (Owner and Admin). A card Payment is never reversed, only refunded. The rest of this ADR stands.

> **Amended 2026-12-24 on [#4499](https://github.com/markgoho/doula-cloud/issues/4499): no pilot ran in 2026, and the Beta that starts in January 2027 takes its place ([ADR-0067](0067-credits-arrive-with-each-doula-who-takes-an-engagement-and-beta-has-no-end-date.md)).** What this ADR leaves until a pilot agency answers or the pilot shows it is read from the Practices in Beta. The defaults stay provisional until then.

## Current rule

_A summary of the decision as amended, added on [#1680](https://github.com/markgoho/doula-cloud/issues/1680) for lookup. It decides nothing; where it and the text below differ, the text below governs._

- **Membership.** A Staff person is one row; what she is to one Practice is a Membership, which holds her roles and an Employment type, `employee` or `contractor`. Employment type is not a role.
- **Reach.** An employee Doula reads and writes every Engagement at the Practice. A contractor who holds neither Owner nor Admin (`staffauth.Reader.IsAmbientContractor`) reads and writes only the Engagements she holds a granted attachment on. An Owner or an Admin has the reach of that role, whatever her Employment type.
- **Attachment.** An accrued attachment is a record of work and never a key; only a granted one reaches. Five writers grant one: acceptance of an Offer, a Visit that names her, approval of an Engagement Request that names her, *Put me on this Engagement*, and an Owner or an Admin choosing her on the Doula row (#2230). A contractor who holds neither Owner nor Admin is attached only by accepting an Offer. Every writer reads one rule, `attachment.Membership.WhyNotAttachable`.
- **Dropping out.** A Doula on the work says "I can't do this one". It asks and removes nobody: an Owner or an Admin removes the Doula or, for an employee, keeps the Doula on; until then the Doula can take it back. (#4358, 2026-12-23.)
- **Who gets offered work.** Every live Offer for one Engagement carries the same answer: the first Doula to say yes, or the Doula the family picks. For the second, a Doula's yes attaches nobody; an Owner or an Admin books one of the Doulas who said yes, whoever the Client picked in the portal. (#4289, 2026-12-23.)
- **Staff phone number.** A Staff member's own phone number is a fact of her Staff row, entered by her on her own account. The Owners and Admins of every Practice she holds a Membership at read it; so do the Doulas who share a birth with her, each holding a granted attachment on the same Engagement. Ambient reach alone does not give it. ([#2933](https://github.com/markgoho/doula-cloud/issues/2933), 2026-11-14.)
- **Another Doula's reasons.** The reason a Doula gives for time away, or for dropping out of work, is read by Owners, Admins and the Doula it is about, by nobody else. Every other Doula on the birth reads the hours and who is covering. ([#3297](https://github.com/markgoho/doula-cloud/issues/3297), 2026-12-26; [#4358](https://github.com/markgoho/doula-cloud/issues/4358).)
- **Money.** `employment_type` is the one boundary. An Owner, an Admin and an employee Doula read Contract money and Invoice and payment history, an employee Doula for every Client, on her care or not (#3231, 2026-12-12); the confined contractor reads only her own agreed fee, and, on her Engagements, each Invoice's dates and status with no money (#2094). The Credit balance and ledger are Owner and Admin only. An Owner, an Admin and an employee Doula read the rate card, and the confined contractor does not (#4389); an Owner or an Admin sets it. The confined contractor reads a Claim's dates, Visits and status, and none of its amounts (#4401).
- **Money writes.** Recording, reversing, voiding and writing off by-hand money: Owner and Admin. Changing an established billing mode: Owner only. Raising an Invoice: any role, with the attaching-write reach test, at the amount on the Contract.
- **Visits.** Naming a colleague on a Visit: Owner and Admin. A Doula names only herself.
- **Enforcement.** Every GET mounts through `GatedRouter` with a role declaration; an Engagement write goes through `staffauth.AttachingWrite`; a read whose shape varies by role takes the `Reader` that `staffauth.Middleware` resolved, through `staffauth.ReaderFrom(ctx)` (the body below names the older `ResolveReader`, since removed).
- **Provisional.** The employee's ambient write default ([#243](https://github.com/markgoho/doula-cloud/issues/243), [#244](https://github.com/markgoho/doula-cloud/issues/244)).

## Amendments

In the order they landed. Some are written into the section they change, and some are sections of their own at the end.

- [#267](https://github.com/markgoho/doula-cloud/issues/267): an Admin reads Stripe Connect state. In [The read table](#the-read-table--five-columns-superseding-adr-0006s-four).
- [#270](https://github.com/markgoho/doula-cloud/issues/270), [#271](https://github.com/markgoho/doula-cloud/issues/271): whether the Practice can raise an Invoice, and billing mode, are rows of their own. In [The read table](#the-read-table--five-columns-superseding-adr-0006s-four).
- [#271](https://github.com/markgoho/doula-cloud/issues/271), [#947](https://github.com/markgoho/doula-cloud/issues/947), [#945](https://github.com/markgoho/doula-cloud/issues/945): the money writes and the reach test on raising an Invoice. In [Recording a Payment, voiding, writing off, and changing billing mode](#recording-a-payment-voiding-writing-off-and-changing-billing-mode).
- [#268](https://github.com/markgoho/doula-cloud/issues/268), [#914](https://github.com/markgoho/doula-cloud/issues/914): who may name whom on a Visit, through one shared helper. In [Who may assign a Visit to whom](#who-may-assign-a-visit-to-whom).
- [#282](https://github.com/markgoho/doula-cloud/issues/282): [a Client's money is not hidden from the people inside the business](#amendment-a-clients-money-is-not-hidden-from-the-people-inside-the-business).
- [#1515](https://github.com/markgoho/doula-cloud/issues/1515): [a third path writes a granted attachment, the Doula named when the Engagement starts](#amendment-a-third-path-writes-a-granted-attachment-the-doula-named-when-the-engagement-starts), and a fourth, *Put me on this Engagement*.
- [#1625](https://github.com/markgoho/doula-cloud/issues/1625): [an Owner or an Admin may be a contractor, and the Offer rule is for the contractor who holds neither role](#amendment-an-owner-or-an-admin-may-be-a-contractor-and-the-offer-rule-is-for-the-contractor-who-holds-neither-role).
- [#2094](https://github.com/markgoho/doula-cloud/issues/2094), 2026-10-26: [a contractor reads each Invoice's date and status, never its money](#amendment-a-contractor-reads-each-invoices-date-and-status-never-its-money).
- [#2230](https://github.com/markgoho/doula-cloud/issues/2230), 2026-10-31: [a fifth writer, an Owner or an Admin puts a named Doula on an Engagement](#amendment-a-fifth-writer-an-owner-or-an-admin-puts-a-named-doula-on-an-engagement).
- [#2383](https://github.com/markgoho/doula-cloud/issues/2383), 2026-10-31: an accepted Offer keeps its due month on her own inbox, narrowing #230. In [`engagement_offers` — new table](#engagement_offers--new-table).
- [#3328](https://github.com/markgoho/doula-cloud/issues/3328), 2026-12-22: a declined Offer may carry a reason, reversing #229's "no reason field". In [`engagement_offers` — new table](#engagement_offers--new-table).
- [#2933](https://github.com/markgoho/doula-cloud/issues/2933), 2026-11-14: [a Staff member's own phone number, and who may read it](#amendment-a-staff-members-own-phone-number-is-read-only-within-reach).
- [#3231](https://github.com/markgoho/doula-cloud/issues/3231), 2026-12-12: [an employed Doula reads what every Client owes, on her care or not](#amendment-an-employed-doula-reads-what-every-client-owes-on-her-care-or-not).
- [#4289](https://github.com/markgoho/doula-cloud/issues/4289), 2026-12-23: [the family can pick their Doula, and Staff book one](#amendment-the-family-can-pick-their-doula-and-staff-book-one).

- [#4389](https://github.com/markgoho/doula-cloud/issues/4389), 2026-12-23: [a contractor does not read the rate card](#amendment-a-contractor-does-not-read-the-rate-card).
- [#4401](https://github.com/markgoho/doula-cloud/issues/4401), 2026-12-23: [a contractor reads a Claim's dates and status, never its money](#amendment-a-contractor-reads-a-claims-dates-and-status-never-its-money).
- [#4358](https://github.com/markgoho/doula-cloud/issues/4358), 2026-12-23: [a Doula drops out by asking, and an Owner or an Admin answers](#amendment-a-doula-drops-out-by-asking-and-an-owner-or-an-admin-answers).
- [#3297](https://github.com/markgoho/doula-cloud/issues/3297), 2026-12-26: [a reason for time away is for Owners, Admins and the Doula who is away](#amendment-a-reason-for-time-away-is-for-owners-admins-and-the-doula-who-is-away).

Supersedes [ADR-0006](0006-read-follows-the-role.md)'s read table. ADR-0006 keeps its own argument — why read-follows-write and one-practice-one-view both lost, and why the Staff roster and Templates cells fall where they do — and gains a pointer to this document. Only its table is superseded.

This ADR was chartered as ADR-0007 on the wayfinder map [Who a Staff member is to a Practice, and which work is theirs](https://github.com/markgoho/doula-cloud/issues/225) and its tickets. It is numbered 0008 because [ADR-0007](0007-connect-account-state-is-two-capabilities-and-a-requirements-list.md) was committed first, for the Stripe Connect account model, while this map's tickets were still open. Every reference inside those tickets to "ADR-0007" means this document.

It collects six closed decisions — [#226](https://github.com/markgoho/doula-cloud/issues/226), [#227](https://github.com/markgoho/doula-cloud/issues/227), [#228](https://github.com/markgoho/doula-cloud/issues/228), [#229](https://github.com/markgoho/doula-cloud/issues/229), [#230](https://github.com/markgoho/doula-cloud/issues/230), [#231](https://github.com/markgoho/doula-cloud/issues/231) — into one buildable model. Nothing in the model sections below is decided here; each is traceable to its ticket. The concrete schema fills gaps those tickets deliberately left for this document, and is marked where it does.

## The model, in one pass

A **Staff** person is one row however many Practices they work at. What they are to one Practice is a **Membership**: the roles they hold, and an **Employment type** (`employee` or `contractor`) that is not a role — a role says what a person *does*, employment type says what they *are to the business*. Joining is an **Invitation**, mailed to an address, redeemed once, expiring, revocable.

Employment type governs one thing: whether a Doula's Membership carries an *ambient* grant over the whole Practice, or nothing at all. An `employee` Doula reads and writes every Engagement; a `contractor` reads and writes only what she is **attached** to. Attachment is a separate fact from Membership — a row per (Engagement, Doula) — and it has two origins: **accrued** (she did something herself) and **granted** (someone decided she is on it). Only a granted attachment reaches; an accrued one is a record of work, never a key. An **Offer** is how a contractor's attachment is granted through her own agreement — she accepts or declines, and acceptance mints the granted attachment. An employee may also be offered work, for the claim rather than the reach: she already has the reach.

An Offer may reach someone who is not Staff at all yet, carrying an Invitation, so one link joins her to the Practice and puts the job in front of her at once — and she must be able to read enough to decide before she has an account.

## Concrete schema

Every table and enum below is new or changed by this model. `amount_cents`, `gen_random_uuid()` defaults, and `timestamptz NOT NULL DEFAULT now()` audit columns follow this repo's existing conventions (`00024_invoices.sql`, `00007_visit.sql`). RLS on every new table with no `practice_id` column follows the `EXISTS` subquery shape `visits_practice_visibility` already sets (`00007_visit.sql`).

### `staff` — one line changes

```sql
ALTER TABLE staff ALTER COLUMN identity_uid SET NOT NULL;
```

`UNIQUE` already held (`00002_practice_staff_tenancy.sql:21`) and was never the bug ([#226](https://github.com/markgoho/doula-cloud/issues/226)). It returns to `NOT NULL` because the pending, identity-less row this nullability existed for no longer exists once `practice_invitations` replaces it below.

### `practice_role` — the rename, independent of everything else

```sql
ALTER TYPE practice_role RENAME VALUE 'office_manager' TO 'admin';
```

Settled as a word only, while charting this map. `employment_type` living in its own enum ([#227](https://github.com/markgoho/doula-cloud/issues/227)) means this statement touches nothing else here and can migrate on its own schedule.

### `employment_type` — new enum, new column

```sql
CREATE TYPE employment_type AS ENUM ('employee', 'contractor');

ALTER TABLE practice_memberships
    ADD COLUMN employment_type employment_type NOT NULL;
```

Every Membership carries one, the founding Owner's included ([#227](https://github.com/markgoho/doula-cloud/issues/227)). `NOT NULL` is free: [#226](https://github.com/markgoho/doula-cloud/issues/226) already removes the half-formed membership this nullability would have needed to accommodate.

### `practice_invitations` — new table

```sql
CREATE TYPE invitation_status AS ENUM ('pending', 'accepted', 'revoked', 'expired');

CREATE TABLE practice_invitations (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id      uuid NOT NULL REFERENCES practices (id),
    address          text NOT NULL,
    roles            practice_role[] NOT NULL,
    employment_type  employment_type NOT NULL,
    token_digest     text NOT NULL,
    status           invitation_status NOT NULL DEFAULT 'pending',
    invited_by       uuid NOT NULL REFERENCES staff (id),
    created_at       timestamptz NOT NULL DEFAULT now(),
    expires_at       timestamptz NOT NULL,
    revoked_by       uuid REFERENCES staff (id),
    revoked_at       timestamptz,
    accepted_staff_id uuid REFERENCES staff (id)
);
```

`token_digest` is a SHA-256 digest, following the precedent `00028_sessions.sql:9-11` set for the same reason: a leaked read of this table hands nobody a usable credential. Default expiry is 7 days ([#226](https://github.com/markgoho/doula-cloud/issues/226)). `roles` and `employment_type` ride the Invitation, not a later `PATCH` — RA-G8's zero-role membership stays abolished. `accepted_staff_id` is filled at accept, whether it resolves to a brand-new `staff` row or an existing one who already has an account.

No `staff` row exists at invite time. `InviteHandler`'s current insert (`api/internal/staffauth/invite.go:58`) and the three RLS policies it depends on (`00004:42-85`) are replaced, not extended.

`authn.VerifiedToken` gains the email claim ([#226](https://github.com/markgoho/doula-cloud/issues/226)). It was deliberately held to identity alone — "Identity Platform provides identity only -- no custom claims" (`authn.go:229-236`) — and accept must compare the caller's verified address against `practice_invitations.address`, so the interface widens on purpose. The Firebase token already carries `email`; only the Go interface changes.

### `engagement_attachments` — new table

```sql
CREATE TYPE attachment_origin AS ENUM ('accrued', 'granted');

CREATE TABLE engagement_attachments (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    engagement_id   uuid NOT NULL REFERENCES engagements (id),
    staff_id        uuid NOT NULL REFERENCES staff (id),
    origin          attachment_origin NOT NULL,
    attached_by     uuid NOT NULL REFERENCES staff (id),
    attached_at     timestamptz NOT NULL DEFAULT now(),
    ended_at        timestamptz,
    ended_by        uuid REFERENCES staff (id),
    fee_amount_cents bigint,
    fee_terms       text
);

CREATE UNIQUE INDEX engagement_attachments_one_open
    ON engagement_attachments (engagement_id, staff_id)
    WHERE ended_at IS NULL;
```

Shape settled by [#228](https://github.com/markgoho/doula-cloud/issues/228): universal, several per Engagement, Doula-only, `origin` upgrades `accrued` → `granted` and never the reverse, `attached_by` equals `staff_id` when accrued. Ending is `ended_at`, never a delete, on four triggers — she drops out, the Practice takes her off, the Engagement completes, or her Membership ends.

`fee_amount_cents` and `fee_terms` are this document's own addition: #228 left the fee unplaced, pending the Offer ticket's answer to whether acceptance *creates* an attachment or *is* one ([#228](https://github.com/markgoho/doula-cloud/issues/228)). #229 answered "creates", with the fee "copied onto the Attachment at acceptance, so nothing can later rewrite what she agreed to." `GLOSSARY.md`'s **Attachment** entry already states this; the columns here are what makes it real. Both are `NULL` for an accrued attachment and for any granted attachment opened without an Offer (an Admin naming an employee on a Visit).

### `engagement_offers` — new table

```sql
CREATE TYPE offer_state AS ENUM
    ('offered', 'accepted', 'declined', 'withdrawn', 'superseded', 'expired');

CREATE TABLE engagement_offers (
    id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    engagement_id         uuid NOT NULL REFERENCES engagements (id),
    staff_id              uuid REFERENCES staff (id),
    invitation_id         uuid REFERENCES practice_invitations (id),
    employment_type       employment_type NOT NULL,
    amount_cents          bigint,
    terms                 text,
    client_first_initial  text NOT NULL,
    client_area           text NOT NULL,
    due_date              date NOT NULL,
    state                 offer_state NOT NULL DEFAULT 'offered',
    offered_by            uuid NOT NULL REFERENCES staff (id),
    offered_at            timestamptz NOT NULL DEFAULT now(),
    expires_at            timestamptz NOT NULL,
    decided_at            timestamptz,
    decided_by            uuid REFERENCES staff (id),
    access_code_digest    text,
    access_code_sent_at   timestamptz,

    CONSTRAINT offer_target_named
        CHECK (staff_id IS NOT NULL OR invitation_id IS NOT NULL),
    CONSTRAINT offer_fee_matches_employment_type
        CHECK (
            (employment_type = 'contractor' AND amount_cents IS NOT NULL)
            OR (employment_type = 'employee' AND amount_cents IS NULL)
        )
);

CREATE UNIQUE INDEX engagement_offers_one_open_per_staff
    ON engagement_offers (engagement_id, staff_id)
    WHERE state = 'offered' AND staff_id IS NOT NULL;

CREATE UNIQUE INDEX engagement_offers_one_open_per_invitation
    ON engagement_offers (engagement_id, invitation_id)
    WHERE state = 'offered' AND invitation_id IS NOT NULL;
```

The state set, the fan-out-with-first-yes-wins rule the two partial indexes only half enforce (the accept handler owns the race — see Mechanism), the six-state lifecycle, `expires_at` defaulting to 7 days, and completion closing every open Offer as `withdrawn` are all [#229](https://github.com/markgoho/doula-cloud/issues/229). The four decidable facts — Client first initial, general area, exact due date, fee — and their exemption from Contract or Client joins (they are typed into the Offer at send, a copy, not a view) are [#230](https://github.com/markgoho/doula-cloud/issues/230). The Offer is *never* refreshed after it is sent; a changed fact means withdraw and re-offer.

**Amended 2026-10-31 on [#2383](https://github.com/markgoho/doula-cloud/issues/2383): an accepted Offer keeps its due month on her own inbox.** #230 stops serving the three Client fields the moment an Offer leaves `offered`, however it ends, so a stale Offer is not a stranger's due date in her history. #230's reasoning did not separate an accepted Offer, which is a Client she worked for. The founder decided that an accepted Offer, read from the Doula's own inbox, carries the due date's year and month (`dueMonth`, "Due Feb 2027"), so a contractor whose Attachment has ended can still tell which birth a fee and a payment belong to. It is the least identifying fact that tells two births apart: no name, initial or area comes back. A declined, withdrawn, superseded or expired Offer keeps nothing, the pre-account read is unchanged, and the Practice-side list of an Engagement's Offers is unchanged. The month is derived at read time from `engagement_offers.due_date`, so it is erased exactly when that column is.

**Amended 2026-12-23 on [#4503](https://github.com/markgoho/doula-cloud/issues/4503): an accepted Offer names its Client while the work is hers.** A contractor could not tell their own accepted work apart by a due month and a fee. The inbox read now carries the Client's full name on an accepted Offer, only for the person who accepted and only while they hold a granted Attachment on the Engagement, and never once the Client is merged or erased. It is read live from the Client record, not copied onto the Offer. An open, available, declined, withdrawn, superseded or expired Offer carries no name, and nor does an accepted one whose Attachment has ended; that one keeps the due month alone.

**Amended 2026-12-22 on [#3328](https://github.com/markgoho/doula-cloud/issues/3328): a declined Offer may carry a reason.** [#229](https://github.com/markgoho/doula-cloud/issues/229) settled that a decline has no reason field, because a prompt to explain a refusal puts pressure on an outsider. #3328 asks for one, shown to the Staff who sent the Offer. What #229 protects still holds: the field is optional and says so, and a decline with nothing in it is the same one press, from her inbox and from the emailed link.

- **Stored** in `engagement_offers.decline_reason`, at most 500 characters, on a declined Offer only. A repeated decline keeps the first reason.
- **Read** by an Owner and an Admin, on the Engagement's Offers and in its Activity. No other Doula reads it, and her own inbox does not serve it back.
- **Erased** with the Client. It is free text and can name her, so Client erasure and Practice Deletion empty it, and an Offer whose Client is already erased takes no new one. The Activity entry reads the reason from the Offer and holds no copy, because an entry is never edited.

This document makes the following calls, not made in either ticket:

- **`staff_id` and `invitation_id` are both nullable, exactly one is required.** An Offer to an existing Doula membership sets `staff_id` at creation. An Offer to an email address sets `invitation_id` at creation and `staff_id` stays `NULL` until the Invitation is accepted and the accept handler back-fills it — the read and accept paths below never need to wait on that backfill, since both key off `invitation_id` until it happens.
- **`employment_type` is snapshotted onto the Offer**, not read live off the target's Membership (which may not exist yet for the email path). This is what lets the fee `CHECK` constraint run entirely inside the row, and it matches [#230](https://github.com/markgoho/doula-cloud/issues/230)'s "the Offer is a copy" principle rather than being an exception to it.
- **`due_date`, `client_area`, and `client_first_initial` are typed in by the sender at send time**, not derived from any Engagement or Client column. `engagements` carries no due date ([#229](https://github.com/markgoho/doula-cloud/issues/229) cites `00005_client_engagement.sql:11`), and [#230](https://github.com/markgoho/doula-cloud/issues/230)'s "as the Client gave it" is Renata transcribing what she was told, the same way `terms` is her own words. `client_first_initial` may be pre-filled from `clients.name` in the UI, but the column holds what was actually sent, immutably.
- **`decided_by` is `NULL` exactly once: the system-driven `withdrawn` on Engagement completion.** Every other terminal state — a real decline, a real withdrawal, a supersession the accept handler writes, an expiry job — names the staff member or the process that caused it, except completion's cascade, which by construction has no human actor at the moment it fires. This is the one row where `CLAUDE.md`'s audit-trail expectation is satisfied by "no actor" being the true, recorded answer rather than by a synthetic system account. A build session must not invent a system `staff` row to avoid a `NULL` here — that would misrecord a human action that did not happen.

  **Amended by the build ([#317](https://github.com/markgoho/doula-cloud/issues/317)): three states, not one.** The rule above survives; "exactly once" does not. Two more terminal states turn out to have no human actor either, and both are recorded the same way rather than given a fabricated one:

  - **A pre-account decline.** [#230](https://github.com/markgoho/doula-cloud/issues/230)'s reader has no `staff` row yet — that is the whole point of the token-plus-code read — so there is nobody to name. Declining must not require joining a Practice in order to say no to it, so the decline is recorded with `decided_at` set and `decided_by NULL`. The audit answer is the row itself: the Invitation it names and the moment it was decided identify the holder of a mailed token and a mailed code.
  - **Expiry.** This document's own text already granted "an expiry job" the alternative of naming *the process* rather than a person; with no such job built (expiry flips on the way past, at read and decision time, following `acceptInvite`'s precedent), there is no process to name either. `decided_at` records when it was found stale; `decided_by` stays `NULL`.

  What has not changed is the prohibition: no synthetic `staff` row, in any of the three cases.
- **`access_code_digest` and `access_code_sent_at` are populated only when `invitation_id IS NOT NULL`.** They hold the SHA-256 digest of the six-digit code [#230](https://github.com/markgoho/doula-cloud/issues/230) requires before the pre-account Offer read opens, mailed to the Invitation's address. An existing Staff member's Offer needs no code: she reads it through her session, and identity is already proven the ordinary way.

RLS on both new tables is a single `ALL`-command `EXISTS` policy against `engagements`, the same shape `visits_practice_visibility` and `engagement_attachments` use — no chicken-and-egg case, since both are always created under an Engagement that already exists.

## The read table — five columns, superseding ADR-0006's four

Inside one Practice, RLS-fenced as ADR-0006 already established.

| | Owner | Admin | Doula (employee) | Doula (contractor) | Doula — offered, not accepted |
| --- | --- | --- | --- | --- | --- |
| Engagements, Visits, Messages | all | all | all at the Practice | only those she is attached to | ✗ |
| Plan Instances — Care Plan and Birth Plan | ✓ | ✓ | ✓ | on her Engagements | ✗ |
| Contract — scope (Visit counts, dates, on-call terms) | ✓ | ✓ | ✓ | on her Engagements | ✗ — whatever the Practice wrote into the Offer's `terms` |
| Contract — money, and Invoice history | ✓ | ✓ | **✓ — amended on [#282](https://github.com/markgoho/doula-cloud/issues/282); was ✗** | **her own agreed fee only, on her Engagements — never the Practice's price** | ✗ |
| Plan Template and Contract Template | ✓ | ✓ | ✓ | ✓ | ✗ |
| Credit balance and ledger | ✓ | ✓ | ✗ | ✗ | ✗ |
| Stripe Connect state — the status enum and capability flags, never the details Stripe holds | ✓ | ✓ | ✗ | ✗ | ✗ |
| Whether the Practice can raise an Invoice at all — a plain boolean fact, never Stripe's account detail | all | all | all at the Practice | on her Engagements | ✗ |
| Billing mode — Stripe or by hand | all | all | all at the Practice | on her Engagements | ✗ |
| Staff roster | ✓ | ✓ | ✗ | ✗ | ✗ |
| Her own Offer row | — | — | — | — | Client first initial, general area, exact due date, her fee, free-text terms |

Two changes from ADR-0006's table, both corrections recorded on [#230](https://github.com/markgoho/doula-cloud/issues/230) rather than re-argued here:

- **On-call terms are not a structured field anywhere in the model.** ADR-0006's own prose named them as something a contractor reads; they live in free-text `terms` on the Contract and on the Offer, never a schema field, because the product has never seen a structured shape for them.
- **The accepted contractor's Contract-money cell narrows.** ADR-0006 gave her "the Contract's money and Invoice history" because "she is negotiating it." The negotiation moved onto the Offer's `amount_cents` ([#229](https://github.com/markgoho/doula-cloud/issues/229)), so the rule is now general: a contractor reads the price *she* is paid, offered or accepted, and never what the Practice charges the Client. Two different facts that both look like "the price."

**The fifth column is additive, not a ceiling.** A person reads the union of what each state she holds grants — employment type grants the ambient set or nothing, each granted attachment grants its own Engagement, an open Offer grants exactly one Offer row. A contractor who already holds other attachments, or who is already Staff and reads Templates by virtue of being Staff at all, loses none of that by also holding an open Offer. And a fifth-column ✗ is not a ceiling on an **employee** holding an open Offer either — she already reads and writes everything; the Offer settles her claim and nothing else ([#229](https://github.com/markgoho/doula-cloud/issues/229), [#230](https://github.com/markgoho/doula-cloud/issues/230)).

**Stripe Connect state was added later**, on [#267](https://github.com/markgoho/doula-cloud/issues/267), and it is a placement rather than a new argument. The row sits with Invoice history and the Credit ledger because it is the same kind of fact: the state of the rail those Invoices are paid on. `GLOSSARY.md` defines an Admin as covering the business side of a Practice — Clients, Contracts, Invoices and scheduling — so an Admin who cannot see that Stripe is refusing payouts cannot do the job the glossary gives her, which is the reason ADR-0006 already used to widen the roster cell to Admin. A Doula keeps ✗ under the same standard the table applies everywhere else: no journey has given her a reason to need it, and the three walks that raised this filed her seeing it as the gap. What the row covers is the status enum, the two capability flags, and Stripe's own machine-readable list of the field paths it is still waiting on (`configuration.merchant.mcc` and the like) — the DTO ships the paths, and the screen renders only how many there are, because a path names nothing a person recognizes. Never the values behind them: those live at Stripe and never reach DoulaCloud. Reading widens to Admin; starting or resuming hosted onboarding stays the Owner's alone.

**Whether the Practice can raise an Invoice at all was added on [#270](https://github.com/markgoho/doula-cloud/issues/270), and it is a second row rather than a widening of Stripe Connect state's.** They read as the same fact until tested the way #267 itself tests every row: who needs it and why. Stripe Connect state carries a requirements count about the Owner's own identity documents — an errand, and one only an Owner or Admin has a reason to read. This row carries nothing about anybody: it is a plain yes/no a Doula meets the moment she opens the Invoice section on an Engagement she may already see, the same row every other Engagement-scoped fact above it follows (Engagements/Visits/Messages, Plan Instances, Contract scope). Gating it to Owner/Admin would not protect anything Stripe holds — the boolean carries none of Stripe's own account detail — it would only reproduce DW-G2, the exact confusion #270 exists to remove, one level down: a Doula meeting a raw permission refusal in place of the fact that nobody has connected Stripe yet.

**Amended on [#271](https://github.com/markgoho/doula-cloud/issues/271): "whether the Practice can raise an Invoice at all" stopped being a standing fact about Stripe alone.** #270's own row read as though a Practice Owner always has to connect Stripe before an Invoice can be sent — true when Stripe was the only rail. #271 gives a Practice a second one: billing by hand, which raises an Invoice with no Connect account, no card-payments capability, and no Client email requirement at all. The row above keeps its meaning (can *this* Invoice be raised, on whichever rail governs it) but is no longer read alongside an implicit "and that always means Stripe."

**Billing mode is the new row #271 adds, and it is a third row rather than a widening of either fact above it.** It is not Stripe Connect state (no requirements count, no Owner errand) and it is not "can this Practice raise an Invoice at all" (a Practice with no chosen mode yet still cannot raise one, the same ✗ an unconnected Stripe Practice gets — mode and capability are two different gates that happen to block the same button). It reads exactly like its neighbor: all Staff, because a Doula meets it the same way she meets #270's row, on the Invoice section of an Engagement she may already see. Writing it is not this row's concern — see the write table below, where the Owner-only "change an established mode" sits beside the one-time set that rides an Invoice-raise request itself, open to whichever Staff member happens to raise the Practice's first Invoice (not gated in this table at all, since it is a value carried on an otherwise-ungated write, not a read).

## The write table — new content; ADR-0006 covered reads only

| | Doula (employee) | Doula (contractor) |
| --- | --- | --- |
| Engagements, Visits, Messages, Plan Instances, Contract actions | every Engagement at the Practice | only those she is attached to |

### Recording a Payment, voiding, writing off, and changing billing mode

Added on [#271](https://github.com/markgoho/doula-cloud/issues/271) — the write table above has no row for a write on Invoice or Payment money at all, and this closes that gap. The reasoning mirrors the read table's own Contract-money row rather than restating it: recording a Payment is closer in kind to reading Invoice money (ADR-0008's "Contract — money, and Invoice history" row, Owner and Admin only) than to raising an Invoice, which stays ungated by design (#68). A write gated more loosely than the read of the same data would be the harder position to defend, so recording a Payment, voiding a by-hand Invoice, and writing one off all sit with the read row that already narrows to Owner and Admin. Changing an already-established billing mode is the Owner's alone, by analogy to Connect onboarding (the row above this table, "starting or resuming hosted onboarding stays the Owner's alone"). A Doula, employed or contractor, never reaches any of the four — the same ✗ her Contract-money read row already carries.

**Raising an Invoice is the fifth row, added on [#947](https://github.com/markgoho/doula-cloud/issues/947).** It sits apart from the four above it: #282's own amendment already settled that raising stays ungated by role, per [#68](https://github.com/markgoho/doula-cloud/issues/68) — an Owner, an Admin, and a Doula of either employment type may all raise one, the same as any other Contract action. What #947 closes is reach, not role: the route carried no attaching-write test at all, so a contractor with no granted attachment could raise an Invoice on any Engagement at the Practice. It now carries the same reach test every other Engagement-scoped write does (`staffauth.AttachingWrite`) — an employee reaches every Engagement, a contractor only one she holds a granted attachment on. The amount an Invoice is raised for is no longer a figure any caller supplies: it is read straight off the Contract it bills (`contracts.amount_cents`, [#967](https://github.com/markgoho/doula-cloud/issues/967)), so it can never disagree with the signed Contract.

**Reversing a manually recorded Payment is the sixth row, added on [#945](https://github.com/markgoho/doula-cloud/issues/945).** Same seat as the first four — the same gate #271 already puts on recording a Payment, since undoing one is closer in kind to recording one than to anything ungated in this table. It reaches a by-hand Invoice only: a Stripe-backed Invoice's `paid_out_of_band` mark has no working Stripe-side undo (verified in the Sandbox — Stripe's own `detach_payment` call only detaches a PaymentIntent-backed payment, and `paid_out_of_band` creates a PaymentRecord-backed one instead), so that case is refused the same door void and write-off already use for a Stripe-backed Invoice.

| | Owner | Admin | Doula (employee) | Doula (contractor) |
| --- | --- | --- | --- | --- |
| Record a Payment against an open Invoice | ✓ | ✓ | ✗ | ✗ |
| Void a by-hand Invoice | ✓ | ✓ | ✗ | ✗ |
| Write off a by-hand Invoice | ✓ | ✓ | ✗ | ✗ |
| Reverse a manually recorded Payment against a by-hand Invoice | ✓ | ✓ | ✗ | ✗ |
| Change an already-established billing mode | ✓ | ✗ | ✗ | ✗ |
| Raise an Invoice | ✓ | ✓ | ✓ — every Engagement at the Practice | ✓ — only an Engagement she holds a granted attachment on |

### Who may assign a Visit to whom

Added on [#268](https://github.com/markgoho/doula-cloud/issues/268), which also closed [#274](https://github.com/markgoho/doula-cloud/issues/274). Assigning is a second axis on the Visit writes above: the table's two columns say *which Engagements* a Doula may write under, and this one says *whose name* may go on the Visit she writes.

| | Owner | Admin | Doula (employee) | Doula (contractor) |
| --- | --- | --- | --- | --- |
| Log a Visit for **herself** — create with no assignee, or reassign an existing Visit to her own id | ✓ if she also holds the Doula role | ✓ if she also holds the Doula role | ✓ | ✓, on her attached Engagements |
| Name a **colleague** on a Visit — at create, and at reassign | ✓ | ✓ | ✗ | ✗ |
| Set or clear a Visit's **date**, and write its **notes** | ✓ | ✓ | ✓ | ✓, on her attached Engagements |

Three things this settles, none of them a new argument:

- **Naming a colleague is scheduling, which is the Admin's job.** ADR-0006 widened the Staff-roster read to the Admin on exactly this reasoning — "booking a Visit means picking a Doula — an Admin who cannot read the roster cannot do the job the glossary gives her" — and `GLOSSARY.md`'s **Attachment** entry says an Admin may attach an employee directly, "naming her on a Visit is granted". Both statements were already true of the product's intent while the code refused her, which is the defect #274 recorded: the button rendered for her and then 403'd.
- **A plain Doula may name only herself.** She cannot read the Staff roster (the read table above keeps that cell ✗), so she has no list to pick a colleague from. Moving that cell is [#268](https://github.com/markgoho/doula-cloud/issues/268)'s recorded out-of-scope and stays "a cheap cell to move" once a journey asks for it.
- **An Owner or Admin who is not a Doula has no self to log**, so a create with no assignee is a refusal for her rather than a silent self-assignment. She names somebody, or she writes nothing.
- **"Herself" is the same rule at both moments.** Row one covers a reassign whose `staffId` is the caller's own id, not only a create with the field left out — `resolveAssignee` (`api/internal/visit/roles.go`) takes the self path on either, so a plain Doula may take a Visit at her Practice onto herself without holding the Owner-or-Admin cell row two needs. That is deliberate: taking work on is not the act row two guards, which is putting work on somebody else. Reaching the Engagement at all is still `AttachingWrite`'s check, and the Doula role is still required, so what she can do to herself here is exactly what she could already do by creating a Visit.

Setting a Visit's date carries no Doula requirement of its own, for the same reason its notes never did: both edit a Visit that already exists, and the only gate either needs is the one `AttachingWrite` already applies — may this caller reach this Engagement at all. Gating a reschedule on the Doula role refused the one person whose job scheduling is.

A named **employee** gets a granted attachment written explicitly, with the acting person recorded as who attached her. A named **contractor** who holds neither Owner nor Admin gets none: she may only be named at all if she already holds the open granted attachment her own acceptance of an Offer opened, so there is nothing left to grant. A named Doula who holds Owner or Admin is treated as the employee is, whatever her Employment type (the amendment on [#1625](https://github.com/markgoho/doula-cloud/issues/1625), below). Both are enforced in `api/internal/visit` by one helper the create and reassign paths share -- `resolveAssignee`, which decides who the Visit lands on and whether she is to be granted, and `grantAssignee`, the single guarded `staffauth.Grant` each handler calls after its own row write -- so the two moments of the one act cannot drift apart ([#914](https://github.com/markgoho/doula-cloud/issues/914)).

Settled on [#227](https://github.com/markgoho/doula-cloud/issues/227), opened as a real disagreement with the user's initial position (attached-only for every Doula) and closed in ADR-0006's favor on citation of its own 3am-coverage argument (`0006:65`). **This default is provisional**, named on [Questions for the pilot groups](https://github.com/markgoho/doula-cloud/issues/243) as subject to confirmation once a pilot agency states whether cover involves paperwork first. [#244](https://github.com/markgoho/doula-cloud/issues/244) is the open ticket asking whether a Practice may switch this default to attachment-required for everyone; this ADR's schema does not need to change for that answer, since the mechanism already asks "does she hold a granted attachment" and a Practice-level toggle only changes what the answer defaults to for an `employee`.

## Enforcement mechanism

Chosen by prototyping two rival shapes against real handlers on [#231](https://github.com/markgoho/doula-cloud/issues/231) (branch [`prototype/231-read-gate`](https://github.com/markgoho/doula-cloud/tree/prototype/231-read-gate), throwaway). **Both land, at different seams.**

**Mount seam — `GatedRouter`.** Every `GET` is mounted through `router.Get(pattern, roles, handler)`, which panics at startup if `roles` is empty — a forgotten declaration fails the binary before it serves a single request, not silently at request time. An endpoint that is genuinely open to any Staff member (none exist among today's rows, but the shape must allow one) declares `AnyStaff` explicitly, so a table walk over the route registry can tell "declared open" apart from "nobody declared anything." This is the `rlsguardrail`-shaped guardrail test ADR-0006 asked for: one table-driven test walking `Routes()`, asserting every entry carries a non-empty declaration — proved on the prototype against the real `billing.GetBalanceHandler` (Owner 200, Doula 403).

**The token-authenticated Offer read is the one route outside `staffauth` entirely** — [#230](https://github.com/markgoho/doula-cloud/issues/230)'s pre-account read, authenticated by the Invitation's token and the access code rather than a session. `GatedRouter` only reaches routes mounted behind `staffauth.Middleware`, so this route cannot be silently ungated by omission the way a forgotten role declaration is caught — it must be **declared exempt, by name**, in the same registry the guardrail test walks, so the test sees a deliberate entry rather than an absence. A build session must add this exemption in the same change that mounts the route; mounting it anywhere the registry does not see is exactly the failure mode this whole ticket exists to close.

**Query seam — `Reader` + typed views.** `staffauth.ResolveReader` is the only constructor of an unexported-field `Reader`, so a query function that requires one as a parameter cannot be called without having gone through role resolution. `contracts.ReadContract(reader, full)` returns one of two Go types — `ContractScope` or `ContractFull` — chosen by role, so an unredacted Contract record never leaves the `contracts` package unshaped. This is the only mechanism that solves the Contract's scope-without-money case, which `GatedRouter` alone cannot: a whole-endpoint yes/no cannot make one handler return two shapes of the same record. Proved on the prototype: Owner gets `ContractFull` with `price` reachable, Doula gets `ContractScope` with no `price` key present at all.

`Reader` has no registry of its own — nothing stops a brand-new endpoint querying the database directly instead of going through a `Reader`-gated accessor, and a guardrail test cannot verify "only one exported read accessor per gated type" without knowing every package's exports by name. `GatedRouter`'s startup panic is therefore the backstop that actually closes a forgotten endpoint; `Reader` is what a route reaches for once it is already inside the gate, whenever its response shape varies by role. Contract is the only case known today.

**A finding, not a build detail.** Shape B's Contract split needs money-vs-scope tagging on merge-field keys that does not exist anywhere today — `extractMergeFields` only parses `{{key}}` placeholders with no schema-level distinction between a money field and a scope field. The prototype hardcoded two demo keys (`price`, `total_due`). A real build needs that tagging to live somewhere real — a column on the Contract Template, or a naming convention the parser enforces — before the query seam can ship for Contract. ADR-0006's table did not anticipate this cost; it is new surface the read-gating mechanism itself creates.

**The write-side seam, from [#228](https://github.com/markgoho/doula-cloud/issues/228) and [#231](https://github.com/markgoho/doula-cloud/issues/231).** The same per-request facts a read gate needs — this request, this Engagement, this member's roles — are what an attach decision needs, so attaching is not a second hand-maintained list. A write endpoint under an Engagement attaches the acting Doula by default, `accrued`, with `attached_by` equal to her own `staff_id`, and **only** the acting Doula — an Owner or Admin acting on an Engagement is never attached by it, and a Doula merely *named* in a write's payload (an Admin scheduling her onto a Visit) is not the actor and does not accrue; that is a **granted** attachment, written explicitly by the Visit-create and Offer-accept handlers outside the seam. The seam must never mint `granted` by accident — that is the one rule that keeps [#227](https://github.com/markgoho/doula-cloud/issues/227)'s no-backfill promise and [#244](https://github.com/markgoho/doula-cloud/issues/244)'s future toggle from being silently defeated by a Doula's first write.

## Rejected alternatives

- **A pending `staff` row kept at invite time, re-pointed on accept** ([#226](https://github.com/markgoho/doula-cloud/issues/226)). Smaller delta, but makes `staff` permanently hold two different things — a person and an invitation to a person who may not exist yet — and a contractor at three Practices makes that conflation normal rather than transitional.
- **Requiring Identity Platform's own address-verification** on top of delivery-is- the-proof ([#226](https://github.com/markgoho/doula-cloud/issues/226)). Proves the same fact delivery already proved and puts a dead-end round trip in front of every joiner.
- **A boolean `is_contractor` column** ([#227](https://github.com/markgoho/doula-cloud/issues/227)). Contradicts ADR-0006's own named values and forecloses a third employment type for no saving.
- **Employment type meaningful only where roles include Doula** ([#227](https://github.com/markgoho/doula-cloud/issues/227)). Needs a nullable column and a read rule for the null state — the same trap the zero-role membership was abolished to avoid.
- **An employee reads all Engagements but writes only where attached** ([#227](https://github.com/markgoho/doula-cloud/issues/227)). Defensible, and rescues the 3am-coverage case more elegantly than the flat default chosen — pushed instead to the per-Practice setting [#244](https://github.com/markgoho/doula-cloud/issues/244) may build.
- **Backfilling attachments from logged activity on an employment-type flip** ([#227](https://github.com/markgoho/doula-cloud/issues/227)). Invents a second, implicit origin for an attachment and has to guess; an attachment nobody created is exactly what the audit-trail expectation exists to prevent. (Deferred, not rejected: prompting the Owner to pick on the flip, pre-ticked from her activity — produces ordinary `granted` attachments through the ordinary mechanism, needs nothing here.)
- **Attachment derived from any read, not only a write** ([#228](https://github.com/markgoho/doula-cloud/issues/228)). Within a month, every doula who had browsed would be attached to most Engagements, destroying the one question universal attachment exists to answer — who is actually on this birth.
- **A single `voided` state distinct from `ended`**, for a mistaken attachment ([#228](https://github.com/markgoho/doula-cloud/issues/228)). Deferred, not rejected — an attachment opened and closed the same afternoon reads as a correction for now; revisit if the pilot shows the record read closely enough for the difference to matter.
- **One row for Offer and Attachment together** ([#229](https://github.com/markgoho/doula-cloud/issues/229)). Fails against [#228](https://github.com/markgoho/doula-cloud/issues/228)'s shape: attachment also opens by accrual and by an Admin naming an employee, neither of which has an Offer, so a merged row either stands attachment up anyway for those origins or invents fake offers for employees nobody offered anything — and one row would have to carry `ended_at` and `declined`/`withdrawn`/`superseded`/`expired` at once.
- **Refusing to let an employee be offered work at all** ([#229](https://github.com/markgoho/doula-cloud/issues/229)). Argued on "acceptance grants an employee nothing," which assumed attachment is permission; [#228](https://github.com/markgoho/doula-cloud/issues/228) put permission third behind "my Engagements" and "who is on this birth," both worth as much to an employee as a contractor.
- **A cap on Offer fan-out** ([#229](https://github.com/markgoho/doula-cloud/issues/229)). Sharpened instead of capped — the real line is push (an Offer, addressed to her, that expires) versus pull (a list she browses for work nobody offered her); N Offers are still N Offers.
- **Countering an Offer's fee** ([#229](https://github.com/markgoho/doula-cloud/issues/229)). A counter is haggling; withdraw-and-reoffer records the same history and what offering-over-assignment protected was agreement, which accept/decline gives in full.
- **Membership-first, always — no Offer to a bare email address** ([#229](https://github.com/markgoho/doula-cloud/issues/229)). Overridden deliberately: pre-launch is exactly when to build the extra mile that gets more people onto DoulaCloud without the wait. The "second front door" objection is answered by the Offer carrying the same Invitation record, not a parallel one.
- **The fifth read column as a key** — an open Offer partially unlocking Engagement and Contract endpoints — instead of a copy ([#230](https://github.com/markgoho/doula-cloud/issues/230)). Would have created a partly-open state in the API for the first time, given every future `GET` author two things to remember instead of one, and handed [#231](https://github.com/markgoho/doula-cloud/issues/231) two rules to enforce instead of one self-contained record.
- **Refreshing the Offer's copy when the source changes, or prompting a one-click reissue** ([#230](https://github.com/markgoho/doula-cloud/issues/230)). The thin content barely moves in practice, and a fee that can change while she is reading it is exactly what the frozen, accepted-fee copy exists to prevent.
- **Confirming the recipient's address, or binding the read to the first browser that opens it**, in place of the emailed code ([#230](https://github.com/markgoho/doula-cloud/issues/230)). Address confirmation stops nothing a forwarded email doesn't already carry; browser binding stops the legitimate recipient as surely as it stops a forward — opened on her phone at 9am, unopenable on her laptop at lunch.
- **A `GatedRouter`-only mechanism, or a `Reader`-only mechanism** ([#231](https://github.com/markgoho/doula-cloud/issues/231)). Neither alone satisfies the ticket's own acceptance criteria: `GatedRouter` alone cannot express Contract's scope-without-money split; `Reader` alone has no registry a guardrail test can walk, so a brand-new endpoint can bypass it entirely and nothing notices.

## Open axes — named, not decided here

- **Whether a contractor's read *narrows* rather than stops when an Engagement completes** — keeping what she produced (her Visits, her Messages) while losing the live Client record. Live in [#228](https://github.com/markgoho/doula-cloud/issues/228) and explicitly not taken: it is a sixth read state with no column in either table above. If the pilot wants it, it is a new column, not a reinterpretation of "ended."
- **Whether an Admin may change a Membership's employment type**, as an Owner may. Left open pending the pilot ([#227](https://github.com/markgoho/doula-cloud/issues/227)). **Decided 2026-12-23 on [#4250](https://github.com/markgoho/doula-cloud/issues/4250)**: an Admin may, for anyone who is not an Owner ([ADR-0006's amendment](0006-read-follows-the-role.md#amendment-2026-12-23--an-admin-does-most-roster-work)).
- **The ambient-write default for an employee Doula is provisional**, pending [#243](https://github.com/markgoho/doula-cloud/issues/243) and [#244](https://github.com/markgoho/doula-cloud/issues/244) — see the write table above.
- **What a Credit is spent on**, and whether attachment changes it (TB-G3, live on another map).
- **Worker classification** — whether the law treats a contractor Doula as one, and who she invoices — raised on [#230](https://github.com/markgoho/doula-cloud/issues/230), researched on [#249](https://github.com/markgoho/doula-cloud/issues/249). Nothing in this model waits on it; the read and write rules are the same either way.

## Cost

ADR-0006 named its own cost as new read-gating surface: every read handler serving gated data needs a role check, and the checks are many and easy to forget. This model does not remove that cost; it adds three of its own.

**The mechanism now has a compile-time backstop** (`GatedRouter`'s startup panic), which converts "forgotten" from a silent production hole into a binary that will not start — a real reduction in the original cost, paid for by every `GET` needing a declared role list instead of an implicit one.

**The query seam has no such backstop.** `Reader`-gated typed views close the Contract case but rely on a per-package convention — one exported read accessor per gated type — that no test can verify without hand-maintained knowledge of every package's exports. A second gated-response case (if one appears) inherits this gap until a stronger test exists.

**The write side is gated for the first time.** ADR-0006 covered reads only; `employee` versus `contractor` writes and the attachment-minting seam are new surface with no precedent in this codebase to lean on, and the merge-field money-vs-scope tagging Contract's split needs does not exist yet either — both are real work this ADR's mechanism section names rather than discovers mid-build.

**The contractor cells of both tables are untestable until the migrations land.** `employment_type` is not a real column until the migration above runs, so the contractor and offered-not-accepted columns have no data to gate on. The Owner, Admin, and employee columns are expressible today; the rest of this document describes the target the build tickets bring the schema up to.

## Amendment: a Client's money is not hidden from the people inside the business

Added on [#282](https://github.com/markgoho/doula-cloud/issues/282), which asked which of this document's two tables governs a Contract's price. The read table said money is Owner and Admin only; the write table's "Contract actions" row said an employed Doula may take every Contract action, pricing included. The answer is neither. The premise both tables share is what was wrong.

**Why the split could not work.** It existed to keep a Contract's price away from an employed Doula. A Practice's rates are its own published prices, not a Client's private fact — the same reason the read table already gives every Doula the Contract Template, which holds no person's information. So a Doula reads the rate card, and from a rate and an Engagement's kind she infers the price anyway. (The rate card was closed to a contractor on [#4389](#amendment-a-contractor-does-not-read-the-rate-card).) Every piece of machinery holding the split up generated a further problem rather than closing one: the `money_` key convention leaked on any Practice that named its price field the obvious way ([#864](https://github.com/markgoho/doula-cloud/issues/864)), and the Invoice read gate left a Doula raising bills she could not see and could duplicate ([#947](https://github.com/markgoho/doula-cloud/issues/947)).

**The rule.** `employment_type` is the boundary, and the only one. An employee is inside the business and reads what the Practice charges its Clients. A contractor is a separate business the Practice hires: she reads her own agreed fee and never the Practice's price, because the difference between those two numbers is the Practice's margin on her own labor — a negotiating position, not a care fact.

| | Owner | Admin | Doula (employee) | Doula (contractor) |
| --- | --- | --- | --- | --- |
| Contract — money | ✓ | ✓ | ✓ | ✗ — her own agreed fee only |
| Invoice and payment history | ✓ | ✓ | ✓ | ✗ — her own agreed fee only |
| Money entries in the activity ledger (ADR-0022) | ✓ | ✓ | ✓ | ✗ |
| The Practice's rate card | ✓ | ✓ | ✓ | ✗ — amended on [#4389](#amendment-a-contractor-does-not-read-the-rate-card); was ✓ |
| Credit balance and ledger — what the Practice pays DoulaCloud | ✓ | ✓ | ✗ | ✗ |

The Credit row is unchanged and stays where it was. It is a different kind of money: the Practice's own vendor cost, not a Client's bill.

**Named exit condition.** The contractor narrowing stands while it costs exactly one boundary, drawn where `employment_type` already draws one. If it begins to require per-field or per-record classification again, it goes, and a contractor reads money like everyone else. This is a condition rather than a preference — whoever meets it should act on it without reopening the argument.

**The write table is unchanged, and its Contract row narrows.** Reading a number and being allowed to set one are different things. "Contract actions" in the write table above means non-money Contract actions; the money write moves up a level, to the rate card, which only an Owner or an Admin sets. Recording a Payment, voiding and writing off a by-hand Invoice, and changing billing mode all keep the rows the #271 table gave them — their reasoning cited the read row this amendment moves, but their outcome is a write rule, and a Doula still may not perform any of the four. Raising an Invoice stays ungated by role, per #68; it gains the attaching-write reach test it never carried.

**Money stops being a merge field.** The mechanism section below records money-vs-scope tagging on merge-field keys as new surface that does not exist. That finding is corrected twice over. It did exist by the time #282 was grilled, as the `money_` key-name convention at `api/internal/contracts/contract_view.go` — and this amendment removes the need for it. A Practice sets standard rates; a Contract snapshots the rate in force into a real column; the price placeholder becomes a reserved name the product resolves, the way `client_name` and `practice_name` already are. Every merge field a Practice invents is scope by definition, so no key a Practice can type carries a price anywhere. `ContractScope`, `ContractFull` and `isMoneyMergeFieldKey` are deleted rather than repaired, and the query seam's un-backstopped convention — named as a cost below — loses its only Contract case.

**Built in two steps, not one.** [#969](https://github.com/markgoho/doula-cloud/issues/969) did the read-boundary half above — the corrected table, `ContractScope`/`ContractFull`/ `ReadContract`/`isMoneyMergeFieldKey` deleted, and every route this table governs (Invoice history, the Practice-wide Invoice book, the signed Contract PDF, and `client.shapeOpenEngagement`'s rollup) keying on `!reader.IsAmbientContractor()` rather than `reader.IsOwnerOrAdmin()`. It could not also make money stop being a merge field: that needs the rate card and the Contract's real amount column, which is [#966](https://github.com/markgoho/doula-cloud/issues/966) (built) and [#967](https://github.com/markgoho/doula-cloud/issues/967) (not yet). Until #967 lands, a Contract's price is still whatever a Practice typed into its Template prose, so a contractor on a granted attachment — no longer filtered by the deleted convention — reads this Contract's merge field values unfiltered, including a price if the Template names one. #282's own named exit condition accepts exactly this cost rather than resurrecting the query seam to avoid it; #967's column is what closes it for good.

**Provisional, pending [#243](https://github.com/markgoho/doula-cloud/issues/243).** One rate per Engagement kind rather than tiers; postpartum as a package rather than hourly; and an employed Doula sending her own Client's Contract. The last is the same ambient-write default this document already marks provisional.

## Amendment: a third path writes a granted attachment, the Doula named when the Engagement starts

Added on [#1515](https://github.com/markgoho/doula-cloud/issues/1515) on 2026-10-01. The mechanism section says a granted attachment is "written explicitly by the Visit-create and Offer-accept handlers outside the seam". There is now a third writer: approval of an **Engagement Request** that names an employee Doula ([ADR-0017](0017-twelve-columns-a-practice-defined-layer-and-an-engagement-that-is-asked-for.md), amended on the same ticket). It calls the same `staffauth.Grant`, in the transaction that creates the Engagement, with `attached_by` the approver and both fee columns `NULL`.

Nothing else in this document changes, and three of its rules are what shaped the path:

- **An Owner or Admin acting on an Engagement is still never attached by it.** A founder who holds Owner, Admin and Doula does not accrue, and this path does not make her. She is attached because the Request named her, which is someone deciding she is on it, the definition of granted.
- **A contractor is still attached only by her own acceptance of an Offer.** The Request cannot name her. This is the contractor who holds neither Owner nor Admin; the amendment on [#1625](https://github.com/markgoho/doula-cloud/issues/1625), below, says why a Doula who holds one of those roles is named as an employee is.
- **Nobody offers herself work.** An Offer is one person asking another. The *Someone already at this practice* list on an Engagement's Offers stops showing the person who is sending the Offer.

The read table is untouched: an employee's reach never depended on an attachment, so naming her changes the claim and the On-call window, never what she can open. The builds are [#1596](https://github.com/markgoho/doula-cloud/issues/1596) for the third path and [#1598](https://github.com/markgoho/doula-cloud/issues/1598) for the Offer list.

**A fourth writer: an employee Doula puts herself on an Engagement.** Decided on the same ticket. Refusing an Offer to herself removes a path that existed, and the one it left was to log a Visit naming herself. A Visit is a record of care and is not how a person claims a birth, and a birth Doula can have no Visit to record for weeks while she must be on call. So an Engagement carries a control, *Put me on this Engagement*, for an **employee** Doula who holds no open **granted** attachment on it, an Owner or Admin who also holds the Doula role included. An open **accrued** attachment does not take the control away: it is a record of work and never a key, no screen calls its holder the Doula, and the press upgrades that row to granted in place ([#1627](https://github.com/markgoho/doula-cloud/issues/1627)). It writes a granted attachment through the same `staffauth.Grant`, with `attached_by` her own `staff_id` and both fee columns `NULL`. It is granted and not accrued because she decided it; she has done no work yet. A contractor who holds neither Owner nor Admin never has it, for the reason she is never named on a Request, and an Owner or Admin with no Doula role never has it, because attachment is for Doulas only. An Owner or an Admin who is a contractor Doula has it (the amendment on [#1625](https://github.com/markgoho/doula-cloud/issues/1625), below). The case it serves is an agency Owner who started an Engagement with no Doula on it and then takes the birth herself. The build is [#1598](https://github.com/markgoho/doula-cloud/issues/1598).

## Amendment: an Owner or an Admin may be a contractor, and the Offer rule is for the contractor who holds neither role

Added on [#1625](https://github.com/markgoho/doula-cloud/issues/1625) on 2026-10-02. It qualifies three sentences of this document and changes no table.

**What was found.** A person who holds Owner and Doula, with Employment type `contractor`, had no way onto an Engagement at a Practice where she is the only Owner or Admin. The Request could not name her, *Put me on this Engagement* was not hers, a Visit that named her wrote no attachment, and after [#1598](https://github.com/markgoho/doula-cloud/issues/1598) an Offer cannot go to its own sender. Each refusal was correct by the words of its own rule. She kept the reach of an Owner, so she could read and write the Engagement, and it read "No Doula yet" with no On-call window.

**The state is legal.** Employment type and roles are orthogonal, and either value may pair with any roles (`GLOSSARY.md`, **Employment type**; [ADR-0006](0006-read-follows-the-role.md)). [#742](https://github.com/markgoho/doula-cloud/issues/742) met this same person and decided for reach: the contractor that this document confines is the one who holds neither Owner nor Admin, which the code names `staffauth.Reader.IsAmbientContractor`. A refusal of `contractor` for an Owner on the Membership edit was considered and rejected, because it reverses that recorded sentence. The Membership edit, the Invitation, and the schema do not change.

**The rule.** "Attached only by her own acceptance of an Offer" is the rule for a contractor who holds neither the Owner role nor the Admin role. Its reason is that nobody can put an outsider on a Client's birth without her agreement. A person who holds Owner or Admin is not an outsider: she starts Engagements, approves Requests, and names Doulas. The reason never reached her; the words did. So a Doula who holds Owner or Admin is attached without an Offer under each Employment type, by the same writers that attach an employee Doula:

- an Engagement Request names her, and approval attaches her;
- she has *Put me on this Engagement*;
- a Visit that she logs for herself, or that an Owner or an Admin puts on her, writes the granted attachment.

Each of these attachments carries no fee, as before: a fee is only ever copied from an Offer. `attached_by` and the activity entry record who decided it and when, as before.

**The population is Owner or Admin, and not Owner alone.** One definition of the confined contractor serves reach and attachment. An Owner-only case here would be a second definition of the same boundary. One consequence to know: an Owner or an Admin can name an Admin who is a contractor Doula on a Request or on a Visit, with no Offer. That is the treatment she already has for reach.

**One rule, read by each writer.** The rule is `attachment.Membership.WhyNotAttachable`: she holds a Membership at the Practice, the Membership carries the Doula role, and she is not a contractor who holds neither Owner nor Admin. The Request write, approval, the Start work form's list, *Put me on this Engagement*, and the Visit's create and reassign paths all read it. `api/internal/visit` holds no comparison of an Employment type of its own.

**What does not change.** A contractor Doula who holds neither role is refused by each of these writers with the sentence she read before. An Offer to its own sender is still refused. An Offer to an Owner or an Admin who is a contractor Doula is still an Offer: it carries a fee, and she accepts or declines it. What `contractor` means in law, and whether the word is right for an Owner, stay with [Questions for the pilot groups (#243)](https://github.com/markgoho/doula-cloud/issues/243).

## Amendment: a contractor reads each Invoice's date and status, never its money

Added on [#2094](https://github.com/markgoho/doula-cloud/issues/2094) on 2026-10-26, the founder's decision. It narrows one cell of the #282 table and changes no write.

**What was found.** The write table lets a contractor with a granted attachment raise an Invoice (the #947 row). Since [#2002](https://github.com/markgoho/doula-cloud/issues/2002) she could not read the Invoices that already exist on the Engagement, so she could bill a Client twice and not know it. #947 closed the same gap for an employee by giving her the Invoice list. The other option, taking the right to raise an Invoice away from her, was not chosen. A rule of one open Invoice per Contract was ruled out too: a Practice may bill in installments.

**The rule.** On an Engagement she holds a granted attachment on, a contractor who holds neither Owner nor Admin reads each Invoice as its dates and its status: when it was raised, when it falls due, when it was paid, and whether it is Open, Overdue, Paid or Void (or written off). She never reads its amount, its currency, its line items, a Payment against it, a Refund of it, or anything else that reveals the Practice's price. The #282 table's row "Invoice and payment history" reads, for her: *each Invoice's dates and status on her Engagements, never its money; her own agreed fee only*. Overdue is decided by the BFF ([ADR-0038](0038-overdue-is-derived-and-notifies-nobody.md)), by the rule the Practice-wide list uses, so the screen never judges it.

**Why the date and status are not the price.** #282 keeps the Practice's price from her because the difference between her fee and the price is the Practice's margin on her labor. That an Invoice exists, when it was raised, and whether the Client has paid it reveal nothing about that difference. They are the facts she needs before she raises an Invoice herself.

**The named exit condition is not met.** #282 says the contractor narrowing goes if it ever needs "per-field or per-record classification again". This is neither. The boundary is still `employment_type`, read once through `staffauth.Reader.IsAmbientContractor`, and on its far side the BFF serves a different response, `payments.ContractorInvoicesResponse`, a struct that has no money field at all. Nothing on the money shape is tagged, filtered or blanked per field, and no record is classified: one boundary chooses one of two shapes.

**Enforcement.** `payments.GetInvoicesHandler` keeps serving `ListInvoicesResponse` to an Owner, an Admin and an employee, unchanged. For the confined contractor it checks reach with `staffauth.Reader.CanAccessEngagement` (no granted attachment is a 404, the same as an Engagement that is not there) and answers `ContractorInvoicesResponse`. A test proves no Invoice amount, Payment amount, Refund amount or currency reaches her under any key. The Practice-wide Invoice book stays refused to her: it is an aggregate of the Practice's money, not a view of her Engagements.

## Amendment: a fifth writer, an Owner or an Admin puts a named Doula on an Engagement

Added on [#2230](https://github.com/markgoho/doula-cloud/issues/2230) on 2026-10-31. It builds what `GLOSSARY.md`'s **Attachment** entry already said and decides nothing new: "An Admin may attach an **employee** directly ... this is what lets a Practice say who is on an Engagement before that person has touched it", and its **Offer** entry: "*optional* for an employee, who may simply be assigned". Until now the only way an Owner or an Admin could do it on an Engagement that already existed was a Visit naming her, or an Offer she then accepted.

- **The write.** `PUT .../engagements/{engagementId}/attachments/{staffId}`, mounted for Owner and Admin (`engagement.AttachDoulaHandler`). It reads the same rule as the other writers, `attachment.Membership.WhyNotAttachable`, and calls the same `attachment.Grant`: granted, no fee, `attached_by` the person who pressed, and a `doula_attached` ledger entry that names the Doula. A Doula already on it is a 200 that writes nothing, and a completed Engagement refuses.
- **A contractor who holds neither Owner nor Admin is still attached only by her own acceptance of an Offer.** The write refuses her by name and says to offer the work instead, and the screen does not list her.
- **The screen.** The Doula row's **Change** asks "Who is the Doula?" and saves, where somebody besides the reader could be chosen. Where the reader is the only one, it keeps the one press, *Put me on this Engagement*.

## Amendment: an Owner or an Admin takes a Doula off an Engagement

Added on [#2596](https://github.com/markgoho/doula-cloud/issues/2596) on 2026-11-02, decided by the founder the same day. It builds the second of the four triggers this ADR names for ending an Attachment, "the Practice takes her off", and decides how her Visits are left.

- **The write.** `DELETE .../engagements/{engagementId}/attachments/{staffId}`, mounted for Owner and Admin (`engagement.TakeOffDoulaHandler`). It sets `ended_at` and `ended_by` on her granted Attachment and never deletes it, writes a `doula_taken_off` Activity entry naming her, and is naturally idempotent: a Doula who is not on it gets the same 200 and nothing is written. A contractor's ended-work behavior is [#2512](https://github.com/markgoho/doula-cloud/issues/2512)'s.
- **Her Visits that have not happened yet stay with her, flagged.** A Visit scheduled for later than now or with no date at all (amended on [#2665](https://github.com/markgoho/doula-cloud/issues/2665), 2026-11-02, after Lena, Renata and Dee agreed an undated Visit is still work to move), held by a Doula who had a granted Attachment on its Engagement that has ended, reads "No longer on this Engagement" on the Engagement's Visits and the Practice schedule until someone reassigns it. The Client portal leaves her name off such a Visit. `visits.staff_id` is untouched.
- **One mail, to her.** A `staff_notice_outbox` kind, `taken_off_engagement`, naming no Client, colleague or Practice (ADR-0009); never to the person who pressed; no extra "taken off a visit" mail for her Visits. The mail says one thing of those Visits, with no date or kind: "Any visits with this client that haven't happened yet stay yours until your practice moves them to someone else." ([#2634](https://github.com/markgoho/doula-cloud/issues/2634)). A contractor's link reaches the screen that says her work ended.
- **The last Doula may come off.** The Engagement then reads under *No Doula yet* on an Owner's and an Admin's Overview, with the declined Offers of [#2508](https://github.com/markgoho/doula-cloud/issues/2508). Since [#4413](https://github.com/markgoho/doula-cloud/issues/4413) (2026-12-23) every other way care comes to have no Doula is listed there too: a Membership removed, a login deleted, an Offer that expired or was withdrawn, care reopened, and care nobody was asked to take.

## Amendment: a Staff member's own phone number is read only within reach

Added on [#2933](https://github.com/markgoho/doula-cloud/issues/2933) on 2026-11-14, decided by the founder the same day. At 2 a.m. the On call roster says who is on call tonight and gives no way to reach her, because DoulaCloud holds no phone number for a Staff member (only a Client has one). This amendment decides that it holds one, and who reads it.

- **Whose fact it is.** The number belongs to the person, so it lives on the Staff row, not on a Membership and not on a Practice. It is the same number at every Practice she works at, and a contracted Doula's number is hers, not the Practice's. She enters it on her own account; nobody enters or edits it for her.
- **Who reads it.** Two readers, and no one else.
  - An Owner or an Admin reads the number of every Staff member who holds a Membership at a Practice where she holds that role. Employment type does not change this: the Owner of a Practice a contractor also works at reads her number.
  - A Doula reads another Doula's number when the two share a birth: each holds a granted attachment on the same Engagement, the attachment the On call roster and the Engagement's On call section already read as "the Doulas on this birth". Reach alone is not sharing a birth: an employee Doula's ambient reach lets her open every Engagement at her Practice, and she still reads only the numbers of the Doulas on a birth she is on herself. This holds whatever the employment type, so a contractor and an employee are read the same way. An accrued attachment is not a key here either. (Corrected on 2026-11-14, the day it landed: the first text also gave the number to every employee Doula through her ambient reach, which is wider than the founder's decision on #2933.)
  - A Client, and a contractor with no granted attachment on the Engagement, read no Staff number. The Staff roster stays closed to a plain Doula (ADR-0006's cell); this does not open it.
- **Where it is drawn.** As a `tel:` link on the Doula on call's row of the On call roster, and in the Engagement's On call section. A reader outside the reach gets the row with no number and no hint that one exists.
- **The record.** Every change to the number, including setting it first and clearing it, records who made it and when.
- **Enforcement.** The read follows the BFF's existing reach test: the number is returned only to a reader the `Reader` that `staffauth.Middleware` resolved can reach, never filtered in the screen.
- **Not decided here.** Calling or texting through DoulaCloud, a Practice-wide on-call line, and any other Staff contact detail.

The build is [#2937](https://github.com/markgoho/doula-cloud/issues/2937), a sub-issue of [#2760](https://github.com/markgoho/doula-cloud/issues/2760).

## Amendment: an employed Doula reads what every Client owes, on her care or not

Added on [#3231](https://github.com/markgoho/doula-cloud/issues/3231) on 2026-12-12, decided by the founder the same day. The [#282 amendment](#amendment-a-clients-money-is-not-hidden-from-the-people-inside-the-business) gave an employed Doula Invoice and payment history and drew the line at `employment_type`; it did not say whether that holds for a Client whose care is not hers. It does.

- **The rule.** An employed Doula reads what every Client of the Practice owes, whether or not she holds an attachment on that Client's Engagements: on the Clients list (balances, overdue days, Invoice counts, the "Who owe money" filter) and on each Client's record. This is how it works today.
- **Why.** The founder's words are "as it works today". The reasoning put to him on the issue: a small Practice's doulas cover for each other, and a doula at a birth who cannot see a balance about the Client in front of her is the worse failure.
- **Unchanged.** A contractor who holds neither Owner nor Admin still reads only her own agreed fee, and on her Engagements each Invoice's dates and status with no money ([#2094](https://github.com/markgoho/doula-cloud/issues/2094)). Nothing changed in the BFF.

## Amendment: the family can pick their Doula, and Staff book one

Added on [#4289](https://github.com/markgoho/doula-cloud/issues/4289) on 2026-12-23. The founder decided the shape and the words the same day, on [#3940](https://github.com/markgoho/doula-cloud/issues/3940). Until now the first Doula to accept an Offer was on the Engagement at once, so a family who wanted to meet two Doulas first could not be served by an Offer at all.

**The rule.** The Offer form asks "Who gets this work?", with neither answer chosen:

- **First Doula to say yes.** As before: acceptance opens the granted attachment and the other Offers are superseded.
- **The Doula the family picks**, with the day the family decides by. A Doula answers "I'm available", which attaches nobody and opens nothing of the Client's record. Staff record when the family met each one and choose which of them the family sees. The Client picks in the portal. An Owner or an Admin books one Doula in one press, and that is what opens the attachment, with the fee and the terms that Doula said yes to.

The founder decided that the Client picks and Staff book. A family's first choice can turn out not to be free, and the Practice answers for who is at the birth, so a pick is a preference that Staff read ("Family's pick") and not a booking. Staff can book with no pick, and can book somebody else.

These are the build's positions:

- **The answer belongs to the open Offers as a set, never to one Offer.** A row in `family_picks` is one such set: its day and its pick. An Offer points at it, and an Offer to the first yes points at none. A new Offer joins the answer the live Offers carry and cannot give another; the question is asked again only when no Offer is live. So two Doulas are never told different things about the same work. An Offer to cover named days on call, made from the on-call screens, goes to the first yes, and is refused while the family is picking.
- **A yes holds a Doula until the end of the family's day, in the Practice's timezone ([ADR-0036](0036-a-practice-has-one-timezone-and-it-is-the-only-one-in-the-product.md)), and no longer.** That day replaces the 7-day expiry for a Doula who has said yes. An Offer nobody has answered still ends after 7 days, or at the end of the family's day where that is sooner.
- **A new day asks again.** When the day passes with nobody booked, Staff can set a new one. Each Doula whose Offer ran out with that day gets a fresh one with the same terms and has to say yes again, because the first yes was for the first day only. The family's pick carries over, and reads as a pick again once that Doula has. The old Offers stay as they ended. A Doula who declined, or whose Offer ended before the day did, is not asked again.
- **A yes is not a promise.** A Doula can say they are no longer available until somebody is booked, and is asked for no reason. Until then the Practice has promised nothing either.
- **The Client is told once.** The first time Staff show a Doula, the Client gets one email saying there are doulas to pick from. It names nobody and says nothing of the care ([ADR-0009](0009-notification-is-one-term-two-voices-keyed-by-recipient.md)). A second Doula shown for the same day sends nothing more. A new day is a new set, so it can send one again.
- **Every other Doula is told when the work goes to somebody else.** Booking closes each open or available Offer for that work, and each of those Doulas gets a notice that names nobody.
- **The Owners and Admins are told when the pick needs somebody** ([#4367](https://github.com/markgoho/doula-cloud/issues/4367)). The Overview has one row for each Client whose family has picked and nobody is booked, whose picked Doula is no longer available, or whose day has passed with nobody booked. It goes when somebody is booked. The first two also send one mail, which names nobody, held five minutes so that a family who changes the pick sends one, and read again as it is sent. Nobody is mailed about their own act, a day that passes mails nobody ([ADR-0043](0043-a-date-is-a-trigger-only-when-someone-set-it.md)), and a loss ends all of it. A Doula with neither role is refused the read. One who is an Owner or an Admin reads it like the others, their own pick included.

**What the Client reads.** A picture and a name for each Doula Staff show, and which one is picked. The BFF never sends the portal a fee, terms, who declined or who has not answered. A picked Doula who can no longer do it, or whom Staff stop showing, reads "Not available" with no reason. Nothing is asked after a loss ([ADR-0015](0015-three-facts-on-an-engagement-the-person-lives-in-the-login.md)) or once care has ended. A Support Person neither sees nor makes the pick ([ADR-0083](0083-a-client-gives-one-other-person-their-own-way-into-the-portal.md)).

**What a Doula reads.** Who gets the work and the day, beside the facts an Offer always carried. A Doula is not told that the family picked them, or that anybody else was asked, until somebody is booked.

**Two people at once.** A yes, a withdrawal, a pick and a booking each hold the Engagement's row first and read the Offer under that lock, so one is always second and is refused in words.
## Amendment: a contractor does not read the rate card

Added on [#4389](https://github.com/markgoho/doula-cloud/issues/4389) on 2026-12-23, decided by the founder the same day ([#4337](https://github.com/markgoho/doula-cloud/issues/4337)). It changes the rate card row of the #282 table, and no write of the rate card.

- **What was wrong.** A contractor is kept from the Practice's price because the difference between it and her fee is the Practice's margin on her work. The rate card is that price, and every Staff member could read it.
- **The rule.** A contractor who holds neither Owner nor Admin does not read the rate card: the flat rates, the postpartum hours included with a birth, or the hourly rates. An employed Doula still reads it. The BFF refuses the read.
- **Drafting a Contract.** She still drafts, saves and sends a Contract on an Engagement she holds a granted attachment on. To do that she reads which ways the Practice sells the care (one price, by the hour, a separate overnight rate), with no number.
- **Raising an Invoice.** She still raises one, for everything the Contract has not yet billed. She cannot name an amount: the refusal of an amount that is too large says what is left to bill, which is the price.
- **Claims.** Decided on [#4401](https://github.com/markgoho/doula-cloud/issues/4401), [below](#amendment-a-contractor-reads-a-claims-dates-and-status-never-its-money).

## Amendment: a contractor reads a Claim's dates and status, never its money

Added on [#4401](https://github.com/markgoho/doula-cloud/issues/4401) on 2026-12-23. It applies the founder's rule for Invoices (#2094) and the rate card (#4389) to a Claim, and changes no act.

- **The rule.** On an Engagement she holds a granted attachment on, a contractor who holds neither Owner nor Admin reads each Claim's dates, Visits, status and the payer's reasons. No response carries the Practice's charge, the payer's rate, what is expected or what was paid, and a status or a refusal quotes none of them. The two rules that state a payer's rate are left off with them. An employed Doula reads what they did.
- **Her acts.** She keeps every act on a Claim for the Visits she rendered. None needs her to be shown an amount. Recording a paper remittance, she types what it says the payer paid, and does not read it back.
- **A Claim mailed on paper.** The form carries a charge on each line, and she is not shown it: the mailing steps say to ask an Owner or an Admin. She still records the mailing.
- **What is left as it is.** "Paid at $0.00" names a payer's answer, not the Practice's price. A payer's and the clearinghouse's own words are shown as written.
- **How it is built.** `employment_type`, read through `staffauth.Reader.IsAmbientContractor`, decides. A Claim is one shape, because a send and a line edit write from the whole of it: the words are composed without a figure, and one function blanks the amount fields as the response goes out. A test fails on any response to her that has a key ending in `Cents`.

## Amendment: a Doula drops out by asking, and an Owner or an Admin answers

Added on [#4358](https://github.com/markgoho/doula-cloud/issues/4358) on 2026-12-23. It is how "she drops out", the first of the four triggers this ADR names for ending an Attachment, happens: a Doula never ends their own Attachment.

- **The ask.** A Doula holding a granted Attachment on work that has not completed says "I can't do this one", with an optional reason of up to 500 characters. One request is open for each Doula on each piece of work, enforced by the database. The Doula stays on the work, and on call, while it is open.
- **Who is not offered it.** The Doula who is the Practice's only Owner or Admin, who removes themselves instead.
- **The answers.** An Owner or an Admin removes the Doula, by the act of [#2596](#amendment-an-owner-or-an-admin-takes-a-doula-off-an-engagement), which answers the request in the same transaction; or keeps the Doula on, for a Membership whose Employment type is `employee` only, and never their own request. A contractor's request is answered only by removal, or taken back. Whether holding a contractor to work bears on classification is a legal question, and this avoids it. Adding another Doula answers nothing.
- **Taking it back.** The Doula who asked, until it is answered.
- **Every other ending closes it.** The work completing, the Membership ending and the login being deleted close the request, as removal does.
- **The reason.** Read by Owners, Admins and the Doula who wrote it, by nobody else, never copied to the Activity or an email, and emptied when the Client is erased.
- **Mail.** Each Owner and Admin, other than the asker, gets one that names nobody, dropped if the request was answered or taken back first. A Doula who is kept on gets one; a Doula who is removed gets the removal mail of #2596. No job runs to send any of them.
- **The record.** The Activity says who asked, who took it back or kept the Doula on, and when.

## Amendment: a reason for time away is for Owners, Admins and the Doula who is away

Added on [#3297](https://github.com/markgoho/doula-cloud/issues/3297) on 2026-12-26. It applies the rule [#4358](https://github.com/markgoho/doula-cloud/issues/4358) made for the reason a Doula drops out to the reason a Doula can't be reached.

- **What was wrong.** The On call pane sent the reason to anyone who could open the Engagement: a contractor on the birth, and every employee Doula at the Practice, on that birth or not. The form promised less, "the Doulas on this birth".
- **The rule.** An Owner, an Admin and the Doula who is away read it. Any other Doula reads the hours and who is covering, which is what a colleague needs to act. The BFF leaves the reason out; the screen draws what it is sent, and the form says who can read it before anything is typed. The on-call roster and the Activity already carried no reason.
- **The Client's details, asked on the same issue, do not change.** [ADR-0017](0017-twelve-columns-a-practice-defined-layer-and-an-engagement-that-is-asked-for.md) decided that whoever may read a Client may edit that Client, a contractor on their attached Clients included, and the change is in the Activity under the name of the Doula who made it.
