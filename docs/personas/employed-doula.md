# Priya Raman — employed doula

- **Archetype**: Staff who works Engagements and nothing else
- **Pronouns**: she/her
- **Surface**: staff app; she works her own Engagements and reads every Client at the Practice ([ADR-0008](../adr/0008-employment-type-gates-the-practice-attachment-gates-the-engagement.md), [#3231](https://github.com/markgoho/doula-cloud/issues/3231))
- **Roles**: **Doula** only — no Owner, no Admin
- **Entry point**: an emailed invitation from Renata, accepted at `/accept-invite`

## Who she is

Priya is two years in, employed by Rooted Birth Collective rather than running her own book. She works three or four Engagements at a time around a part-time day job. She does the care work and none of the business: she never sets a price, never sends an Invoice (her habit, not a rule: ADR-0008 lets any Staff member raise one at the Contract's amount), and carries only her own Engagements. What she reads is wider than what she carries: as an employee she reads every Client at the Practice, on her care or not, with each one's notes and what each one owes, so she can cover for a colleague without anyone granting access first ([ADR-0008](../adr/0008-employment-type-gates-the-practice-attachment-gates-the-engagement.md); the founder's decision of 2026-12-12 on [#3231](https://github.com/markgoho/doula-cloud/issues/3231)).

She works from a phone far more than a laptop, often in a hospital corridor.

## Why she comes to DoulaCloud

To know where she has to be, what this Client wants, and what she was told last time — without texting Renata.

## Primary journey

From invitation to caring for a Client of her own: accept the invite, sign in, find the Engagement she is meant to be carrying, read the Birth Plan, log Visits, and message the Client.

## Done looks like

She has an active membership with the `doula` role, has opened her Client's Engagement, logged a Visit, and exchanged messages with the Client. She never saw a screen she had no right to see.

## Watch for

- She is the negative-permission persona. Every owner-only and admin-only surface — Staff management, billing, Plan Template settings, invitations — must be absent for her, not merely unlinked.
- **Expect this to fail.** The permission model is binary owner / non-owner: `owner` is checked in four places (`payments/invoice.go`, `plans/template.go`, `contracts/template.go`, `staffauth/roles.go`), and the Doula role is never checked at all. Those four surfaces will correctly refuse her. Everything else that is not owner-gated, she can probably reach by URL if not by link. **Overtaken, 2026-12-12.** The model is no longer binary: ADR-0008 gates by role and by employment type, and the BFF enforces it through `staffauth`. The sentences above are kept as the finding that was made, not as a description of trunk.
- She is reachable as a distinct persona only through the invite route: `invite.go` creates the membership with zero roles (`'{}'`) and an Owner then assigns just Doula. Signup grants all three roles at once, so a self-signed-up account can never be her.
- **Her Engagements are not marked as hers.** `engagements` has no staff column (`00005_client_engagement.sql`), so "the Engagement she is on" does not exist as a thing the app can express.
- Her scope is meant to be her own Clients, and it is not: `engagement.ListHandler` returns every Client at the Practice "regardless of which Staff member created it -- v1 has no restricted-visibility model". Confirmed, not suspected. **Overtaken by decision, 2026-12-12.** Reading every Client is the rule, not a gap: ADR-0008 gives an employee Doula every Engagement at the Practice, and the founder confirmed on [#3231](https://github.com/markgoho/doula-cloud/issues/3231) that she reads every Client's notes and what every Client owes, on her care or not. The sentence above is kept as the finding that was made, not as a description of trunk.
- Invitation acceptance is her first impression, and it happens on whatever device the email opened on.
- She reads Care Plans and Birth Plans far more often than she writes them.
