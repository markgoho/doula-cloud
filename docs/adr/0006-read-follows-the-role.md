# Read follows the role, and the read endpoint is the boundary

> **Superseded by [ADR-0008](0008-employment-type-gates-the-practice-attachment-gates-the-engagement.md).** The table below is superseded in full — ADR-0008 carries a five-column version with employment type and attachment as real columns, plus a write-side table this ADR never had. The argument in this document stands: why read-follows-write and one-practice-one-view both lost, and why the Staff roster and Templates cells fall where they do. Read this ADR for the reasoning, ADR-0008 for the current table.

> **Amended 2026-12-23 on [#4250](https://github.com/markgoho/doula-cloud/issues/4250): an Admin may change the roster.** "Changing the roster stays Owner-only", below, no longer holds. [The amendment](#amendment-2026-12-23--an-admin-does-most-roster-work) says what an Admin may do and what stays with an Owner.

> **Amended 2026-12-23 on [#4388](https://github.com/markgoho/doula-cloud/issues/4388): an Admin changes the plan questions.** "Only the Owner may edit it", below, holds only for the Contract's terms. [The amendment](#amendment-2026-12-23--an-admin-changes-the-plan-questions) has the rule.

> **Amended 2026-12-23 on [#4435](https://github.com/markgoho/doula-cloud/issues/4435): an Admin changes the Practice's website, request link and name.** [The amendment](#amendment-2026-12-23--an-admin-changes-the-practices-website-request-link-and-name) has the rule.

> **Amended 2026-12-24 on [#4604](https://github.com/markgoho/doula-cloud/issues/4604): an Admin may say that Medicaid does not cover a service.** [The amendment](#amendment-2026-12-24--an-admin-says-that-medicaid-does-not-cover-a-service) has the rule.

> **Amended 2026-12-24 on [#4605](https://github.com/markgoho/doula-cloud/issues/4605): an Admin changes the Contract's terms.** "Only the Owner may edit it", below, no longer holds for any Template. [The amendment](#amendment-2026-12-24--an-admin-changes-the-contracts-terms) has the rule.

DoulaCloud's permission model checks who you are when you try to **change** something and almost never when you try to **look** at something. `RequireOwner` (`api/internal/staffauth/roles.go:63`) is the only role gate in the codebase, and it sits on write handlers — invite, role assignment, session revocation, Stripe Connect. `staffauth.Middleware` confirms only that a membership exists; it never reads what roles that membership holds. Every `GET` behind it is therefore open to any Staff member of the Practice.

Drafting the practice-side journey maps turned that up three times in one pass: an Admin reads every filled Care Plan (`plans/template.go`), a Doula reads any Engagement's Contract amount and Invoice history for Clients who are not hers, and any Staff member reads the Practice's credit balance and purchase ledger (`billing/balance.go:86`) while buying credits is gated to an Owner or an Admin (`billing/purchase.go:33`, corrected from Owner-only by [ADR-0017](0017-twelve-columns-a-practice-defined-layer-and-an-engagement-that-is-asked-for.md)). Those are not three defects. They are one unwritten rule, and this ADR writes it.

## Read follows the role

**The table in this section is superseded by [ADR-0008](0008-employment-type-gates-the-practice-attachment-gates-the-engagement.md).** The argument below it is not.

The Practice boundary is not part of this rule. Postgres row-level security already fences Practice from Practice on both tiers, proved by a dedicated cross-cutting test (`api/internal/rlsguardrail`). Everything below is **inside** one Practice.

> **This is the rule as it stood when this ADR was accepted, not the rule today.** For the live table, read [ADR-0008](0008-employment-type-gates-the-practice-attachment-gates-the-engagement.md)'s five-column version. One row below now disagrees with it — **Contract — money, and Invoice history** — and the disagreement is explained in ADR-0008, not re-argued here: the employed-Doula cell moved from ✗ to ✓ ([#282](https://github.com/markgoho/doula-cloud/issues/282)), and the contractor cell narrowed from "✓ on her Engagements" to her own agreed fee only, never the Practice's price ([#230](https://github.com/markgoho/doula-cloud/issues/230)). The **Contract — scope** row's cell values still agree, but its "on-call terms" clause no longer names a structured field — ADR-0008 states there is none, and on-call terms live only in free-text `terms` ([#230](https://github.com/markgoho/doula-cloud/issues/230)). Every other row below still agrees with ADR-0008's table, which is not the same as being the whole of it: ADR-0008 also adds a fifth column (a Doula who has been offered an Engagement and has not yet accepted) and four rows this table never had (Stripe Connect state, whether the Practice can raise an Invoice at all, billing mode, and her own Offer row) — the same misreading that produced [#267](https://github.com/markgoho/doula-cloud/issues/267)'s first acceptance criterion.

| | Owner | Admin | Doula (employee) | Doula (contractor) |
| --- | --- | --- | --- | --- |
| Engagements, Visits, Messages | all | all | all at the Practice | only those she is attached to |
| Plan Instances — Care Plan and Birth Plan | ✓ | ✓ | ✓ | on her Engagements |
| Contract — scope (Visit counts, dates, on-call terms) | ✓ | ✓ | ✓ | on her Engagements |
| Contract — money, and Invoice history | ✓ | ✓ | ✗ | ✓ on her Engagements |
| Plan Template and Contract Template | ✓ | ✓ | ✓ | ✓ |
| Credit balance and ledger | ✓ | ✓ | ✗ | ✗ |
| Staff roster | ✓ | ✓ | ✗ | ✗ |

Two alternatives were live and are recorded because both are defensible. **Read follows write** — you may read only what some role of yours lets you change — is the tidiest rule to state and to test, and it is wrong at the edge: a Doula must read a Contract's scope, which she may never edit. **One Practice, one view** — any Staff member reads everything, only writes are gated — is what the code does today, and choosing it would have made today's behavior deliberate. It was rejected because it leaves the phrase "staff-only internal notes" with no work to do and no rule for #207 to assert.

The Staff roster is readable by an **Admin** and not by a Doula. This one cell was first written the other way and corrected: `GLOSSARY.md` gives an Admin *scheduling*, and assignment exists only per Visit, so booking a Visit means picking a Doula — an Admin who cannot read the roster cannot do the job the glossary gives her. The alternative was a second, narrower Doula list for the scheduling screen, which builds a list to avoid showing a list, to protect a colleague's name from a colleague. Changing the roster stayed Owner-only until 2026-12-23, when [#4250](https://github.com/markgoho/doula-cloud/issues/4250) [gave most of it to an Admin](#amendment-2026-12-23--an-admin-does-most-roster-work). A Doula keeps `✗` because no journey has yet given her a reason to need it, not because reading it would harm anyone; if one does, this is a cheap cell to move.

**And an Admin may record a Visit.** That follows from the paragraph above rather than adding to it — the roster is hers precisely so she can pick a Doula, and the picking is the point. It is stated here because [#274](https://github.com/markgoho/doula-cloud/issues/274) asked for it in so many words after finding the opposite in the code: the Visit writes were gated on the Doula role, so the screen offered the assignment to the one person whose job the glossary says it is and the API then refused her. The rule in full — who may log a Visit for herself, who may name a colleague, and who may set a Visit's date — is a write rule, so it lives in ADR-0008's write table with the rest of them, and [#268](https://github.com/markgoho/doula-cloud/issues/268) put it there.

Templates are readable by everyone because a Template holds no person's information: it is the Practice's own blank stationery, and at the time only the Owner could edit it. Gating the read protects nothing and costs a rule to test.

"Staff-only" on the Care Plan means **not the Client**. It does not exclude a non-doula Admin. That reading was genuinely open — `GLOSSARY.md` could have been drawing a line between the office and the birth room — and it is settled the other way: one Practice is one team, and splitting the two plan types would add a rule the pilot agency never asked for.

A Visit's own free-text notes ([#251](https://github.com/markgoho/doula-cloud/issues/251)) fall under the "Engagements, Visits, Messages" row above (and its five-column successor in ADR-0008), and are staff-only in the same sense the Care Plan is: not the Client, and not excluding an Admin. Any Staff member who may read a Visit at all may also write its notes — there is no narrower write role the way create, reassign and schedule each carry, since notes is a record of what was observed, not who covers the birth.

Every **employed** Doula reads every Engagement at the Practice. The pilot is one agency of fourteen doulas who cover for each other, not fourteen solo practices sharing a login; a doula picking up a birth at 3am must read the plan of a Client who is not "hers". "Her own Engagements only" is deliberately not the rule for an employee.

## Employment type is a second axis, and it is not a role

A **contractor** Doula is outside the business. She should not read the whole Practice, and she *should* see the money on the work she takes, because she is negotiating it. So one attribute governs two things at once: what a Doula reads about money, and which Engagements she reads at all.

That attribute is **not** a fourth value in `practice_role` (`('owner', 'office_manager', 'doula')` when this ADR was written; `office_manager` was renamed to `admin` by [ADR-0008](0008-employment-type-gates-the-practice-attachment-gates-the-engagement.md)). A role says what you **do**; employment says what you **are to the business**, and the two are orthogonal — an Admin can be a contractor too. Folding them into one array would allow a membership holding `{contractor}` and nothing else, which means nothing. Employment type is a separate attribute of a membership, with values `employee` and `contractor`.

Credits stay owned by the **Practice**, and an Owner or an Admin buys them ([ADR-0017](0017-twelve-columns-a-practice-defined-layer-and-an-engagement-that-is-asked-for.md) corrected this from Owner-only), whatever a Doula's employment type. The contractor case does not change that: the Owner or Admin takes the Engagement and offers it on. What a credit is actually spent on is still open in code — `billing/billing.go:7` records that the consume path is unwired — and that question belongs to the contractor Doula's journey map, not here.

## A membership with no roles stops existing

`InviteHandler` accepts a name and an email and inserts `practice_memberships (…, roles) VALUES (…, '{}')` (`api/internal/staffauth/invite.go:67`). Roles arrive later through an Owner-only `PATCH`, which no screen calls (**RA-G2**). A zero-role membership is therefore the only possible outcome of an invitation, and today it reads everything ungated.

Rather than write a read rule for that state, the state is abolished: **the invitation carries roles**. A role-assignment UI is still owed, for changing roles afterwards. The invite's missing roles are recorded as **RA-G8** on Renata's map.

## The refusal lives on the read endpoint

`csrf.Wrap` (`api/internal/csrf/wrap.go:22`) checks the `Origin` header on **state-changing** requests only, and lets a request carrying no `Origin` header through by design, because webhooks need that. `curl` sends no `Origin`. A `GET` from a terminal with a valid `__session` cookie therefore reaches the API with nothing in its way.

The person who does that is not a stranger. She is a Staff member with a real login. An `Origin` check stops another *website* from using her session; it does not stop *her*. So the API read endpoint is the boundary, and it is the only place the rule is enforced. A SvelteKit `+page.ts` load guard changes what a browser draws and can never be a boundary on its own; guards are added only where one spares a person a dead-end screen, and the test plans assert the endpoint.

## What cannot be tested yet

The Owner, Admin, and employed-Doula columns are all expressible against the model as it stands. The contractor column is not, and depends on two gaps: a membership carries no employment type at all, and an Engagement carries no Doula on it (**RA-G4**), so "the Engagements she is attached to" is not a set the product can compute. The practice-side test plan asserts the employed case, which is the only case the model can currently produce; the contractor case lands on her journey map.

**A fifth state, added after this ADR was written.** This ADR left open how a contractor Doula becomes attached to an Engagement, and [Lena Vasquez's journey map](../journeys/contractor-doula.md) decided it: the Practice **offers** her the job and her acceptance is what attaches her. That puts a state in the model the table above does not describe — a Doula who has been offered an Engagement and has not yet accepted — and she must read enough to decide (Client, dates, on-call terms, fee) without the Practice being open to someone who has agreed to nothing. The column is **LV-G7**, and it amends this table.

Stating a rule whose second half is not yet buildable is deliberate, and it follows [ADR-0005](0005-one-context-client-register-at-the-ui-edge.md): state the true rule and name the thing the model is missing, rather than bending the rule to fit what the schema happens to hold.

## Cost

Read gating is new surface. Every read handler that serves gated data now needs a role check, and `Roles()` (`api/internal/staffauth/roles.go:40`) is already exported for it, but the checks are many and easy to forget — a new read endpoint is open until someone remembers. That is the price of a rule with real content; the alternative that needed no checks at all is the one rejected above.

The Contract read is the sharpest instance: it must be able to return scope without money, which means the handler serves two shapes of the same record rather than one.

## Amendment, 2026-12-23 — an Admin does most roster work

Decided by the founder on 2026-12-23 and built on [#4250](https://github.com/markgoho/doula-cloud/issues/4250). His words: "typically we want admins to be able to do most of the work an owner can, and keep owner-only actions very light (super destructive actions, e.g.)".

**An Owner or an Admin may:**

- invite a person as a Doula or an Admin, and change or withdraw that Invitation;
- change a Staff member's roles between Doula and Admin, and change their employment type;
- remove a Staff member, and end every session they hold;
- send a recovery code for a Staff member who has lost their second factor, and read whether they have one ([ADR-0026](0026-two-populations-two-sign-in-methods-and-one-token-table.md));
- pick the color a Doula is drawn in ([#4589](https://github.com/markgoho/doula-cloud/issues/4589)), an Owner's included: it changes what nobody may do.

**Only an Owner may:**

- give the Owner role, take it away, or invite a person as an Owner;
- do any of the acts above to a person who is an Owner, or to an Invitation that offers the Owner role. That includes changing only an Owner's employment type and inviting again an address an Owner has invited as an Owner.

Nobody sends a recovery code for their own account. An Admin may change or remove their own Membership, and may remove another Admin, the last one included, because an Owner is still there. A Doula may do none of this.

**Why the Owner role is the line.** An Owner can delete the Practice, and an Admin who could make an Owner could do everything an Owner can. The same is true of an Admin who could remove an Owner, or who could switch off an Owner's second factor with a recovery code. So the rule is about whom the act is on, as well as who is asking.

**Where it is enforced.** The route admits an Owner or an Admin. The handler then refuses an Admin when the person or the Invitation holds the Owner role, or would hold it after the act. It reads the roles under a lock in the transaction that writes, so an Admin's change that meets an Owner's promotion of the same person is refused.

Two more rules follow from it:

- **A recovery code stops working when the person it is for becomes an Owner.** Otherwise an Admin could ask for a code while the person was a Doula, and use it on an Owner.
- **Changes to one Practice's Memberships happen one at a time.** Two Owners who each took the role off the other at the same moment could have left the Practice with no Owner.

**What this does not open.** Every other Owner-only route stays as it is, each on its own record: deleting the Practice, the archive, erasing a Client, the terms, requiring a second factor, connecting Stripe, the billing mode, the claims agreement, saying that Medicaid does not cover an Invoice's service, and the Contract template. The Practice's name, website and request link were on this list until [#4435](https://github.com/markgoho/doula-cloud/issues/4435) opened them to an Admin the same day. Saying that Medicaid does not cover a service was on it until [#4604](https://github.com/markgoho/doula-cloud/issues/4604), on 2026-12-24.

## Amendment, 2026-12-23 — an Admin changes the plan questions

Decided by the founder on 2026-12-23 and built on [#4388](https://github.com/markgoho/doula-cloud/issues/4388). An Owner or an Admin changes the Care Plan and Birth Plan questions. Only an Owner changes the Contract's terms. A Doula changes neither, and every Staff member still reads all three.

The route and the `plan_templates` row policies both hold the plan rule. The `contract_templates` row policies stay Owner-only.

## Amendment, 2026-12-23 — an Admin changes the Practice's website, request link and name

Decided by the founder on 2026-12-23 and built on [#4435](https://github.com/markgoho/doula-cloud/issues/4435). An Owner or an Admin answers the website question, publishes and changes the Practice Page, turns the request link on and off, and changes the Practice's name. A Doula does none of these. Activity records each change under the name of the person who made it.

The route holds the rule, and so does the database. The row policies on `practice_websites`, `practice_website_events` and `practice_request_links` take a write only from an Owner or an Admin of that Practice. `practices` has no row-level security, so a trigger refuses a change of its name from anyone else.

**The Practice Page still names an Owner as the person to contact**, whoever published it. It names the Owner who last published the page, or the longest-standing Owner when no current Owner has published it.

Only an Owner connects Stripe, although an Admin can now answer the website question that Stripe waits on.

## Amendment, 2026-12-24 — an Admin says that Medicaid does not cover a service

Decided by the founder on 2026-12-24 and built on [#4604](https://github.com/markgoho/doula-cloud/issues/4604). It replaces the Owner-only part of [#3478](https://github.com/markgoho/doula-cloud/issues/3478), which [#4250](https://github.com/markgoho/doula-cloud/issues/4250) kept.

No Invoice is raised on an Engagement with a Medicaid Payer unless a person says that it is for a service the program does not cover. An Owner or an Admin may now say it. A Doula may not, and is told who can. Raising Invoices is an Admin's daily work, and the statement is an Activity entry that names the service and the person who made it, so an Admin's statement reads as that Admin's.

Any Staff member may raise an Invoice, so the route admits a Doula. The handler refuses the statement from anyone who is neither an Owner nor an Admin.

## Amendment, 2026-12-24 — an Admin changes the Contract's terms

Decided by the founder on 2026-12-24 and built on [#4605](https://github.com/markgoho/doula-cloud/issues/4605). The founder's words: "there should be very, very few things an admin can't do". It replaces "only an Owner changes the Contract's terms", which [#4388](https://github.com/markgoho/doula-cloud/issues/4388) kept.

An Owner or an Admin changes the Contract's terms, as they do the Care Plan and Birth Plan questions. A Doula changes none of the three, and every Staff member still reads them all. A Contract already written keeps the terms it was made with.

The route and the `contract_templates` row policies both hold the rule. Activity records each change under the name of the person who made it. An Admin's AI assistant may suggest Contract terms, because an Admin may now save them ([ADR-0086](0086-an-owner-or-admin-connects-an-ai-assistant-to-one-practice-and-nothing-about-a-client-goes-through-it.md)).
